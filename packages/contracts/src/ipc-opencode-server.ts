import { isDynamicRecord, isOneOf, isString } from "./runtime-values";

export const OPENCODE_SERVER_MODES = ["local", "remote"] as const;
export type OpenCodeServerMode = (typeof OPENCODE_SERVER_MODES)[number];

export const OPENCODE_SERVER_DEFAULT_USERNAME = "opencode";
export const OPENCODE_SERVER_MIN_VERSION = "2.0.0";
export const OPENCODE_SERVER_LIMITS = { url: 2_048, username: 256, password: 1_024, folder: 4_096 } as const;

export interface OpenCodeServerSettings {
  mode: OpenCodeServerMode;
  url: string;
  username: string;
  folder: string;
  passwordSaved: boolean;
}

export interface OpenCodeServerUpdate {
  mode: OpenCodeServerMode;
  url: string;
  username: string;
  folder: string;
  password: string | null;
  clearPassword: boolean;
}

export const OPENCODE_SERVER_CHECK_STATUSES = [
  "connected",
  "invalid-url",
  "unreachable",
  "unauthorized",
  "outdated",
  "not-opencode",
] as const;
export type OpenCodeServerCheckStatus = (typeof OPENCODE_SERVER_CHECK_STATUSES)[number];

export interface OpenCodeServerCheck {
  status: OpenCodeServerCheckStatus;
  version: string | null;
}

export interface OpenCodeServerCheckInput {
  url: string;
  username: string;
  password: string | null;
}

export function isOpenCodeServerMode(value: unknown): value is OpenCodeServerMode {
  return isOneOf(OPENCODE_SERVER_MODES, value);
}

export function openCodeServerUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > OPENCODE_SERVER_LIMITS.url) return null;
  let parsed: URL;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//iu.test(trimmed) ? trimmed : `http://${trimmed}`);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash || !parsed.hostname) return null;
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/u, "")}`;
}

export function openCodeServerVersionSupported(version: string): boolean {
  const major = Number.parseInt(version.replace(/^v/iu, ""), 10);
  const minimum = Number.parseInt(OPENCODE_SERVER_MIN_VERSION, 10);
  return Number.isFinite(major) && major >= minimum;
}

export function decodeOpenCodeServerSettings(value: unknown): OpenCodeServerSettings {
  if (
    !isDynamicRecord(value) ||
    !isOpenCodeServerMode(value.mode) ||
    !isString(value.url) ||
    !isString(value.username) ||
    !isString(value.folder) ||
    typeof value.passwordSaved !== "boolean"
  )
    throw new Error("The OpenCode server settings are not valid.");
  return {
    mode: value.mode,
    url: value.url,
    username: value.username,
    folder: value.folder,
    passwordSaved: value.passwordSaved,
  };
}

export function decodeOpenCodeServerCheck(value: unknown): OpenCodeServerCheck {
  if (
    !isDynamicRecord(value) ||
    !isOneOf(OPENCODE_SERVER_CHECK_STATUSES, value.status) ||
    !(value.version === null || isString(value.version))
  )
    throw new Error("The OpenCode server check is not valid.");
  return { status: value.status, version: value.version };
}
