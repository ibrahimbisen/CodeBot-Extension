import {
  isProviderAccountId,
  MAX_PROVIDER_ACCOUNTS,
  PROVIDER_ACCOUNT_LABEL_MAX_LENGTH,
  PROVIDER_ACCOUNT_STATES,
  type ProviderAccountState,
} from "./ipc-agent-status";
import { integerInRange, isBoundedString, isIdentifier } from "./ipc-bounded-values";
import { DEFAULT_LEFTOVER_SETTINGS, LEFTOVER_LIMITS, type LeftoverSettings } from "./ipc-leftover-limits";
import { isDynamicRecord } from "./runtime-values";

export const HOST_BORROW_MODES = ["always", "idle", "never"] as const;
export type HostBorrowMode = (typeof HOST_BORROW_MODES)[number];
export const HOST_BORROW_REASONS = ["allowed", "owner-active", "outside-hours", "never", "paused"] as const;
export type HostBorrowReason = (typeof HOST_BORROW_REASONS)[number];

export const HOST_BORROW_IDLE_MINUTES_DEFAULT = 10;
export const HOST_BORROW_IDLE_MINUTES_MIN = 1;
export const HOST_BORROW_IDLE_MINUTES_MAX = 240;
export const HOST_BORROW_DAY_MINUTES = 24 * 60;
export const HOST_BORROW_MEMBER_LIMIT = 256;
export const HOST_BORROW_PROVIDER_LIMIT = 16;
export const HOST_BORROW_AGENT_LIMIT = 1_000;
export const HOST_BORROW_NAME_LIMIT = 200;
export const HOST_BORROW_PROVIDER_ID_LIMIT = 64;
export type PersonPoolRule = Pick<LeftoverSettings, "minLeftPercent" | "resetWithinHours">;
export const PERSON_POOL_RULE_DEFAULT: PersonPoolRule = {
  minLeftPercent: DEFAULT_LEFTOVER_SETTINGS.minLeftPercent,
  resetWithinHours: DEFAULT_LEFTOVER_SETTINGS.resetWithinHours,
};
export const PERSON_POOL_RULE_LIMITS = {
  minLeftPercent: LEFTOVER_LIMITS.minLeftPercent,
  resetWithinHours: LEFTOVER_LIMITS.resetWithinHours,
} as const;

export interface HostBorrowHours {
  start: number;
  end: number;
}

export interface HostBorrowSettings {
  mode: HostBorrowMode;
  idleMinutes: number;
  hours: HostBorrowHours | null;
  fallback: string[];
}

export const DEFAULT_HOST_BORROW_SETTINGS: HostBorrowSettings = {
  mode: "idle",
  idleMinutes: HOST_BORROW_IDLE_MINUTES_DEFAULT,
  hours: null,
  fallback: [],
};

export interface HostBorrowAccount {
  provider: string;
  accountId: string;
  label: string | null;
  state: ProviderAccountState;
}

export interface PersonPool {
  provider: string;
  enabled: boolean;
  rule: PersonPoolRule | null;
}

export interface HostBorrowStatus {
  borrowable: boolean;
  reason: HostBorrowReason;
  mode: HostBorrowMode;
  idleMinutes: number;
  hours: HostBorrowHours | null;
  fallback: boolean;
  accounts: HostBorrowAccount[];
  pools: PersonPool[];
}

export interface HostBorrowMember {
  memberId: string;
  name: string;
  fallback: boolean;
  accounts: HostBorrowAccount[];
  runningAgentIds: string[];
}

export interface HostBorrowOverview {
  settings: HostBorrowSettings;
  ruleChosen: boolean;
  borrowable: boolean;
  reason: HostBorrowReason;
  idleSeconds: number | null;
  pausedUntil: number | null;
  members: HostBorrowMember[];
}

export interface PersonPoolInput {
  provider: string;
  enabled: boolean;
  rule: PersonPoolRule | null;
}

export interface HostBorrowAccountInput {
  provider: string;
  accountId: string;
}

export interface HostBorrowStopResult {
  stopped: number;
}

function invalid(): never {
  throw new Error("Invalid sharing setting.");
}

const isMode = (value: unknown): value is HostBorrowMode => HOST_BORROW_MODES.some((mode) => mode === value);
const isReason = (value: unknown): value is HostBorrowReason => HOST_BORROW_REASONS.some((reason) => reason === value);
const isState = (value: unknown): value is ProviderAccountState =>
  PROVIDER_ACCOUNT_STATES.some((state) => state === value);
const isProvider = (value: unknown): value is string =>
  isBoundedString(value, HOST_BORROW_PROVIDER_ID_LIMIT) && value.length > 0;

function decodeList<T>(value: unknown, maximum: number, decode: (item: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > maximum) invalid();
  return value.map(decode);
}

export function decodeHostBorrowHours(value: unknown): HostBorrowHours | null {
  if (value === null) return null;
  if (
    !isDynamicRecord(value) ||
    !integerInRange(value.start, 0, HOST_BORROW_DAY_MINUTES - 1) ||
    !integerInRange(value.end, 0, HOST_BORROW_DAY_MINUTES - 1) ||
    value.start === value.end
  )
    invalid();
  return { start: value.start, end: value.end };
}

export function decodePersonPoolRule(value: unknown): PersonPoolRule | null {
  if (value === null) return null;
  if (
    !isDynamicRecord(value) ||
    !integerInRange(
      value.minLeftPercent,
      PERSON_POOL_RULE_LIMITS.minLeftPercent.minimum,
      PERSON_POOL_RULE_LIMITS.minLeftPercent.maximum,
    ) ||
    !integerInRange(
      value.resetWithinHours,
      PERSON_POOL_RULE_LIMITS.resetWithinHours.minimum,
      PERSON_POOL_RULE_LIMITS.resetWithinHours.maximum,
    )
  )
    invalid();
  return { minLeftPercent: value.minLeftPercent, resetWithinHours: value.resetWithinHours };
}

