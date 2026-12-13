import type {
  MessagingConnection,
  MessagingDirectConnectResult,
  MessagingDirectErrorCode,
  MessagingDirectFailure,
  MessagingDirectInput,
  MessagingDirectPlace,
  MessagingDirectPlatform,
  MessagingDirectProbe,
  MessagingDirectProbeResult,
} from "@codebot/contracts/ipc";
import type { AppTextKey } from "@codebot/i18n";
import { Button, Field, Input, NativeSelect, Spinner, Text } from "@codebot/ui";
import { createSignal, For, Show } from "solid-js";
import { useText } from "../../text";

/**
 * Direct mode: the user's own Slack app, Discord bot or Telegram bot. Its tokens go to the secret store of this
 * computer, and the connection does not use the CodeBot service. The connector gives this control only when
 * direct mode is on for the computer (never for a remote server).
 */
export interface DirectConnectControl {
  /** `null`: the call failed in another way, and the connector reported that failure. */
  probe: (input: MessagingDirectInput) => Promise<MessagingDirectProbeResult | null>;
  connect: (input: MessagingDirectInput) => Promise<MessagingDirectConnectResult | null>;
}

export const DIRECT_ERROR_TEXT = {
  invalid_format: "connector.direct.error.invalid_format",
  missing_app_token: "connector.direct.error.missing_app_token",
  invalid_token: "connector.direct.error.invalid_token",
  socket_mode_unavailable: "connector.direct.error.socket_mode_unavailable",
  not_in_place: "connector.direct.error.not_in_place",
  rate_limited: "connector.direct.error.rate_limited",
  unreachable: "connector.direct.error.unreachable",
  platform_error: "connector.direct.error.platform_error",
  unsupported: "connector.direct.error.unsupported",
  secret_storage_unavailable: "connector.direct.error.secret_storage_unavailable",
  place_required: "connector.direct.error.place_required",
  unavailable: "connector.direct.error.unavailable",
  failed: "connector.direct.error.failed",
} as const satisfies Record<MessagingDirectErrorCode, AppTextKey>;

const DIRECT_TITLE = {
  slack: "connector.direct.slackTitle",
  discord: "connector.direct.discordTitle",
  telegram: "connector.direct.telegramTitle",
} as const satisfies Record<MessagingDirectPlatform, AppTextKey>;

const DIRECT_DESCRIPTION = {
  slack: "connector.direct.slackDescription",
  discord: "connector.direct.discordDescription",
  telegram: "connector.direct.telegramDescription",
} as const satisfies Record<MessagingDirectPlatform, AppTextKey>;

const BOT_TOKEN_HELP = {
  slack: "connector.direct.slackBotTokenHelp",
  discord: "connector.direct.discordBotTokenHelp",
  telegram: "connector.direct.telegramBotTokenHelp",
} as const satisfies Record<MessagingDirectPlatform, AppTextKey>;

const DIRECT_HELP: Partial<Record<MessagingConnection["state"], AppTextKey>> = {
  invalid_token: "connector.direct.helpInvalidToken",
  secret_storage_unavailable: "connector.direct.helpSecretStorage",
  error: "connector.direct.helpError",
  removed: "connector.direct.helpRemoved",
};

/** The errors about the tokens: after one of them, the tokens must be checked again before a connect. */
const TOKEN_ERRORS: ReadonlySet<MessagingDirectErrorCode> = new Set([
  "invalid_format",
  "missing_app_token",
  "invalid_token",
  "socket_mode_unavailable",
]);

/** The errors whose English detail says more than the text of their code: the wait time, the platform's answer. */
const DETAILED_ERRORS: ReadonlySet<MessagingDirectErrorCode> = new Set(["rate_limited", "platform_error", "failed"]);

export function directConnectTitle(platform: MessagingDirectPlatform): AppTextKey {
  return DIRECT_TITLE[platform];
}

export function directConnectDescription(platform: MessagingDirectPlatform): AppTextKey {
  return DIRECT_DESCRIPTION[platform];
}

/** A direct connection that needs its token typed again: the platform refused it, or the secret store lost it. */
export function directNeedsToken(connection: MessagingConnection): boolean {
  return (
    connection.mode === "direct" &&
    (connection.state === "invalid_token" || connection.state === "secret_storage_unavailable")
  );
}

/** The row note of a direct connection: the help of its state, or what direct mode means. */
export function directRowNote(connection: MessagingConnection): AppTextKey {
  return DIRECT_HELP[connection.state] ?? "connector.direct.rowNote";
}

