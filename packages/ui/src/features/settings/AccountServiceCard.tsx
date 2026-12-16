import {
  type AccountPasswordSignInInput,
  type AccountPasswordSignInResult,
  type AccountServiceCheck,
  type AccountServiceSettings,
  type AccountSignInInput,
  type CentralAuthState,
  DEFAULT_ACCOUNT_SERVICE_URL,
} from "@codebot/contracts/ipc";
import {
  Badge,
  Button,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  SettingsSection,
  Text,
} from "@codebot/ui";
import { createEffect, createSignal, Match, onCleanup, Show, Switch } from "solid-js";
import { useText } from "../../text";
import { AccountPasswordSignIn } from "../account/AccountPasswordSignIn";

export interface AccountServiceModel {
  state: CentralAuthState;
  settings: AccountServiceSettings | null;
  onSaveUrl: (url: string | null) => Promise<void>;
  onCheckUrl: (address: string) => Promise<AccountServiceCheck>;
  onSignIn: (input?: AccountSignInInput) => Promise<void>;
  onCancelSignIn: () => Promise<void>;
  onPasswordSignIn?: ((input: AccountPasswordSignInInput) => Promise<AccountPasswordSignInResult>) | undefined;
  onSignOut?: (() => Promise<void>) | undefined;
}

interface AccountServiceCardProps {
  model: AccountServiceModel;
}

type ServerCheck =
  | { phase: "idle" }
  | { phase: "checking"; url: string }
  | { phase: "found"; url: string; result: AccountServiceCheck }
  | { phase: "failed"; url: string; message: string };

type FailureKey = "account.service.saveFailed" | "account.service.signInFailed" | "account.menu.signOutFailed";

const SECURE_PREFIX = "https://";
const SIGNED_IN_CELEBRATION_MS = 2_400;

function addressOf(url: string | null): string {
  if (url === null) return "";
  return url.startsWith(SECURE_PREFIX) ? url.slice(SECURE_PREFIX.length) : url;
}

