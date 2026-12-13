import { isDynamicRecord } from "./runtime-values";

export interface HostBrowserTabLimit {
  limit: number;
}

export const BROWSER_AGENT_TAB_LIMIT_MIN = 1;
export const BROWSER_AGENT_TAB_LIMIT_MAX = 20;
export const DEFAULT_HOST_BROWSER_TAB_LIMIT: Readonly<HostBrowserTabLimit> = { limit: 3 };

export function isBrowserAgentTabLimit(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= BROWSER_AGENT_TAB_LIMIT_MIN &&
    value <= BROWSER_AGENT_TAB_LIMIT_MAX
  );
}

export function decodeHostBrowserTabLimit(value: unknown): HostBrowserTabLimit {
  if (!isDynamicRecord(value) || !isBrowserAgentTabLimit(value.limit)) throw new Error("Invalid browser tab limit.");
  return { limit: value.limit };
}
