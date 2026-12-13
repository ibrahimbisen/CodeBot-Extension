import { INPUT_LIMITS } from "./input-limits";
import {
  type AgentProviderId,
  isAgentProvider,
  isProviderAccountId,
  PROVIDER_ACCOUNT_LABEL_MAX_LENGTH,
} from "./ipc-agent-status";
import { integerInRange, isBoundedString, isIdentifier, isNullableBoundedString } from "./ipc-bounded-values";
import { isBoolean, isDynamicRecord, isNumber, isOneOf } from "./runtime-values";

export const LEFTOVER_JOB_MODES = ["ask", "auto"] as const;
export type LeftoverJobMode = (typeof LEFTOVER_JOB_MODES)[number];

export const LEFTOVER_JOB_STATES = ["waiting", "asking"] as const;
export type LeftoverJobState = (typeof LEFTOVER_JOB_STATES)[number];

export const LEFTOVER_LIMITS = {
  people: 200,
  accounts: 64,
  jobs: 20,
  recent: 10,
  prompt: 4_000,
  name: 160,
  minLeftPercent: { minimum: 1, maximum: 100 },
  resetWithinHours: { minimum: 1, maximum: 24 * 7 },
  floorPercent: { minimum: 0, maximum: 90 },
} as const;

export const DEFAULT_LEFTOVER_SETTINGS: LeftoverSettings = {
  hidden: false,
  minLeftPercent: 50,
  resetWithinHours: 36,
  jobMode: "ask",
  floorPercent: 20,
};

export interface LeftoverSettings {
  hidden: boolean;
  minLeftPercent: number;
  resetWithinHours: number;
  jobMode: LeftoverJobMode;
  floorPercent: number;
}

export interface LeftoverWindow {
  leftPercent: number;
  resetsAt: number | null;
  windowMinutes: number | null;
}

export interface LeftoverAccount {
  provider: AgentProviderId;
  accountId: string;
  label: string | null;
  fiveHour: LeftoverWindow | null;
  weekly: LeftoverWindow | null;
  matchesRule: boolean;
}

export interface LeftoverPerson {
  personId: string;
  name: string;
  self: boolean;
  hidden: boolean;
  accounts: LeftoverAccount[];
}

export interface LeftoverJob {
  id: string;
  prompt: string;
  agentId: string;
  state: LeftoverJobState;
  createdAt: string;
}

export interface LeftoverStartedJob {
  id: string;
  prompt: string;
  agentId: string;
  provider: AgentProviderId;
  accountId: string;
  taskId: string | null;
  startedAt: string;
}

export interface LeftoverOverview {
  people: LeftoverPerson[];
  settings: LeftoverSettings;
  jobs: LeftoverJob[];
  started: LeftoverStartedJob[];
}

export interface AddLeftoverJobInput {
  prompt: string;
  agentId: string;
}

export interface LeftoverJobInput {
  jobId: string;
}

export function isLeftoverSettings(value: unknown): value is LeftoverSettings {
  const { minLeftPercent, resetWithinHours, floorPercent } = LEFTOVER_LIMITS;
  return (
    isDynamicRecord(value) &&
    isBoolean(value.hidden) &&
    integerInRange(value.minLeftPercent, minLeftPercent.minimum, minLeftPercent.maximum) &&
    integerInRange(value.resetWithinHours, resetWithinHours.minimum, resetWithinHours.maximum) &&
    isOneOf(LEFTOVER_JOB_MODES, value.jobMode) &&
    integerInRange(value.floorPercent, floorPercent.minimum, floorPercent.maximum)
  );
}

function isSeconds(value: unknown): value is number {
  return isNumber(value) && Number.isFinite(value) && value >= 0;
}

function isLeftoverWindow(value: unknown): value is LeftoverWindow {
  return (
    isDynamicRecord(value) &&
    isNumber(value.leftPercent) &&
    value.leftPercent >= 0 &&
    value.leftPercent <= 100 &&
    (value.resetsAt === null || isSeconds(value.resetsAt)) &&
    (value.windowMinutes === null || integerInRange(value.windowMinutes, 0, Number.MAX_SAFE_INTEGER))
  );
}

