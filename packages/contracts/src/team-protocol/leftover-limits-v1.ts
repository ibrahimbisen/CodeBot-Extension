import { INPUT_LIMITS } from "../input-limits";
import { type AgentEvent, isAgentEvent } from "../ipc-agent-events";
import { LEFTOVER_JOB_MODES, LEFTOVER_JOB_STATES, LEFTOVER_LIMITS } from "../ipc-leftover-limits";
import { isDynamicRecord } from "../runtime-values";
import {
  type AdminDecoder,
  adminRoute,
  boolean,
  count,
  empty,
  fields,
  identifier,
  list,
  nullable,
  type OptionalRouteCodec,
  oneOf,
  string,
} from "./admin-wire";
import { PROVIDER_ACCOUNT_ID } from "./provider-accounts-v1";

export const LEFTOVER_LIMITS_CAPABILITY = "leftover-limits-v1";

export type LeftoverReminderEvent = Extract<AgentEvent, { type: "leftover-reminder" }>;

export function leftoverReminderEvent(value: unknown): LeftoverReminderEvent | null {
  if (!isDynamicRecord(value) || value.type !== "leftover-reminder" || !isAgentEvent(value)) return null;
  if (value.type !== "leftover-reminder") return null;
  const { kind, provider, leftPercent, resetsAt, job } = value;
  return { type: "leftover-reminder", kind, provider, leftPercent, resetsAt, ...(job === undefined ? {} : { job }) };
}

export const LEFTOVER_LIMITS_ROUTES = {
  overview: "/v1/leftover-limits",
  settings: "/v1/leftover-limits/settings",
  addJob: "/v1/leftover-limits/jobs/add",
  removeJob: "/v1/leftover-limits/jobs/remove",
  startJob: "/v1/leftover-limits/jobs/start",
} as const;

const number: AdminDecoder = (value) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error("Invalid leftover number.");
  return value;
};

const window = fields({ leftPercent: number, resetsAt: nullable(number), windowMinutes: nullable(count) });

const account = fields({
  provider: string(64),
  accountId: PROVIDER_ACCOUNT_ID,
  label: nullable(string(INPUT_LIMITS.identifier)),
  fiveHour: nullable(window),
  weekly: nullable(window),
  matchesRule: boolean,
});

const person = fields({
  personId: identifier,
  name: string(LEFTOVER_LIMITS.name),
  self: boolean,
  hidden: boolean,
  accounts: list(account, LEFTOVER_LIMITS.accounts),
});

const settings = fields({
  hidden: boolean,
  minLeftPercent: count,
  resetWithinHours: count,
  jobMode: oneOf(...LEFTOVER_JOB_MODES),
  floorPercent: count,
});

const job = fields({
  id: identifier,
  prompt: string(LEFTOVER_LIMITS.prompt),
  agentId: identifier,
  state: oneOf(...LEFTOVER_JOB_STATES),
  createdAt: string(64),
});

const started = fields({
  id: identifier,
  prompt: string(LEFTOVER_LIMITS.prompt),
  agentId: identifier,
  provider: string(64),
  accountId: PROVIDER_ACCOUNT_ID,
  taskId: nullable(identifier),
  startedAt: string(64),
});

const overview = fields({
  people: list(person, LEFTOVER_LIMITS.people),
  settings,
  jobs: list(job, LEFTOVER_LIMITS.jobs),
  started: list(started, LEFTOVER_LIMITS.recent),
});

const jobInput = fields({ jobId: identifier });

export const LEFTOVER_LIMITS_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [LEFTOVER_LIMITS_ROUTES.overview, adminRoute(empty, overview)],
  [LEFTOVER_LIMITS_ROUTES.settings, adminRoute(settings, overview)],
  [
    LEFTOVER_LIMITS_ROUTES.addJob,
    adminRoute(fields({ prompt: string(LEFTOVER_LIMITS.prompt), agentId: identifier }), overview),
  ],
  [LEFTOVER_LIMITS_ROUTES.removeJob, adminRoute(jobInput, overview)],
  [LEFTOVER_LIMITS_ROUTES.startJob, adminRoute(jobInput, overview)],
]);
