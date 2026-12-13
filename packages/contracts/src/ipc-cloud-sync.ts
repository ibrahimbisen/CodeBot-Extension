import { isDynamicRecord, isString } from "./runtime-values";

export type CloudSyncState = "signed-out" | "pending" | "signed-in" | "expired";

function isCloudSyncState(value: unknown): value is CloudSyncState {
  return value === "signed-out" || value === "pending" || value === "signed-in" || value === "expired";
}

export interface CloudSyncStatus {
  state: CloudSyncState;
  serverUrl: string | null;
  account: string | null;
  error: string | null;
}

export interface CloudSyncConnectInput {
  serverUrl: string;
}

export const SIGNED_OUT_CLOUD_SYNC: CloudSyncStatus = {
  state: "signed-out",
  serverUrl: null,
  account: null,
  error: null,
};

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

export function parseCloudSyncStatus(value: unknown): CloudSyncStatus | null {
  if (
    !isDynamicRecord(value) ||
    !isCloudSyncState(value.state) ||
    !isNullableString(value.serverUrl) ||
    !isNullableString(value.account) ||
    !isNullableString(value.error)
  ) {
    return null;
  }
  return { state: value.state, serverUrl: value.serverUrl, account: value.account, error: value.error };
}
