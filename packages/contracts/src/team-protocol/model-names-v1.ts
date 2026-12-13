import { adminRoute, boolean, fields, identifier, list, nullable, type OptionalRouteCodec, string } from "./admin-wire";

export const MODEL_NAMES_CAPABILITY = "model-names-v1";

export const MODEL_NAMES_ROUTES = {
  settings: "/v1/admin/host/model-names",
  update: "/v1/admin/host/model-names/update",
} as const;

const snapshot = fields({
  provider: identifier,
  models: list(fields({ id: string(160), name: string(160) }, { customName: string(160) }), 10_000),
  shown: list(string(160), 10_000),
  changed: boolean,
});

export const MODEL_NAMES_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [MODEL_NAMES_ROUTES.settings, adminRoute(fields({ provider: identifier }), snapshot)],
  [
    MODEL_NAMES_ROUTES.update,
    adminRoute(fields({ provider: identifier, id: string(160), name: nullable(string(160)) }), snapshot),
  ],
]);
