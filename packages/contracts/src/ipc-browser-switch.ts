import { isBoolean, isDynamicRecord } from "./runtime-values";

export interface HostBrowserSwitch {
  enabled: boolean;
}

export const DEFAULT_HOST_BROWSER_SWITCH: Readonly<HostBrowserSwitch> = { enabled: true };

export function decodeHostBrowserSwitch(value: unknown): HostBrowserSwitch {
  if (!isDynamicRecord(value) || !isBoolean(value.enabled)) throw new Error("Invalid browser switch.");
  return { enabled: value.enabled };
}
