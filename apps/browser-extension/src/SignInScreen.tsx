import { AppLogo } from "@codebot/brand";
import type { AccountPasswordSignInInput, AccountPasswordSignInResult, CentralAuthState } from "@codebot/contracts/ipc";
import { Button } from "@codebot/ui";
import { AccountPasswordSignIn } from "@codebot/ui/features/account/AccountPasswordSignIn";
import { useText } from "@codebot/ui/text";
import { createSignal, onSettled, Show } from "solid-js";
import { readSignInConfig, signInWithPassword } from "./account";
import { track } from "./analytics";
import type { ExtensionSession } from "./extension-storage";

const PRODUCT_NAME = "CodeBot";

interface SignInScreenProps {
  login: CentralAuthState;
  onRetry: () => Promise<void>;
  onSignedIn: (session: ExtensionSession) => Promise<void>;
}

const variant = import.meta.env.DEV ? "dev" : "production";

export function SignInScreen(props: SignInScreenProps) {
  const { t, sourceText } = useText();
  const [canCreateAccount, setCanCreateAccount] = createSignal(false);
  const [retrying, setRetrying] = createSignal(false);

  onSettled(() => {
    void readSignInConfig()
      .then((config) => setCanCreateAccount(config.canCreateAccount))
      .catch(() => undefined);
  });

  async function submit(input: AccountPasswordSignInInput): Promise<AccountPasswordSignInResult> {
    const outcome = await signInWithPassword(input);
    if (!outcome.ok) {
      void track("account_sign_in_completed", {
        method: "password",
        result: "failed",
        failure_code: outcome.problem === "unreachable" ? "auth_api_unavailable" : "unknown",
      });
      return outcome;
    }
    await props.onSignedIn(outcome.session);
    return { ok: true, state: { status: "signed_in", user: outcome.session.user } };
  }

  async function retry() {
    setRetrying(true);
    try {
      await props.onRetry();
    } finally {
      setRetrying(false);
    }
  }

  const issue = () => (props.login.status === "error" ? props.login.issue : null);

  return (
    <main class="account-login-screen">
      <div class="account-login-shell">
        <header class="account-login-brand-lockup">
          <AppLogo variant={variant} animation="blink" interactive class="account-login-logo" />
          <span class="account-login-wordmark">{PRODUCT_NAME}</span>
        </header>
        <Show when={props.login.status !== "loading"} fallback={<span class="account-login-spinner" role="status" />}>
          <Show
            when={issue()}
            fallback={<AccountPasswordSignIn canCreateAccount={canCreateAccount()} onSubmit={submit} />}
          >
            {(shown) => (
              <section class="account-login" aria-labelledby="extension-sign-in-title">
                <h1 id="extension-sign-in-title" class="account-login-title">
                  {t("extension.signIn.title")}
                </h1>
                <p class="account-login-error" role="alert">
                  {sourceText(shown().message)}
                </p>
                <Button
                  variant="default"
                  type="button"
                  class="account-login-primary"
                  disabled={retrying()}
                  onClick={() => void retry()}
                >
                  {t("common.tryAgain")}
                </Button>
              </section>
            )}
          </Show>
        </Show>
      </div>
    </main>
  );
}
