import {
  OPENCODE_SERVER_MIN_VERSION,
  OPENCODE_SERVER_MODES,
  type OpenCodeServerCheck,
  type OpenCodeServerCheckInput,
  type OpenCodeServerMode,
  type OpenCodeServerSettings,
  type OpenCodeServerUpdate,
} from "@codebot/contracts/ipc";
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertIcon,
  Button,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsSection,
  TriangleAlert,
} from "@codebot/ui";
import { createEffect, createSignal, Show, untrack } from "solid-js";
import { useText } from "../../text";

export interface OpenCodeServerControl {
  value: OpenCodeServerSettings | null;
  pending: boolean;
  error: string | null;
  onSave: (update: OpenCodeServerUpdate) => void;
  onCheck: (input: OpenCodeServerCheckInput) => Promise<OpenCodeServerCheck>;
}

interface Draft {
  mode: OpenCodeServerMode;
  url: string;
  username: string;
  folder: string;
  password: string;
  clearPassword: boolean;
}

function draftOf(value: OpenCodeServerSettings | null): Draft {
  return {
    mode: value?.mode ?? "local",
    url: value?.url ?? "",
    username: value?.username ?? "",
    folder: value?.folder ?? "",
    password: "",
    clearPassword: false,
  };
}

export function OpenCodeServerSection(props: {
  control: OpenCodeServerControl;
  disabled: boolean | undefined;
  menuMount: HTMLElement | undefined;
}) {
  const { t, errorMessage } = useText();
  const [draft, setDraft] = createSignal<Draft>(draftOf(props.control.value));
  const [baseline, setBaseline] = createSignal<Draft>(draftOf(props.control.value));
  const [saved, setSaved] = createSignal(false);
  const [check, setCheck] = createSignal<{ text: string; ok: boolean } | null>(null);
  const [checking, setChecking] = createSignal(false);
  const dirty = () => JSON.stringify(draft()) !== JSON.stringify(baseline());
  const reset = (value: OpenCodeServerSettings | null) => {
    setDraft(draftOf(value));
    setBaseline(draftOf(value));
  };
  createEffect(
    () => props.control.value,
    (value) => {
      if (untrack(() => dirty() && !(saved() && !props.control.error))) return;
      reset(value);
    },
  );
  const busy = () => Boolean(props.disabled || props.control.pending || props.control.value === null);
  const remote = () => draft().mode === "remote";
  const change = (next: Partial<Draft>) => {
    setSaved(false);
    setCheck(null);
    setDraft((current) => ({ ...current, ...next }));
  };
  const modeLabel = (mode: OpenCodeServerMode) =>
    mode === "remote" ? t("provider.settings.openCodeServerRemote") : t("provider.settings.openCodeServerLocal");
  const save = () => {
    const current = draft();
    setSaved(true);
    props.control.onSave({
      mode: current.mode,
      url: current.url,
      username: current.username,
      folder: current.folder,
      password: current.password === "" ? null : current.password,
      clearPassword: current.clearPassword && current.password === "",
    });
  };
  const test = async () => {
    const current = draft();
    setChecking(true);
    setCheck(null);
    try {
      const result = await props.control.onCheck({
        url: current.url,
        username: current.username,
        password: current.password === "" ? (current.clearPassword ? "" : null) : current.password,
      });
      setCheck({ text: checkText(result, current.url.trim()), ok: result.status === "connected" });
    } catch (error) {
      setCheck({ text: errorMessage(error, t("provider.settings.openCodeServerLoadFailed")), ok: false });
    } finally {
      setChecking(false);
    }
  };
  const checkText = (result: OpenCodeServerCheck, url: string): string => {
    switch (result.status) {
      case "connected":
        return t("provider.settings.openCodeServerConnected", { version: result.version ?? "" });
      case "invalid-url":
        return t("error.provider.opencodeRemoteInvalidUrl");
      case "unauthorized":
        return t("error.provider.opencodeRemoteUnauthorized");
      case "outdated":
        return t("error.provider.opencodeRemoteOutdated", {
          version: result.version ?? "?",
          minimum: OPENCODE_SERVER_MIN_VERSION,
        });
      case "not-opencode":
        return t("error.provider.opencodeRemoteNotOpenCode", { url });
      case "unreachable":
        return t("error.provider.opencodeRemoteUnreachable", { url });
    }
  };
  return (
    <SettingsSection title={t("provider.settings.openCodeServer")}>
      <ItemGroup class="settings-modal-card">
        <Item class="settings-modal-row">
          <ItemContent>
            <ItemTitle id="provider-settings-opencode-server-label">{t("provider.settings.openCodeServer")}</ItemTitle>
            <Show
              when={props.control.error}
              fallback={
                <ItemDescription>
                  {remote()
                    ? t("provider.settings.openCodeServerRemoteDescription")
                    : t("provider.settings.openCodeServerLocalDescription")}
                </ItemDescription>
              }
            >
              {(message) => (
                <ItemDescription class="provider-settings-error" role="alert">
                  {message()}
                </ItemDescription>
              )}
            </Show>
          </ItemContent>
          <ItemActions>
            <Select<OpenCodeServerMode>
              options={[...OPENCODE_SERVER_MODES]}
              value={draft().mode}
              disabled={busy()}
              placement="bottom-end"
              onChange={(mode) => {
                if (mode && mode !== draft().mode) change({ mode });
              }}
              itemComponent={(item) => <SelectItem item={item.item}>{modeLabel(item.item.rawValue)}</SelectItem>}
            >
              <SelectTrigger size="sm" aria-labelledby="provider-settings-opencode-server-label">
                <SelectValue<OpenCodeServerMode>>
                  {(state) => {
                    const selected = state.selectedOption();
                    return selected ? modeLabel(selected) : "";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent mount={props.menuMount} />
            </Select>
          </ItemActions>
        </Item>
        <Show when={remote()}>
          <Item class="settings-modal-row">
            <Alert tone="warning">
              <AlertIcon>
                <TriangleAlert />
              </AlertIcon>
              <AlertContent>
                <AlertDescription>{t("provider.settings.openCodeServerWarning")}</AlertDescription>
              </AlertContent>
            </Alert>
          </Item>
          <Item class="settings-modal-row provider-environment-row">
            <div class="provider-environment-fields">
              <Input
                size="sm"
                class="provider-environment-mono"
                spellcheck={false}
                autocomplete="off"
                inputmode="url"
                placeholder={t("provider.settings.openCodeServerUrlPlaceholder")}
                aria-label={t("provider.settings.openCodeServerUrl")}
                disabled={busy()}
                value={draft().url}
                onValueChange={(url) => change({ url })}
              />
              <Input
                size="sm"
                spellcheck={false}
                autocomplete="off"
                placeholder={t("provider.settings.openCodeServerUsernamePlaceholder")}
                aria-label={t("provider.settings.openCodeServerUsername")}
                disabled={busy()}
                value={draft().username}
                onValueChange={(username) => change({ username })}
              />
              <Input
                size="sm"
                type="password"
                spellcheck={false}
                autocomplete="new-password"
                placeholder={
                  props.control.value?.passwordSaved && !draft().clearPassword
                    ? t("provider.settings.openCodeServerPasswordSaved")
                    : t("provider.settings.openCodeServerPasswordPlaceholder")
                }
                aria-label={t("provider.settings.openCodeServerPassword")}
                disabled={busy()}
                value={draft().password}
                onValueChange={(password) => change({ password })}
              />
              <Input
                size="sm"
                class="provider-environment-mono"
                spellcheck={false}
                autocomplete="off"
                placeholder={t("provider.settings.openCodeServerFolderPlaceholder")}
                aria-label={t("provider.settings.openCodeServerFolder")}
                disabled={busy()}
                value={draft().folder}
                onValueChange={(folder) => change({ folder })}
              />
              <ItemDescription>{t("provider.settings.openCodeServerFolderDescription")}</ItemDescription>
            </div>
          </Item>
          <Item class="settings-modal-row">
            <ItemContent>
              <Show
                when={check()}
                fallback={
                  <ItemDescription>{checking() ? t("provider.settings.openCodeServerChecking") : ""}</ItemDescription>
                }
              >
                {(shown) => (
                  <ItemDescription class={shown().ok ? undefined : "provider-settings-error"} role="status">
                    {shown().text}
                  </ItemDescription>
                )}
              </Show>
            </ItemContent>
            <ItemActions>
              <Show when={props.control.value?.passwordSaved && !draft().clearPassword}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy()}
                  onClick={() => change({ clearPassword: true, password: "" })}
                >
                  {t("provider.settings.openCodeServerPasswordClear")}
                </Button>
              </Show>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={checking()}
                disabled={busy() || draft().url.trim() === ""}
                onClick={() => void test()}
              >
                {t("provider.settings.openCodeServerCheck")}
              </Button>
            </ItemActions>
          </Item>
        </Show>
        <Show when={dirty() || (saved() && !props.control.pending && !props.control.error)}>
          <Item class="settings-modal-row">
            <ItemContent>
              <ItemDescription>{dirty() ? "" : t("provider.settings.openCodeServerSaved")}</ItemDescription>
            </ItemContent>
            <Show when={dirty()}>
              <ItemActions>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={props.control.pending}
                  onClick={() => {
                    setCheck(null);
                    reset(props.control.value);
                  }}
                >
                  {t("provider.settings.openCodeServerDiscard")}
                </Button>
                <Button type="button" size="sm" loading={props.control.pending} disabled={busy()} onClick={save}>
                  {t("provider.settings.openCodeServerSave")}
                </Button>
              </ItemActions>
            </Show>
          </Item>
        </Show>
      </ItemGroup>
    </SettingsSection>
  );
}
