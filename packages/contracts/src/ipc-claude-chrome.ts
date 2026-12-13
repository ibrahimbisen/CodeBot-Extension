import { isBoolean, isDynamicRecord } from "./runtime-values";

export interface ClaudeChromeSetting {
  enabled: boolean;
}

export const DEFAULT_CLAUDE_CHROME: ClaudeChromeSetting = { enabled: true };

export function decodeClaudeChromeSetting(value: unknown): ClaudeChromeSetting {
  if (!isDynamicRecord(value) || !isBoolean(value.enabled)) throw new Error("Invalid Claude in Chrome setting.");
  return { enabled: value.enabled };
}
