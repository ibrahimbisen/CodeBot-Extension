import { isBoundedString, isIdentifier } from "./ipc-bounded-values";
import { isBoolean, isDynamicRecord } from "./runtime-values";

export const GIT_TEXT_LIMITS = {
  diff: 32_000,
  branch: 200,
  message: 5_000,
  title: 200,
  body: 10_000,
} as const;

export interface DraftGitTextInput {
  agentId: string;
  diff: string;
  currentBranch: string | null;
  branch: boolean;
  pullRequest: boolean;
}

export interface GitTextDraft {
  message: string;
  branch: string | null;
  title: string | null;
  body: string | null;
}

export function parseDraftGitText(value: unknown): DraftGitTextInput {
  if (
    !isDynamicRecord(value) ||
    !isIdentifier(value.agentId) ||
    !isBoundedString(value.diff, GIT_TEXT_LIMITS.diff) ||
    !(value.currentBranch === null || isBoundedString(value.currentBranch, GIT_TEXT_LIMITS.branch)) ||
    !isBoolean(value.branch) ||
    !isBoolean(value.pullRequest)
  ) {
    throw new Error("Provide a valid git text request.");
  }
  return {
    agentId: value.agentId,
    diff: value.diff,
    currentBranch: value.currentBranch,
    branch: value.branch,
    pullRequest: value.pullRequest,
  };
}

function isTextOrNull(value: unknown, limit: number): value is string | null {
  return value === null || isBoundedString(value, limit);
}

export function isGitTextDraft(value: unknown): value is GitTextDraft {
  return (
    isDynamicRecord(value) &&
    isBoundedString(value.message, GIT_TEXT_LIMITS.message) &&
    isTextOrNull(value.branch, GIT_TEXT_LIMITS.branch) &&
    isTextOrNull(value.title, GIT_TEXT_LIMITS.title) &&
    isTextOrNull(value.body, GIT_TEXT_LIMITS.body)
  );
}