function isLeftoverAccount(value: unknown): value is LeftoverAccount {
  return (
    isDynamicRecord(value) &&
    isAgentProvider(value.provider) &&
    isProviderAccountId(value.accountId) &&
    isNullableBoundedString(value.label, PROVIDER_ACCOUNT_LABEL_MAX_LENGTH) &&
    (value.fiveHour === null || isLeftoverWindow(value.fiveHour)) &&
    (value.weekly === null || isLeftoverWindow(value.weekly)) &&
    isBoolean(value.matchesRule)
  );
}

function isLeftoverPerson(value: unknown): value is LeftoverPerson {
  return (
    isDynamicRecord(value) &&
    isBoundedString(value.personId, INPUT_LIMITS.identifier) &&
    isBoundedString(value.name, LEFTOVER_LIMITS.name) &&
    isBoolean(value.self) &&
    isBoolean(value.hidden) &&
    Array.isArray(value.accounts) &&
    value.accounts.length <= LEFTOVER_LIMITS.accounts &&
    value.accounts.every(isLeftoverAccount)
  );
}

export function isLeftoverJob(value: unknown): value is LeftoverJob {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.id) &&
    isBoundedString(value.prompt, LEFTOVER_LIMITS.prompt) &&
    isIdentifier(value.agentId) &&
    isOneOf(LEFTOVER_JOB_STATES, value.state) &&
    isBoundedString(value.createdAt, 64)
  );
}

export function isLeftoverStartedJob(value: unknown): value is LeftoverStartedJob {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.id) &&
    isBoundedString(value.prompt, LEFTOVER_LIMITS.prompt) &&
    isIdentifier(value.agentId) &&
    isAgentProvider(value.provider) &&
    isProviderAccountId(value.accountId) &&
    (value.taskId === null || isIdentifier(value.taskId)) &&
    isBoundedString(value.startedAt, 64)
  );
}

export function decodeLeftoverOverview(value: unknown): LeftoverOverview {
  if (
    !isDynamicRecord(value) ||
    !Array.isArray(value.people) ||
    value.people.length > LEFTOVER_LIMITS.people ||
    !value.people.every(isLeftoverPerson) ||
    !isLeftoverSettings(value.settings) ||
    !Array.isArray(value.jobs) ||
    value.jobs.length > LEFTOVER_LIMITS.jobs ||
    !value.jobs.every(isLeftoverJob) ||
    !Array.isArray(value.started) ||
    value.started.length > LEFTOVER_LIMITS.recent ||
    !value.started.every(isLeftoverStartedJob)
  )
    throw new Error("Invalid leftover limits.");
  return {
    people: value.people.map((person) => ({
      personId: person.personId,
      name: person.name,
      self: person.self,
      hidden: person.hidden,
      accounts: person.accounts.map((account) => ({
        provider: account.provider,
        accountId: account.accountId,
        label: account.label,
        fiveHour: windowOf(account.fiveHour),
        weekly: windowOf(account.weekly),
        matchesRule: account.matchesRule,
      })),
    })),
    settings: parseLeftoverSettings(value.settings),
    jobs: value.jobs.map(({ id, prompt, agentId, state, createdAt }) => ({ id, prompt, agentId, state, createdAt })),
    started: value.started.map(({ id, prompt, agentId, provider, accountId, taskId, startedAt }) => ({
      id,
      prompt,
      agentId,
      provider,
      accountId,
      taskId,
      startedAt,
    })),
  };
}

function windowOf(window: LeftoverWindow | null): LeftoverWindow | null {
  return window && { leftPercent: window.leftPercent, resetsAt: window.resetsAt, windowMinutes: window.windowMinutes };
}

export function parseLeftoverSettings(value: unknown): LeftoverSettings {
  if (!isLeftoverSettings(value)) throw new Error("Invalid leftover settings.");
  const { hidden, minLeftPercent, resetWithinHours, jobMode, floorPercent } = value;
  return { hidden, minLeftPercent, resetWithinHours, jobMode, floorPercent };
}

export function parseAddLeftoverJob(value: unknown): AddLeftoverJobInput {
  if (
    !isDynamicRecord(value) ||
    !isBoundedString(value.prompt, LEFTOVER_LIMITS.prompt) ||
    !value.prompt.trim() ||
    !isIdentifier(value.agentId)
  )
    throw new Error("Invalid leftover job.");
  return { prompt: value.prompt.trim(), agentId: value.agentId };
}

export function parseLeftoverJobInput(value: unknown): LeftoverJobInput {
  if (!isDynamicRecord(value) || !isIdentifier(value.jobId)) throw new Error("Invalid leftover job.");
  return { jobId: value.jobId };
}
