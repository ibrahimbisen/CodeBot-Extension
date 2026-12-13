import { isBoundedString, isIdentifier, isNullableBoundedString } from "./ipc-bounded-values";
import { isDynamicRecord, isNumber, isOneOf } from "./runtime-values";

export const AGENT_BACKGROUND_PROCESS_STATUSES = ["running", "completed", "failed", "stopped"] as const;
export type AgentBackgroundProcessStatus = (typeof AGENT_BACKGROUND_PROCESS_STATUSES)[number];

export interface AgentBackgroundProcess {
  agentId: string;
  id: string;
  kind: string;
  title: string;
  command: string | null;
  status: AgentBackgroundProcessStatus;
  startedAt: string;
  endedAt: string | null;
  exitCode: number | null;
  summary: string | null;
  output: string | null;
}

export const AGENT_BACKGROUND_PROCESS_AGENT_LIMIT = 10;
export const AGENT_BACKGROUND_PROCESS_LIMIT = 100;
export const AGENT_BACKGROUND_PROCESS_TITLE_LIMIT = 300;
export const AGENT_BACKGROUND_PROCESS_COMMAND_LIMIT = 1_000;
export const AGENT_BACKGROUND_PROCESS_SUMMARY_LIMIT = 500;
export const AGENT_BACKGROUND_PROCESS_OUTPUT_LIMIT = 1_000;
const KIND_LIMIT = 80;
const TIME_LIMIT = 160;

export function isAgentBackgroundProcesses(value: unknown): value is AgentBackgroundProcess[] {
  return (
    Array.isArray(value) && value.length <= AGENT_BACKGROUND_PROCESS_LIMIT && value.every(isAgentBackgroundProcess)
  );
}

function isAgentBackgroundProcess(value: unknown): value is AgentBackgroundProcess {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.agentId) &&
    isIdentifier(value.id) &&
    isBoundedString(value.kind, KIND_LIMIT) &&
    isBoundedString(value.title, AGENT_BACKGROUND_PROCESS_TITLE_LIMIT) &&
    isNullableBoundedString(value.command, AGENT_BACKGROUND_PROCESS_COMMAND_LIMIT) &&
    isOneOf(AGENT_BACKGROUND_PROCESS_STATUSES, value.status) &&
    isBoundedString(value.startedAt, TIME_LIMIT) &&
    isNullableBoundedString(value.endedAt, TIME_LIMIT) &&
    (value.exitCode === null || (isNumber(value.exitCode) && Number.isSafeInteger(value.exitCode))) &&
    isNullableBoundedString(value.summary, AGENT_BACKGROUND_PROCESS_SUMMARY_LIMIT) &&
    isNullableBoundedString(value.output, AGENT_BACKGROUND_PROCESS_OUTPUT_LIMIT)
  );
}

export function clampAgentBackgroundProcess<Process extends Omit<AgentBackgroundProcess, "agentId">>(
  process: Process,
): Process {
  return {
    ...process,
    kind: process.kind.slice(0, KIND_LIMIT),
    title: oneLine(process.title).slice(0, AGENT_BACKGROUND_PROCESS_TITLE_LIMIT),
    command: process.command === null ? null : process.command.trim().slice(0, AGENT_BACKGROUND_PROCESS_COMMAND_LIMIT),
    startedAt: process.startedAt.slice(0, TIME_LIMIT),
    endedAt: process.endedAt === null ? null : process.endedAt.slice(0, TIME_LIMIT),
    summary:
      process.summary === null ? null : oneLine(process.summary).slice(0, AGENT_BACKGROUND_PROCESS_SUMMARY_LIMIT),
    output: process.output === null ? null : process.output.slice(-AGENT_BACKGROUND_PROCESS_OUTPUT_LIMIT),
  };
}

function oneLine(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}