export interface DirectConnectModel {
  botToken: () => string;
  appToken: () => string;
  setBotToken: (value: string) => void;
  setAppToken: (value: string) => void;
  /** The last check that the platform accepted, for the tokens as they are now. */
  probe: () => MessagingDirectProbe | null;
  /** The servers or chats to pick from: the probe's places and the place that the probe checked. */
  places: () => MessagingDirectPlace[];
  place: () => string;
  setPlace: (placeId: string) => void;
  failure: () => MessagingDirectFailure | null;
  pending: () => boolean;
  /** True after a connect: the dialog waits for the connection to appear. */
  connected: () => boolean;
  canSubmit: () => boolean;
  /** Checks the tokens, or connects when they are checked. */
  submit: () => void;
  /** Checks the tokens again, for a server or chat that the bot joined after the last check. */
  recheck: () => void;
  reset: () => void;
}

export function createDirectConnect(options: {
  platform: () => MessagingDirectPlatform;
  control: () => DirectConnectControl | undefined;
  /** The place to check first, such as the Discord server of a connection that needs a new token. */
  initialPlace?: () => string | undefined;
  onConnected: (workspaceId: string) => void;
}): DirectConnectModel {
  const [botToken, setBotTokenValue] = createSignal("");
  const [appToken, setAppTokenValue] = createSignal("");
  const [probe, setProbe] = createSignal<MessagingDirectProbe | null>(null);
  const [place, setPlace] = createSignal("");
  const [failure, setFailure] = createSignal<MessagingDirectFailure | null>(null);
  const [pending, setPending] = createSignal(false);
  const [connected, setConnected] = createSignal(false);
  let attempt = 0;

  const placed = () => options.platform() !== "slack";
  const input = (placeId: string | undefined): MessagingDirectInput => {
    const platform = options.platform();
    const app = appToken().trim();
    return {
      platform,
      botToken: botToken().trim(),
      ...(platform === "slack" && app ? { appToken: app } : {}),
      ...(placeId ? { place: placeId } : {}),
    };
  };
  const stale = () => {
    attempt += 1;
    setPending(false);
    setProbe(null);
    setFailure(null);
  };
  /** `asked`: the place that the probe checks too (it fails when the bot is not there). */
  const check = (asked: string | undefined) => {
    const control = options.control();
    if (!control || pending()) return;
    const kept = place();
    const current = ++attempt;
    setPending(true);
    setFailure(null);
    void control
      .probe(input(asked))
      .then((result) => {
        if (current !== attempt || !result) return;
        if (!result.ok) {
          setProbe(null);
          setFailure(result);
          return;
        }
        const checked = result.probe;
        setProbe(checked);
        const choices = placeChoices(checked);
        const has = (id: string) => id !== "" && choices.some((entry) => entry.id === id);
        const only = choices.length === 1 ? choices[0]?.id : undefined;
        setPlace(checked.place?.id ?? (has(kept) ? kept : (only ?? "")));
      })
      .finally(() => {
        if (current === attempt) setPending(false);
      });
  };
  const connect = () => {
    const control = options.control();
    if (!control || pending()) return;
    const placeId = placed() ? place() : undefined;
    if (placed() && !placeId) {
      setFailure({ ok: false, code: "place_required", message: "" });
      return;
    }
    const current = ++attempt;
    setPending(true);
    setFailure(null);
    void control
      .connect(input(placeId))
      .then((result) => {
        if (current !== attempt || !result) return;
        if (!result.ok) {
          setFailure(result);
          if (TOKEN_ERRORS.has(result.code)) setProbe(null);
          return;
        }
        setBotTokenValue("");
        setAppTokenValue("");
        setConnected(true);
        options.onConnected(result.workspaceId);
      })
      .finally(() => {
        if (current === attempt) setPending(false);
      });
  };
  return {
    botToken,
    appToken,
    setBotToken: (value) => {
      setBotTokenValue(value);
      stale();
    },
    setAppToken: (value) => {
      setAppTokenValue(value);
      stale();
    },
    probe,
    places: () => {
      const checked = probe();
      return checked ? placeChoices(checked) : [];
    },
    place,
    setPlace: (placeId) => {
      setPlace(placeId);
      setFailure(null);
    },
    failure,
    pending,
    connected,
    canSubmit: () => {
      if (connected() || pending() || !options.control()) return false;
      if (!botToken().trim()) return false;
      return !probe() || !placed() || place() !== "";
    },
    submit: () => {
      if (connected()) return;
      if (probe()) connect();
      else check(placed() ? options.initialPlace?.() || undefined : undefined);
    },
    recheck: () => {
      if (!connected()) check(undefined);
    },
    reset: () => {
      attempt += 1;
      setBotTokenValue("");
      setAppTokenValue("");
      setProbe(null);
      setPlace("");
      setFailure(null);
      setPending(false);
      setConnected(false);
    },
  };
}

function placeChoices(probe: MessagingDirectProbe): MessagingDirectPlace[] {
  const checked = probe.place;
  return checked && !probe.places.some((entry) => entry.id === checked.id) ? [checked, ...probe.places] : probe.places;
}

