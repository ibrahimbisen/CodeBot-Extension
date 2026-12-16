import { INPUT_LIMITS } from "@codebot/contracts/input-limits";
import {
  ACCOUNT_PASSWORD_MAX_LENGTH,
  ACCOUNT_PASSWORD_MIN_LENGTH,
  type AccountPasswordSignInInput,
  type AccountPasswordSignInProblem,
  type AccountPasswordSignInResult,
} from "@codebot/contracts/ipc";
import { normalizeEmailAddress, validateProfileName } from "@codebot/contracts/validation";
import { Button, CircleCheck, Confetti, Input } from "@codebot/ui";
import { createSignal, Show, untrack } from "solid-js";
import { useText } from "../../text";

export interface AccountPasswordSignInProps {
  canCreateAccount: boolean;
  signedInUser?: string | null | undefined;
  initialMode?: Mode | undefined;
  onSubmit: (input: AccountPasswordSignInInput) => Promise<AccountPasswordSignInResult>;
}

export type AccountPasswordSignInMode = "sign-in" | "create";
type Mode = AccountPasswordSignInMode;
type Field = "email" | "password" | "passwordAgain" | "name";

const EMAIL_PLACEHOLDER = "you@example.com";

const PROBLEM_TEXT = {
  wrong_password: "account.password.problem.wrongPassword",
  email_invalid: "account.password.problem.emailInvalid",
  email_taken: "account.password.problem.emailTaken",
  password_short: "account.password.problem.passwordLong",
  password_long: "account.password.problem.passwordLong",
  name_invalid: "account.password.problem.nameInvalid",
  sign_up_closed: "account.password.problem.signUpClosed",
  rate_limited: "account.password.problem.rateLimited",
  account_disabled: "account.password.problem.accountDisabled",
  https_required: "account.password.problem.httpsRequired",
  unreachable: "account.password.problem.unreachable",
  unavailable: "account.password.problem.unavailable",
  failed: "account.password.problem.failed",
} as const satisfies Record<AccountPasswordSignInProblem, string>;

const PROBLEM_FIELD: Partial<Record<AccountPasswordSignInProblem, Field>> = {
  wrong_password: "password",
  email_invalid: "email",
  email_taken: "email",
  password_short: "password",
  password_long: "password",
  name_invalid: "name",
};

