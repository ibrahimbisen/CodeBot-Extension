import {
  type AccountPasswordSignInInput,
  type AccountPasswordSignInProblem,
  type CentralAuthUser,
  isAccountPasswordSignInProblem,
} from "@codebot/contracts/ipc";
import { type DynamicRecord, isDynamicRecord, isString } from "@codebot/contracts/runtime-values";
import { currentText } from "@codebot/ui/text";
import { decodeUser, deviceId, type ExtensionSession } from "./extension-storage";

export const ACCOUNT_API_URL = import.meta.env.VITE_CODEBOT_API_URL;

const REQUEST_TIMEOUT_MS = 20_000;
const DEVICE_NAME = "Chrome extension";

async function accountRequest(
  path: string,
  init: { method: "GET" | "POST" | "PUT" | "DELETE"; body?: object; token?: string },
): Promise<{ response: Response; body: DynamicRecord | null }> {
  const response = await fetch(`${ACCOUNT_API_URL}${path}`, {
    method: init.method,
    cache: "no-store",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return { response, body: await readBody(response) };
}

async function readBody(response: Response): Promise<DynamicRecord | null> {
  try {
    const body = await response.json();
    return isDynamicRecord(body) ? body : null;
  } catch {
    return null;
  }
}

export interface AccountSignInConfig {
  canCreateAccount: boolean;
}

/** Reads the sign-in kind of the account service. The extension signs in only with an email and a password. */
export async function readSignInConfig(): Promise<AccountSignInConfig> {
  const { response, body } = await accountRequest("/v1/auth/config", { method: "GET" });
  const login = isDynamicRecord(body?.login) ? body.login : null;
  if (!response.ok || login?.kind !== "password") throw new Error(currentText().t("extension.signIn.failed"));
  const inApp = isDynamicRecord(login.inApp) ? login.inApp : null;
  return { canCreateAccount: login.signUp === true && isString(inApp?.signUp) };
}

export type PasswordSignInOutcome =
  | { ok: true; session: ExtensionSession }
  | { ok: false; problem: AccountPasswordSignInProblem; retryAfterSeconds?: number };

/**
 * Signs in with the email and password of a CodeBot account (or creates the account). The device fields make the
 * session a mobile session, the same kind as the phone app has.
 */
export async function signInWithPassword(input: AccountPasswordSignInInput): Promise<PasswordSignInOutcome> {
  let answer: { response: Response; body: DynamicRecord | null };
  try {
    answer = await accountRequest(input.createAccount ? "/v1/auth/password/sign-up" : "/v1/auth/password/sign-in", {
      method: "POST",
      body: {
        email: input.email,
        password: input.password,
        ...(input.createAccount && input.name ? { name: input.name } : {}),
        deviceId: await deviceId(),
        deviceName: DEVICE_NAME,
        platform: "unknown",
      },
    });
  } catch {
    return { ok: false, problem: "unreachable" };
  }
  const { response, body } = answer;
  if (!response.ok) {
    const error = isDynamicRecord(body?.error) ? body.error : null;
    const code = error?.code;
    const problem: AccountPasswordSignInProblem = isAccountPasswordSignInProblem(code)
      ? code
      : response.status === 404
        ? "unavailable"
        : "failed";
    const retryAfterSeconds = Number.parseInt(response.headers.get("Retry-After") ?? "", 10);
    return { ok: false, problem, ...(retryAfterSeconds > 0 ? { retryAfterSeconds } : {}) };
  }
  const user = decodeUser(body?.user);
  if (!body || !isString(body.sessionToken) || body.sessionToken.length > 512 || !user) {
    return { ok: false, problem: "failed" };
  }
  return { ok: true, session: { token: body.sessionToken, user } };
}

export async function readAccount(token: string): Promise<CentralAuthUser | null> {
  const { response, body } = await accountRequest("/v1/mobile-auth/session", { method: "GET", token });
  if (response.status === 401) return null;
  const user = response.ok ? decodeUser(body) : null;
  if (!user) throw new Error(currentText().t("extension.signIn.sessionFailed"));
  return user;
}

export async function endSession(token: string): Promise<void> {
  await accountRequest("/v1/mobile-auth/session", { method: "DELETE", token }).catch(() => undefined);
}

export async function saveAnalyticsAnswer(token: string, enabled: boolean): Promise<void> {
  await accountRequest("/v1/me/analytics", { method: "PUT", token, body: { enabled, ageMs: 0 } }).catch(
    () => undefined,
  );
}
