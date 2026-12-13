import { adminRoute, boolean, empty, fields, type OptionalRouteCodec } from "./admin-wire";

export const CLAUDE_CHROME_CAPABILITY = "claude-chrome-v1";

export const CLAUDE_CHROME_ROUTES = {
  settings: "/v1/admin/host/claude-chrome",
  update: "/v1/admin/host/claude-chrome/update",
} as const;

const snapshot = fields({ enabled: boolean });

export const CLAUDE_CHROME_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [CLAUDE_CHROME_ROUTES.settings, adminRoute(empty, snapshot)],
  [CLAUDE_CHROME_ROUTES.update, adminRoute(snapshot, snapshot)],
]);
