import { adminRoute, boolean, empty, fields, type OptionalRouteCodec } from "./admin-wire";

export const BROWSER_SWITCH_CAPABILITY = "browser-switch-v1";

export const BROWSER_SWITCH_ROUTES = {
  settings: "/v1/host/browser-switch",
  update: "/v1/admin/host/browser-switch/update",
} as const;

const snapshot = fields({ enabled: boolean });

export const BROWSER_SWITCH_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [BROWSER_SWITCH_ROUTES.settings, adminRoute(empty, snapshot)],
  [BROWSER_SWITCH_ROUTES.update, adminRoute(snapshot, snapshot)],
]);