export function AccountServiceCard(props: AccountServiceCardProps) {
  const { t, errorMessage } = useText();
  const [editing, setEditing] = createSignal(false);
  const [address, setAddress] = createSignal("");
  const [editProblem, setEditProblem] = createSignal<string | null>(null);
  const [check, setCheck] = createSignal<ServerCheck>({ phase: "idle" });
  const [busy, setBusy] = createSignal(false);
  const [problem, setProblem] = createSignal<string | null>(null);
  const [creating, setCreating] = createSignal(false);
  const [celebrating, setCelebrating] = createSignal(false);
  let celebrationTimer: number | undefined;
  onCleanup(() => window.clearTimeout(celebrationTimer));
  let addressInput: HTMLInputElement | undefined;
  let checkGeneration = 0;

  const serverUrl = () => props.model.settings?.url ?? DEFAULT_ACCOUNT_SERVICE_URL;
  const fixed = () => props.model.settings?.fixedByEnvironment === true;
  const signedIn = () => props.model.state.status === "signed_in" && !celebrating();
  const waiting = () => props.model.state.status === "browser_sign_in" && props.model.state.issue === undefined;
  const issue = () => {
    const state = props.model.state;
    return state.status === "browser_sign_in" || state.status === "error" ? state.issue : undefined;
  };
  const currentCheck = (): ServerCheck => {
    const value = check();
    return value.phase === "idle" || value.url === serverUrl() ? value : { phase: "idle" };
  };
  const checking = () => currentCheck().phase === "checking";
  const found = () => {
    const value = currentCheck();
    return value.phase === "found" ? value.result : null;
  };
  const failure = () => {
    const value = currentCheck();
    return value.phase === "failed" ? value.message : null;
  };
  const providerName = () => found()?.providerName ?? null;
  const canCreateAccount = () => found()?.canCreateAccount === true;
  const inApp = () => {
    const result = found();
    return (
      props.model.onPasswordSignIn !== undefined &&
      result !== null &&
      result.providerName === null &&
      result.passwordSignIn
    );
  };
  const showInApp = () => (inApp() || celebrating()) && !editing() && !waiting();
  const signInInput = (createAccount: boolean): AccountSignInInput | undefined =>
    createAccount ? { createAccount: true } : undefined;
  const signedInUser = () => {
    const state = props.model.state;
    if (state.status !== "signed_in") return "";
    return state.user.name?.trim() || state.user.email;
  };

  async function passwordSignIn(input: AccountPasswordSignInInput): Promise<AccountPasswordSignInResult> {
    const onPasswordSignIn = props.model.onPasswordSignIn;
    if (!onPasswordSignIn) return { ok: false, problem: "unavailable" };
    setProblem(null);
    window.clearTimeout(celebrationTimer);
    setCelebrating(true);
    const result = await onPasswordSignIn(input).catch(
      (): AccountPasswordSignInResult => ({ ok: false, problem: "failed" }),
    );
    if (result.ok) celebrationTimer = window.setTimeout(() => setCelebrating(false), SIGNED_IN_CELEBRATION_MS);
    else setCelebrating(false);
    return result;
  }

  const shownUser = () => {
    const state = props.model.state;
    return state.status === "signed_in" ? state.user.name?.trim() || state.user.email : null;
  };

  createEffect(
    () => (signedIn() || props.model.settings === null ? null : serverUrl()),
    (url) => {
      if (url !== null && currentCheck().phase === "idle") void verify(url);
    },
  );

  async function verify(url: string): Promise<AccountServiceCheck | null> {
    const generation = ++checkGeneration;
    setCheck({ phase: "checking", url });
    try {
      const result = await props.model.onCheckUrl(addressOf(url));
      if (generation !== checkGeneration) return null;
      setCheck({ phase: "found", url, result });
      return result;
    } catch (cause) {
      if (generation === checkGeneration) {
        setCheck({ phase: "failed", url, message: errorMessage(cause, t("account.service.checkFailed")) });
      }
      return null;
    }
  }

  async function attempt(action: () => Promise<void>, fallbackKey: FailureKey): Promise<boolean> {
    try {
      await action();
      return true;
    } catch (cause) {
      setProblem(errorMessage(cause, t(fallbackKey)));
      return false;
    }
  }

  async function signIn(createAccount: boolean) {
    if (busy()) return;
    setBusy(true);
    setProblem(null);
    setCreating(createAccount);
    const result = found() ?? (await verify(serverUrl()));
    if (result !== null) {
      await attempt(() => props.model.onSignIn(signInInput(createAccount)), "account.service.signInFailed");
    }
    setBusy(false);
  }

  function openEditor() {
    setAddress(addressOf(serverUrl()));
    setEditProblem(null);
    setProblem(null);
    setEditing(true);
    queueMicrotask(() => addressInput?.focus());
  }

  function closeEditor() {
    setEditing(false);
    setEditProblem(null);
  }

  async function saveAddress(next: string | null) {
    if (busy()) return;
    setBusy(true);
    setEditProblem(null);
    let url: string | null = null;
    if (next !== null) {
      try {
        url = (await props.model.onCheckUrl(next)).url;
      } catch (cause) {
        setEditProblem(errorMessage(cause, t("account.service.checkFailed")));
        setBusy(false);
        return;
      }
    }
    try {
      await props.model.onSaveUrl(url);
      checkGeneration += 1;
      setCheck({ phase: "idle" });
      setEditing(false);
    } catch (cause) {
      setEditProblem(errorMessage(cause, t("account.service.saveFailed")));
    }
    setBusy(false);
  }

  async function signOut(onSignOut: () => Promise<void>, changeServer: boolean) {
    if (busy()) return;
    setBusy(true);
    setProblem(null);
    const done = await attempt(onSignOut, "account.menu.signOutFailed");
    setBusy(false);
    if (done && changeServer) openEditor();
  }

  const signInLabel = () => {
    if (checking()) return t("account.service.checking");
    const provider = providerName();
    return provider === null ? t("account.service.signIn.action") : t("account.service.signIn.provider", { provider });
  };

  const errorText = (message: string) => (
    <Text role="alert" class="settings-modal-error">
      {message}
    </Text>
  );

  return (
    <SettingsSection title={t("account.service.title")} description={t("account.service.description")}>
      <ItemGroup class="settings-modal-card">
        <Show
          when={!signedIn()}
          fallback={
            <Item data-settings-row="account.service.connected.title">
              <ItemContent>
                <ItemTitle>
                  <span class="account-service-status">
                    <Badge variant="success-light">{t("account.service.connected.badge")}</Badge>
                    {t("account.service.connected.title", { host: addressOf(serverUrl()) })}
                  </span>
                </ItemTitle>
                <ItemDescription>
                  {t("account.service.connected.description", { user: signedInUser() })}
                </ItemDescription>
                <Show when={problem()}>{(message) => errorText(message())}</Show>
              </ItemContent>
              <Show when={props.model.onSignOut}>
                {(onSignOut) => (
                  <ItemActions>
                    <Show when={!fixed()}>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy()}
                        onClick={() => void signOut(onSignOut(), true)}
                      >
                        {t("account.service.changeServer")}
                      </Button>
                    </Show>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy()}
                      onClick={() => void signOut(onSignOut(), false)}
                    >
                      {t("account.menu.signOut")}
                    </Button>
                  </ItemActions>
                )}
              </Show>
            </Item>
          }
        >
          <Item data-settings-row="account.service.server">
            <ItemContent>
              <ItemTitle>
                <span class="account-service-server">
                  <span>{t("account.service.server", { host: addressOf(serverUrl()) })}</span>
                  <Show when={!fixed() && !editing() && !waiting()}>
                    <Button variant="link" size="xs" disabled={busy()} onClick={openEditor}>
                      {t("account.service.change")}
                    </Button>
                  </Show>
                </span>
              </ItemTitle>
              <Switch
                fallback={
                  <ItemDescription>
                    {fixed() ? t("account.service.address.fixed") : t("account.service.signIn.description")}
                  </ItemDescription>
                }
              >
                <Match when={showInApp()}>{null}</Match>
                <Match when={waiting()}>
                  <ItemDescription aria-live="polite">
                    {providerName() === null
                      ? t("account.service.signIn.waiting")
                      : t("account.service.signIn.waitingProvider", { provider: providerName() ?? "" })}
                  </ItemDescription>
                </Match>
                <Match when={checking()}>
                  <ItemDescription aria-live="polite">{t("account.service.checkingStatus")}</ItemDescription>
                </Match>
                <Match when={found()}>
                  {(result) => (
                    <ItemDescription aria-live="polite">
                      <span class="account-service-status">
                        <Badge variant="success-light">{t("account.service.found")}</Badge>
                        {result().providerName !== null
                          ? t("account.service.foundProvider", { provider: result().providerName ?? "" })
                          : result().canCreateAccount
                            ? t("account.service.foundOwnAccounts")
                            : t("account.service.foundNext")}
                      </span>
                    </ItemDescription>
                  )}
                </Match>
                <Match when={failure()}>{(message) => errorText(message())}</Match>
              </Switch>
              <Show when={issue()}>{(shown) => errorText(shown().message)}</Show>
              <Show when={problem()}>{(message) => errorText(message())}</Show>
            </ItemContent>
            <Show when={!showInApp()}>
              <ItemActions>
                <Show
                  when={waiting()}
                  fallback={
                    <Show
                      when={failure() === null}
                      fallback={
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy() || editing()}
                          onClick={() => void verify(serverUrl())}
                        >
                          {t("account.service.tryAgain")}
                        </Button>
                      }
                    >
                      <Show when={canCreateAccount()}>
                        <Button
                          size="sm"
                          disabled={busy() || checking() || editing()}
                          onClick={() => void signIn(true)}
                        >
                          {t("account.service.createAccount")}
                        </Button>
                      </Show>
                      <Button
                        size="sm"
                        variant={canCreateAccount() ? "outline" : "default"}
                        disabled={busy() || checking() || editing()}
                        onClick={() => void signIn(false)}
                      >
                        {signInLabel()}
                      </Button>
                    </Show>
                  }
                >
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void attempt(() => props.model.onSignIn(signInInput(creating())), "account.service.signInFailed")
                    }
                  >
                    {t("account.service.signIn.openAgain")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void attempt(props.model.onCancelSignIn, "account.service.signInFailed")}
                  >
                    {t("account.service.signIn.cancel")}
                  </Button>
                </Show>
              </ItemActions>
            </Show>
          </Item>
          <Show when={showInApp()}>
            <Item data-settings-row="account.password.title">
              <ItemContent>
                <AccountPasswordSignIn
                  canCreateAccount={canCreateAccount()}
                  signedInUser={shownUser()}
                  onSubmit={passwordSignIn}
                />
              </ItemContent>
            </Item>
          </Show>
          <Show when={editing()}>
            <Item data-settings-row="account.service.address.title">
              <ItemContent>
                <ItemTitle>{t("account.service.address.title")}</ItemTitle>
                <Input
                  ref={(element) => {
                    addressInput = element;
                  }}
                  class="account-service-address"
                  type="text"
                  inputmode="url"
                  size="sm"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck={false}
                  aria-label={t("account.service.address.title")}
                  placeholder={t("account.service.address.placeholder")}
                  value={address()}
                  disabled={busy()}
                  onInput={(event) => {
                    setAddress(event.currentTarget.value);
                    setEditProblem(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && address().trim() !== "") void saveAddress(address());
                  }}
                />
                <Show
                  when={editProblem()}
                  fallback={
                    <ItemDescription aria-live="polite">
                      {busy() ? t("account.service.checkingStatus") : t("account.service.address.description")}
                    </ItemDescription>
                  }
                >
                  {(message) => errorText(message())}
                </Show>
              </ItemContent>
              <ItemActions>
                <Button
                  size="sm"
                  disabled={busy() || address().trim() === ""}
                  title={address().trim() === "" ? t("account.service.connectNeedsAddress") : undefined}
                  onClick={() => void saveAddress(address())}
                >
                  {t("account.service.save")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy() || serverUrl() === DEFAULT_ACCOUNT_SERVICE_URL}
                  title={addressOf(DEFAULT_ACCOUNT_SERVICE_URL)}
                  onClick={() => void saveAddress(null)}
                >
                  {t("account.service.useDefault")}
                </Button>
                <Button variant="ghost" size="sm" disabled={busy()} onClick={closeEditor}>
                  {t("account.service.signIn.cancel")}
                </Button>
              </ItemActions>
            </Item>
          </Show>
        </Show>
      </ItemGroup>
    </SettingsSection>
  );
}
