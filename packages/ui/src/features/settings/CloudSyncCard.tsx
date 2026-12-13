import type { CloudSyncStatus } from "@codebot/contracts/ipc";
import {
  Button,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  SettingsSection,
} from "@codebot/ui";
import { createEffect, createSignal, Show } from "solid-js";
import { useText } from "../../text";

export interface CloudSyncCardProps {
  status: CloudSyncStatus | null;
  loadFailed: boolean;
  onConnect: (serverUrl: string) => Promise<void>;
  onCancel: () => Promise<void>;
  onDisconnect: () => Promise<void>;
}

export function CloudSyncCard(props: CloudSyncCardProps) {
  const { t, errorMessage } = useText();
  const [address, setAddress] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [problem, setProblem] = createSignal<string | null>(null);

  createEffect(
    () => props.status?.serverUrl ?? "",
    (url) => {
      setAddress(url);
    },
  );

  const signedIn = () => props.status?.state === "signed-in";
  const pending = () => props.status?.state === "pending";
  const saved = () => signedIn() || props.status?.state === "expired";
  const description = () => {
    if (props.loadFailed) return t("cloudSync.loadFailed");
    if (pending()) return t("cloudSync.account.waiting");
    if (signedIn()) return t("cloudSync.account.signedIn", { account: props.status?.account ?? "" });
    if (saved()) return t("cloudSync.account.expired");
    return t("cloudSync.account.description");
  };

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy()) return;
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (cause) {
      setProblem(errorMessage(cause, t("cloudSync.actionFailed")));
    }
    setBusy(false);
  }

  return (
    <SettingsSection title={t("cloudSync.title")} description={t("cloudSync.description")}>
      <ItemGroup class="settings-modal-card">
        <Item data-settings-row="cloudSync.address.title">
          <ItemContent>
            <ItemTitle>{t("cloudSync.address.title")}</ItemTitle>
            <ItemDescription>{t("cloudSync.address.description")}</ItemDescription>
            <Input
              type="url"
              size="sm"
              autocomplete="off"
              spellcheck={false}
              aria-label={t("cloudSync.address.title")}
              placeholder={t("cloudSync.address.placeholder")}
              value={address()}
              disabled={props.status === null || signedIn() || pending()}
              onInput={(event) => setAddress(event.currentTarget.value)}
            />
          </ItemContent>
        </Item>
        <Item data-settings-row="cloudSync.account.title">
          <ItemContent>
            <ItemTitle>{t("cloudSync.account.title")}</ItemTitle>
            <ItemDescription>{description()}</ItemDescription>
            <Show when={problem() ?? props.status?.error}>
              {(message) => <ItemDescription role="alert">{message()}</ItemDescription>}
            </Show>
          </ItemContent>
          <ItemActions>
            <Show when={pending()}>
              <Button variant="outline" size="sm" onClick={() => void run(props.onCancel)}>
                {t("cloudSync.cancel")}
              </Button>
            </Show>
            <Show when={saved()}>
              <Button variant="outline" size="sm" disabled={busy()} onClick={() => void run(props.onDisconnect)}>
                {t("cloudSync.signOut")}
              </Button>
            </Show>
            <Show when={!pending() && !signedIn()}>
              <Button
                size="sm"
                disabled={props.status === null || busy() || address().trim() === ""}
                onClick={() => void run(() => props.onConnect(address().trim()))}
              >
                {t("cloudSync.signIn")}
              </Button>
            </Show>
          </ItemActions>
        </Item>
      </ItemGroup>
    </SettingsSection>
  );
}
