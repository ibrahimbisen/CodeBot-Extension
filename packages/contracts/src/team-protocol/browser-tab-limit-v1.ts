import { isBrowserAgentTabLimit } from "../ipc-browser-tab-limit";
import { type AdminDecoder, adminRoute, empty, fields, type OptionalRouteCodec } from "./admin-wire";

export const BROWSER_TAB_LIMIT_CAPABILITY = "browser-tab-limit-v1";

export const BROWSER_TAB_LIMIT_ROUTES = {
  settings: "/v1/host/browser-tab-limit",
  update: "/v1/admin/host/browser-tab-limit/update",
} as const;

const limit: AdminDecoder = (value) => {
  if (!isBrowserAgentTabLimit(value)) throw new Error("Invalid browser tab limit.");
  return value;
};

const snapshot = fields({ limit });

export const BROWSER_TAB_LIMIT_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [BROWSER_TAB_LIMIT_ROUTES.settings, adminRoute(empty, snapshot)],
  [BROWSER_TAB_LIMIT_ROUTES.update, adminRoute(snapshot, snapshot)],
]);