export function decodeHostBorrowSettings(value: unknown): HostBorrowSettings {
  if (
    !isDynamicRecord(value) ||
    !isMode(value.mode) ||
    !integerInRange(value.idleMinutes, HOST_BORROW_IDLE_MINUTES_MIN, HOST_BORROW_IDLE_MINUTES_MAX)
  )
    invalid();
  const fallback = decodeList(value.fallback, HOST_BORROW_MEMBER_LIMIT, (item) =>
    isIdentifier(item) ? item : invalid(),
  );
  return {
    mode: value.mode,
    idleMinutes: value.idleMinutes,
    hours: decodeHostBorrowHours(value.hours ?? null),
    fallback: [...new Set(fallback)],
  };
}

function decodeAccount(value: unknown): HostBorrowAccount {
  if (
    !isDynamicRecord(value) ||
    !isProvider(value.provider) ||
    !isProviderAccountId(value.accountId) ||
    !(value.label === null || isBoundedString(value.label, PROVIDER_ACCOUNT_LABEL_MAX_LENGTH)) ||
    !isState(value.state)
  )
    invalid();
  return { provider: value.provider, accountId: value.accountId, label: value.label, state: value.state };
}

function decodePool(value: unknown): PersonPool {
  if (!isDynamicRecord(value) || !isProvider(value.provider) || typeof value.enabled !== "boolean") invalid();
  return { provider: value.provider, enabled: value.enabled, rule: decodePersonPoolRule(value.rule ?? null) };
}

const accountList = (value: unknown) =>
  decodeList(value, HOST_BORROW_PROVIDER_LIMIT * MAX_PROVIDER_ACCOUNTS, decodeAccount);

export function decodeHostBorrowStatus(value: unknown): HostBorrowStatus {
  if (
    !isDynamicRecord(value) ||
    typeof value.borrowable !== "boolean" ||
    !isReason(value.reason) ||
    !isMode(value.mode) ||
    !integerInRange(value.idleMinutes, HOST_BORROW_IDLE_MINUTES_MIN, HOST_BORROW_IDLE_MINUTES_MAX) ||
    typeof value.fallback !== "boolean"
  )
    invalid();
  return {
    borrowable: value.borrowable,
    reason: value.reason,
    mode: value.mode,
    idleMinutes: value.idleMinutes,
    hours: decodeHostBorrowHours(value.hours ?? null),
    fallback: value.fallback,
    accounts: accountList(value.accounts),
    pools: decodeList(value.pools, HOST_BORROW_PROVIDER_LIMIT, decodePool),
  };
}

function decodeMember(value: unknown): HostBorrowMember {
  if (
    !isDynamicRecord(value) ||
    !isIdentifier(value.memberId) ||
    !isBoundedString(value.name, HOST_BORROW_NAME_LIMIT) ||
    typeof value.fallback !== "boolean"
  )
    invalid();
  return {
    memberId: value.memberId,
    name: value.name,
    fallback: value.fallback,
    accounts: accountList(value.accounts),
    runningAgentIds: decodeList(value.runningAgentIds, HOST_BORROW_AGENT_LIMIT, (item) =>
      isIdentifier(item) ? item : invalid(),
    ),
  };
}

export function decodeHostBorrowOverview(value: unknown): HostBorrowOverview {
  if (
    !isDynamicRecord(value) ||
    typeof value.borrowable !== "boolean" ||
    typeof value.ruleChosen !== "boolean" ||
    !isReason(value.reason)
  )
    invalid();
  const idleSeconds = value.idleSeconds;
  if (idleSeconds !== null && !integerInRange(idleSeconds, 0, Number.MAX_SAFE_INTEGER)) invalid();
  const pausedUntil = value.pausedUntil;
  if (pausedUntil !== null && !integerInRange(pausedUntil, 0, Number.MAX_SAFE_INTEGER)) invalid();
  return {
    settings: decodeHostBorrowSettings(value.settings),
    ruleChosen: value.ruleChosen,
    borrowable: value.borrowable,
    reason: value.reason,
    idleSeconds,
    pausedUntil,
    members: decodeList(value.members, HOST_BORROW_MEMBER_LIMIT, decodeMember),
  };
}

export function parsePersonPoolInput(value: unknown): PersonPoolInput {
  if (!isDynamicRecord(value) || !isProvider(value.provider) || typeof value.enabled !== "boolean") invalid();
  return { provider: value.provider, enabled: value.enabled, rule: decodePersonPoolRule(value.rule ?? null) };
}

export function parseHostBorrowAccountInput(value: unknown): HostBorrowAccountInput {
  if (!isDynamicRecord(value) || !isProvider(value.provider) || !isProviderAccountId(value.accountId)) invalid();
  return { provider: value.provider, accountId: value.accountId };
}

export function decodeHostBorrowStopResult(value: unknown): HostBorrowStopResult {
  if (!isDynamicRecord(value) || !integerInRange(value.stopped, 0, Number.MAX_SAFE_INTEGER)) invalid();
  return { stopped: value.stopped };
}

export function minutesInHours(hours: HostBorrowHours, minute: number): boolean {
  return hours.start < hours.end
    ? minute >= hours.start && minute < hours.end
    : minute >= hours.start || minute < hours.end;
}
