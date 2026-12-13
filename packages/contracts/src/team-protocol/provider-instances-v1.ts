import { decodeProviderInstanceSetup, type ProviderInstanceSetup } from "../ipc-provider-instances";
import {
  type AdminDecoder,
  adminRoute,
  boolean,
  fields,
  list,
  nullable,
  type OptionalRouteCodec,
  oneOf,
  string,
} from "./admin-wire";

export const PROVIDER_INSTANCES_CAPABILITY = "provider-instances-v1";

export const PROVIDER_INSTANCES_ROUTES = {
  settings: "/v1/admin/host/provider-instance",
  update: "/v1/admin/host/provider-instance/update",
} as const;

const WIRE_LIMITS = {
  variables: 32,
  name: 128,
  value: 8_192,
  accountId: 32,
  label: 60,
  cliPath: 4_096,
  launchArguments: 32,
  launchArgument: 1_024,
} as const;

const provider: AdminDecoder = oneOf("claude", "codex", "grok", "antigravity");
const accountId = string(WIRE_LIMITS.accountId);
const inputVariable = fields({
  name: string(WIRE_LIMITS.name),
  value: nullable(string(WIRE_LIMITS.value)),
  sensitive: boolean,
});
const readVariable = fields({
  name: string(WIRE_LIMITS.name),
  value: string(WIRE_LIMITS.value),
  sensitive: boolean,
  stored: boolean,
});
const launchArguments = list(string(WIRE_LIMITS.launchArgument), WIRE_LIMITS.launchArguments);
const cliPath = nullable(string(WIRE_LIMITS.cliPath));
const snapshot = fields({
  provider,
  accountId,
  variables: list(readVariable, WIRE_LIMITS.variables),
  cliPath,
  launchArguments,
});

export const PROVIDER_INSTANCES_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [PROVIDER_INSTANCES_ROUTES.settings, adminRoute(fields({ provider, accountId }), snapshot)],
  [
    PROVIDER_INSTANCES_ROUTES.update,
    adminRoute(
      fields(
        {
          provider,
          accountId: nullable(accountId),
          variables: list(inputVariable, WIRE_LIMITS.variables),
          cliPath,
          launchArguments,
        },
        { label: nullable(string(WIRE_LIMITS.label)) },
      ),
      snapshot,
    ),
  ],
]);

export function decodeProviderInstanceResponse(value: unknown): ProviderInstanceSetup {
  return decodeProviderInstanceSetup(value);
}