/** The token fields, the result of the check and the place to pick. The dialog renders the buttons. */
export function DirectConnectFields(props: { platform: MessagingDirectPlatform; model: DirectConnectModel }) {
  const { t, format } = useText();
  const tokenInvalid = () => {
    const code = props.model.failure()?.code;
    return code !== undefined && TOKEN_ERRORS.has(code);
  };
  const appTokenInvalid = () => {
    const code = props.model.failure()?.code;
    return code === "missing_app_token" || code === "socket_mode_unavailable";
  };
  return (
    <Show
      when={!props.model.connected()}
      fallback={
        <div class="channel-waiting" aria-live="polite">
          <Spinner size="sm" />
          <Text variant="caption" tone="muted">
            {t("connector.direct.connected")}
          </Text>
        </div>
      }
    >
      <div class="channel-direct-form">
        <Field label={t("connector.direct.botToken")} description={t(BOT_TOKEN_HELP[props.platform])}>
          <Input
            type="password"
            size="sm"
            autocomplete="off"
            spellcheck={false}
            invalid={tokenInvalid() && !appTokenInvalid()}
            value={props.model.botToken()}
            disabled={props.model.pending()}
            onValueChange={(value) => props.model.setBotToken(value)}
          />
        </Field>
        <Show when={props.platform === "slack"}>
          <Field label={t("connector.direct.appToken")} description={t("connector.direct.slackAppTokenHelp")}>
            <Input
              type="password"
              size="sm"
              autocomplete="off"
              spellcheck={false}
              invalid={appTokenInvalid()}
              value={props.model.appToken()}
              disabled={props.model.pending()}
              onValueChange={(value) => props.model.setAppToken(value)}
            />
          </Field>
        </Show>
        <Show when={props.model.probe()}>
          {(probe) => (
            <div class="channel-direct-result" role="status">
              <Text variant="body-sm">{t("connector.direct.botFound", { bot: probe().botName })}</Text>
              <Show when={props.platform === "slack" ? probe().place : null}>
                {(workspace) => (
                  <Text variant="body-sm">{t("connector.direct.slackWorkspace", { workspace: workspace().name })}</Text>
                )}
              </Show>
              <Show when={probe().missingScopes.length > 0}>
                <Text variant="caption" tone="warning">
                  {t("connector.direct.missingScopes", { scopes: format.list(probe().missingScopes) })}
                </Text>
              </Show>
              <Show when={props.platform !== "slack"}>
                <Show
                  when={props.model.places().length > 0}
                  fallback={
                    <Text variant="caption" tone="muted">
                      {t(props.platform === "discord" ? "connector.direct.noServers" : "connector.direct.noChats")}
                    </Text>
                  }
                >
                  <Field label={t(props.platform === "discord" ? "connector.direct.server" : "connector.direct.chat")}>
                    <NativeSelect
                      size="sm"
                      value={props.model.place()}
                      disabled={props.model.pending()}
                      onChange={(event) => props.model.setPlace(event.currentTarget.value)}
                    >
                      <option value="" disabled>
                        {t("connector.direct.choosePlace")}
                      </option>
                      <For each={props.model.places()}>
                        {(entry) => <option value={entry.id}>{entry.name || entry.id}</option>}
                      </For>
                    </NativeSelect>
                  </Field>
                </Show>
              </Show>
            </div>
          )}
        </Show>
        <Show when={props.model.failure()}>
          {(failure) => (
            <div class="channel-direct-error" role="alert">
              <Text variant="body-sm" tone="danger">
                {t(DIRECT_ERROR_TEXT[failure().code])}
              </Text>
              <Show when={DETAILED_ERRORS.has(failure().code) && failure().message}>
                <Text variant="caption" tone="muted">
                  {failure().message}
                </Text>
              </Show>
            </div>
          )}
        </Show>
      </div>
    </Show>
  );
}

/** The buttons of the direct form: back to the CodeBot app, check again, and check or connect. */
export function DirectConnectActions(props: {
  platform: MessagingDirectPlatform;
  model: DirectConnectModel;
  onBack: () => void;
}) {
  const { t } = useText();
  return (
    <>
      <Button type="button" size="sm" variant="ghost" disabled={props.model.pending()} onClick={props.onBack}>
        {t("connector.direct.back")}
      </Button>
      <Show when={props.platform !== "slack" && props.model.probe() && !props.model.connected()}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={props.model.pending()}
          onClick={() => props.model.recheck()}
        >
          {t("connector.direct.checkAgain")}
        </Button>
      </Show>
      <Button type="submit" size="sm" loading={props.model.pending()} disabled={!props.model.canSubmit()}>
        {t(props.model.probe() ? "connector.direct.connect" : "connector.direct.check")}
      </Button>
    </>
  );
}