export function AccountPasswordSignIn(props: AccountPasswordSignInProps) {
  const { t } = useText();
  const [mode, setMode] = createSignal<Mode>(untrack(() => props.initialMode) ?? "sign-in");
  const [email, setEmail] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [passwordAgain, setPasswordAgain] = createSignal("");
  const [name, setName] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<{ field: Field | null; message: string } | null>(null);
  const [signedIn, setSignedIn] = createSignal(false);
  let emailInput: HTMLInputElement | undefined;
  let passwordInput: HTMLInputElement | undefined;
  let successMark: HTMLSpanElement | undefined;

  const creating = () => mode() === "create" && props.canCreateAccount;
  const fieldError = (field: Field) => {
    const shown = error();
    return shown?.field === field ? shown.message : null;
  };

  function edit(setter: (value: string) => void) {
    return (value: string) => {
      setter(value);
      setError(null);
    };
  }

  function switchMode(next: Mode) {
    if (busy()) return;
    setMode(next);
    setError(null);
    setPassword("");
    setPasswordAgain("");
    queueMicrotask(() => (email().trim() ? passwordInput : emailInput)?.focus());
  }

  function checkFields(): { field: Field; message: string } | null {
    if (!email().trim() || !normalizeEmailAddress(email())) {
      return {
        field: "email",
        message: email().trim() ? t("account.password.problem.emailInvalid") : t("account.login.emailRequired"),
      };
    }
    if (password() === "") return { field: "password", message: t("account.password.passwordRequired") };
    if (!creating()) return null;
    if (password().length < ACCOUNT_PASSWORD_MIN_LENGTH) {
      return {
        field: "password",
        message: t("account.password.passwordShort", { count: ACCOUNT_PASSWORD_MIN_LENGTH }),
      };
    }
    if (password() !== passwordAgain()) {
      return { field: "passwordAgain", message: t("account.password.passwordMismatch") };
    }
    if (name().trim() !== "" && validateProfileName(name()).error) {
      return { field: "name", message: t("account.password.problem.nameInvalid") };
    }
    return null;
  }

  async function submit() {
    if (busy() || signedIn()) return;
    const problem = checkFields();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const normalized = normalizeEmailAddress(email()) ?? email().trim();
    const input: AccountPasswordSignInInput = creating()
      ? { email: normalized, password: password(), createAccount: true, name: name().trim() }
      : { email: normalized, password: password() };
    let result: AccountPasswordSignInResult;
    try {
      result = await props.onSubmit(input);
    } catch {
      result = { ok: false, problem: "failed" };
    }
    setBusy(false);
    if (result.ok) {
      setPassword("");
      setPasswordAgain("");
      setSignedIn(true);
      return;
    }
    const field = PROBLEM_FIELD[result.problem] ?? null;
    const message =
      result.problem === "password_short"
        ? t("account.password.passwordShort", { count: ACCOUNT_PASSWORD_MIN_LENGTH })
        : t(PROBLEM_TEXT[result.problem]);
    setError({ field, message });
    if (field === "password") queueMicrotask(() => passwordInput?.select());
  }

  const describedBy = (field: Field) => (fieldError(field) ? `account-password-${field}-error` : undefined);

  const fieldMessage = (field: Field) => (
    <Show when={fieldError(field)}>
      {(message) => (
        <p id={`account-password-${field}-error`} class="account-password-field-error" role="alert">
          {message()}
        </p>
      )}
    </Show>
  );

  return (
    <section
      class="account-login account-password-sign-in"
      data-mode={creating() ? "create" : "sign-in"}
      aria-labelledby="account-password-title"
      aria-describedby="account-password-description"
    >
      <Show
        when={!signedIn()}
        fallback={
          <div class="account-password-success" role="status" aria-live="polite">
            <span
              ref={(element) => {
                successMark = element;
              }}
              class="account-password-success-mark"
            >
              <CircleCheck size={28} aria-hidden="true" />
            </span>
            <h3 id="account-password-title" class="account-password-title">
              {t("account.password.signedInTitle")}
            </h3>
            <p id="account-password-description" class="account-login-description">
              {props.signedInUser
                ? t("account.password.signedInDescription", { user: props.signedInUser })
                : t("account.login.signedInTitle")}
            </p>
            <Confetti origin={successMark} />
          </div>
        }
      >
        <h3 id="account-password-title" class="account-password-title">
          {creating() ? t("account.password.createTitle") : t("account.password.title")}
        </h3>
        <p id="account-password-description" class="account-login-description">
          {creating() ? t("account.password.createDescription") : t("account.password.description")}
        </p>
        <form
          class="account-login-form"
          aria-busy={busy() ? "true" : "false"}
          novalidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div class="account-password-field">
            <label class="sr-only" for="account-password-email">
              {t("account.password.email")}
            </label>
            <Input
              ref={(element) => {
                emailInput = element;
              }}
              id="account-password-email"
              type="email"
              autocomplete="email"
              autocapitalize="none"
              inputmode="email"
              spellcheck={false}
              placeholder={EMAIL_PLACEHOLDER}
              maxlength={INPUT_LIMITS.email}
              value={email()}
              disabled={busy()}
              aria-invalid={fieldError("email") ? "true" : undefined}
              aria-describedby={describedBy("email")}
              onValueChange={edit(setEmail)}
            />
            {fieldMessage("email")}
          </div>
          <div class="account-password-field">
            <label class="sr-only" for="account-password-password">
              {t("account.password.password")}
            </label>
            <Input
              ref={(element) => {
                passwordInput = element;
              }}
              id="account-password-password"
              type="password"
              autocomplete={creating() ? "new-password" : "current-password"}
              placeholder={t("account.password.passwordPlaceholder")}
              maxlength={ACCOUNT_PASSWORD_MAX_LENGTH}
              value={password()}
              disabled={busy()}
              aria-invalid={fieldError("password") ? "true" : undefined}
              aria-describedby={describedBy("password")}
              onValueChange={edit(setPassword)}
            />
            {fieldMessage("password")}
          </div>
          <Show when={creating()}>
            <div class="account-password-field">
              <label class="sr-only" for="account-password-again">
                {t("account.password.passwordAgain")}
              </label>
              <Input
                id="account-password-again"
                type="password"
                autocomplete="new-password"
                placeholder={t("account.password.passwordAgainPlaceholder")}
                maxlength={ACCOUNT_PASSWORD_MAX_LENGTH}
                value={passwordAgain()}
                disabled={busy()}
                aria-invalid={fieldError("passwordAgain") ? "true" : undefined}
                aria-describedby={describedBy("passwordAgain")}
                onValueChange={edit(setPasswordAgain)}
              />
              {fieldMessage("passwordAgain")}
            </div>
            <div class="account-password-field">
              <label class="sr-only" for="account-password-name">
                {t("account.password.name")}
              </label>
              <Input
                id="account-password-name"
                type="text"
                autocomplete="name"
                placeholder={t("account.password.namePlaceholder")}
                maxlength={INPUT_LIMITS.accountName}
                value={name()}
                disabled={busy()}
                aria-invalid={fieldError("name") ? "true" : undefined}
                aria-describedby={describedBy("name")}
                onValueChange={edit(setName)}
              />
              {fieldMessage("name")}
            </div>
          </Show>
          <Show when={error()?.field === null ? error()?.message : null}>
            {(message) => (
              <p class="account-login-error" role="alert">
                {message()}
              </p>
            )}
          </Show>
          <Button variant="default" type="submit" class="account-login-primary" disabled={busy()}>
            <Show
              when={busy()}
              fallback={creating() ? t("account.password.submitCreate") : t("account.password.submit")}
            >
              <span class="account-login-button-spinner" aria-hidden="true" />
              {creating() ? t("account.password.creating") : t("account.password.signingIn")}
            </Show>
          </Button>
          <Show when={props.canCreateAccount}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="account-password-switch"
              disabled={busy()}
              onClick={() => switchMode(creating() ? "sign-in" : "create")}
            >
              {creating() ? t("account.password.toSignIn") : t("account.password.toCreate")}
            </Button>
          </Show>
        </form>
      </Show>
    </section>
  );
}
