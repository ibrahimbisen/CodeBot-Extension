import { isBoundedString, isIdentifier } from "./ipc-bounded-values";
import { isDynamicRecord, isOneOf } from "./runtime-values";

export const AGENT_GOAL_LIMITS = {
  text: 4_000,
  detail: 300,
  maxTurns: 200,
} as const;

export const AGENT_GOAL_DEFAULT_MAX_TURNS = 20;

export const AGENT_GOAL_STATUSES = ["active", "met", "stopped"] as const;
export type AgentGoalStatus = (typeof AGENT_GOAL_STATUSES)[number];

export const AGENT_GOAL_STOP_REASONS = [
  "blocked",
  "question",
  "approval",
  "failed",
  "interrupted",
  "usage-limit",
  "user-message",
  "user-stop",
  "max-turns",
  "send-failed",
] as const;
export type AgentGoalStopReason = (typeof AGENT_GOAL_STOP_REASONS)[number];

export interface AgentGoal {
  agentId: string;
  text: string;
  status: AgentGoalStatus;
  maxTurns: number;
  turnsUsed: number;
  stopReason: AgentGoalStopReason | null;
  detail: string | null;
}

export interface AgentGoalInput {
  agentId: string;
}

export interface SetAgentGoalInput {
  agentId: string;
  text: string;
  maxTurns?: number;
}

export interface UpdateAgentGoalInput {
  agentId: string;
  maxTurns: number;
}

function isMaxTurns(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= AGENT_GOAL_LIMITS.maxTurns;
}

function invalidGoalRequest(): Error {
  return new Error("Invalid goal request.");
}

export function parseAgentGoalInput(value: unknown): AgentGoalInput {
  if (!isDynamicRecord(value) || !isIdentifier(value.agentId)) throw invalidGoalRequest();
  return { agentId: value.agentId };
}

export function parseSetAgentGoal(value: unknown): SetAgentGoalInput {
  if (
    !isDynamicRecord(value) ||
    !isIdentifier(value.agentId) ||
    !isBoundedString(value.text, AGENT_GOAL_LIMITS.text) ||
    value.text.trim().length === 0 ||
    !(value.maxTurns === undefined || isMaxTurns(value.maxTurns))
  ) {
    throw invalidGoalRequest();
  }
  return {
    agentId: value.agentId,
    text: value.text,
    ...(value.maxTurns === undefined ? {} : { maxTurns: value.maxTurns }),
  };
}

export function parseUpdateAgentGoal(value: unknown): UpdateAgentGoalInput {
  if (!isDynamicRecord(value) || !isIdentifier(value.agentId) || !isMaxTurns(value.maxTurns)) {
    throw invalidGoalRequest();
  }
  return { agentId: value.agentId, maxTurns: value.maxTurns };
}

export function isAgentGoal(value: unknown): value is AgentGoal {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.agentId) &&
    isBoundedString(value.text, AGENT_GOAL_LIMITS.text) &&
    isOneOf(AGENT_GOAL_STATUSES, value.status) &&
    isMaxTurns(value.maxTurns) &&
    typeof value.turnsUsed === "number" &&
    Number.isSafeInteger(value.turnsUsed) &&
    value.turnsUsed >= 0 &&
    (value.stopReason === null || isOneOf(AGENT_GOAL_STOP_REASONS, value.stopReason)) &&
    (value.detail === null || isBoundedString(value.detail, AGENT_GOAL_LIMITS.detail * 4))
  );
}

export function isAgentGoalOrNull(value: unknown): value is AgentGoal | null {
  return value === null || isAgentGoal(value);
}
