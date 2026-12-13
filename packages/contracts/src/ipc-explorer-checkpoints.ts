import { INPUT_LIMITS } from "./input-limits";
import { isBoundedString, isFiniteNumber, isIdentifier } from "./ipc-bounded-values";
import {
  EXPLORER_GIT_STATES,
  type ExplorerGitState,
  type ExplorerScope,
  isExplorerGitHash,
  isExplorerScope,
} from "./ipc-explorer";
import { isDynamicRecord, isOneOf } from "./runtime-values";

export const EXPLORER_CHECKPOINT_LIMIT = 200;

export const EXPLORER_CHECKPOINT_KINDS = ["turn-start", "turn-end", "safety"] as const;
export type ExplorerCheckpointKind = (typeof EXPLORER_CHECKPOINT_KINDS)[number];

const CHECKPOINT_ID = /^[0-9]{13}-[a-z-]{1,16}-[0-9a-z]{1,16}$/u;

export function isExplorerCheckpointId(value: unknown): value is string {
  return isBoundedString(value, 64) && CHECKPOINT_ID.test(value);
}

export interface ExplorerCheckpoint {
  id: string;
  hash: string;
  kind: ExplorerCheckpointKind;
  createdAt: number;
  turnId: string | null;
  threadId: string | null;
}

function isNullableIdentifier(value: unknown): value is string | null {
  return value === null || isIdentifier(value);
}

export function isExplorerCheckpoint(value: unknown): value is ExplorerCheckpoint {
  return (
    isDynamicRecord(value) &&
    isExplorerCheckpointId(value.id) &&
    isExplorerGitHash(value.hash) &&
    isOneOf(EXPLORER_CHECKPOINT_KINDS, value.kind) &&
    isFiniteNumber(value.createdAt) &&
    isNullableIdentifier(value.turnId) &&
    isNullableIdentifier(value.threadId)
  );
}

export interface ExplorerCheckpointList {
  state: ExplorerGitState;
  root: string | null;
  checkpoints: ExplorerCheckpoint[];
}

export function isExplorerCheckpointList(value: unknown): value is ExplorerCheckpointList {
  return (
    isDynamicRecord(value) &&
    isOneOf(EXPLORER_GIT_STATES, value.state) &&
    (value.root === null || isBoundedString(value.root, INPUT_LIMITS.path)) &&
    Array.isArray(value.checkpoints) &&
    value.checkpoints.length <= EXPLORER_CHECKPOINT_LIMIT &&
    value.checkpoints.every(isExplorerCheckpoint)
  );
}

export interface ExplorerCheckpointRestoreInput {
  scope: ExplorerScope;
  id: string;
}

export function parseExplorerCheckpointRestoreInput(value: unknown): ExplorerCheckpointRestoreInput {
  if (!isDynamicRecord(value) || !isExplorerScope(value.scope) || !isExplorerCheckpointId(value.id))
    throw new Error("Invalid explorer checkpoint input.");
  return { scope: { agentId: value.scope.agentId }, id: value.id };
}

export interface ExplorerCheckpointRestoreResult {
  restored: ExplorerCheckpoint;
  safety: ExplorerCheckpoint | null;
  changedFiles: number;
}

export function isExplorerCheckpointRestoreResult(value: unknown): value is ExplorerCheckpointRestoreResult {
  return (
    isDynamicRecord(value) &&
    isExplorerCheckpoint(value.restored) &&
    (value.safety === null || isExplorerCheckpoint(value.safety)) &&
    isFiniteNumber(value.changedFiles)
  );
}

export function checkpointBeforeMessage(
  checkpoints: readonly ExplorerCheckpoint[],
  message: { turnId?: string | undefined; createdAt?: string | undefined },
): ExplorerCheckpoint | null {
  const usable = checkpoints.filter((checkpoint) => checkpoint.kind !== "safety");
  const exact = message.turnId
    ? usable.find((checkpoint) => checkpoint.kind === "turn-start" && checkpoint.turnId === message.turnId)
    : undefined;
  if (exact) return exact;
  const sentAt = message.createdAt ? Date.parse(message.createdAt) : Number.NaN;
  if (!Number.isFinite(sentAt)) return null;
  return (
    usable
      .filter((checkpoint) => checkpoint.createdAt <= sentAt)
      .toSorted((first, second) => first.createdAt - second.createdAt)
      .at(-1) ?? null
  );
}
