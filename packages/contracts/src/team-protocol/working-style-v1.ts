import { WORKING_STYLE_LIMIT } from "../ipc-working-style";
import { adminRoute, empty, fields, nullable, type OptionalRouteCodec, string } from "./admin-wire";

export const WORKING_STYLE_CAPABILITY = "working-style-v1";

export const WORKING_STYLE_ROUTES = {
  settings: "/v1/host/working-style",
  update: "/v1/admin/host/working-style/update",
} as const;

const snapshot = fields({ style: nullable(string(WORKING_STYLE_LIMIT)) });

export const WORKING_STYLE_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [WORKING_STYLE_ROUTES.settings, adminRoute(empty, snapshot)],
  [WORKING_STYLE_ROUTES.update, adminRoute(snapshot, snapshot)],
]);
