import { MAX_PROVIDER_ACCOUNTS, PROVIDER_ACCOUNT_LABEL_MAX_LENGTH, PROVIDER_ACCOUNT_STATES } from "../ipc-agent-status";
import {
  HOST_BORROW_AGENT_LIMIT,
  HOST_BORROW_DAY_MINUTES,
  HOST_BORROW_IDLE_MINUTES_MAX,
  HOST_BORROW_MEMBER_LIMIT,
  HOST_BORROW_MODES,
  HOST_BORROW_NAME_LIMIT,
  HOST_BORROW_PROVIDER_ID_LIMIT,
  HOST_BORROW_PROVIDER_LIMIT,
  HOST_BORROW_REASONS,
  PERSON_POOL_RULE_LIMITS,
} from "../ipc-host-borrow";
import {
  type AdminDecoder,
  adminRoute,
  boolean,
  count,
  empty,
  fields,
  identifier,
  list,
  nullable,
  type OptionalRouteCodec,
  oneOf,
  string,
} from "./admin-wire";
import { PROVIDER_ACCOUNT_RELAY_V2_PROVIDERS } from "./provider-account-relay-v2";
import { PROVIDER_ACCOUNT_ID } from "./provider-accounts-v1";

export const HOST_BORROW_CAPABILITY = "host-borrow-v1";

export const HOST_BORROW_ROUTES = {
  status: "/v1/host/borrow/status",
  pool: "/v1/host/borrow/pool/update",
  signIn: "/v1/host/borrow/accounts/sign-in",
  remove: "/v1/host/borrow/accounts/remove",
  overview: "/v1/admin/host/borrow",
  update: "/v1/admin/host/borrow/update",
  stopAll: "/v1/admin/host/borrow/stop-all",
} as const;

const between =
  (minimum: number, maximum: number): AdminDecoder =>
  (value) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum)
      throw new Error("Invalid sharing number.");
    return value;
  };

const provider = string(HOST_BORROW_PROVIDER_ID_LIMIT);
const mode = oneOf(...HOST_BORROW_MODES);
const reason = oneOf(...HOST_BORROW_REASONS);
const idleMinutes = between(1, HOST_BORROW_IDLE_MINUTES_MAX);
const minute = between(0, HOST_BORROW_DAY_MINUTES - 1);
const hours = nullable(fields({ start: minute, end: minute }));
const rule = nullable(
  fields({
    minLeftPercent: between(
      PERSON_POOL_RULE_LIMITS.minLeftPercent.minimum,
      PERSON_POOL_RULE_LIMITS.minLeftPercent.maximum,
    ),
    resetWithinHours: between(
      PERSON_POOL_RULE_LIMITS.resetWithinHours.minimum,
      PERSON_POOL_RULE_LIMITS.resetWithinHours.maximum,
    ),
  }),
);
const account = fields({
  provider,
  accountId: PROVIDER_ACCOUNT_ID,
  label: nullable(string(PROVIDER_ACCOUNT_LABEL_MAX_LENGTH)),
  state: oneOf(...PROVIDER_ACCOUNT_STATES),
});
const accounts = list(account, HOST_BORROW_PROVIDER_LIMIT * MAX_PROVIDER_ACCOUNTS);
const pool = fields({ provider, enabled: boolean, rule });
const settings = fields({ mode, idleMinutes, hours, fallback: list(identifier, HOST_BORROW_MEMBER_LIMIT) });
const status = fields({
  borrowable: boolean,
  reason,
  mode,
  idleMinutes,
  hours,
  fallback: boolean,
  accounts,
  pools: list(pool, HOST_BORROW_PROVIDER_LIMIT),
});
const overview = fields({
  settings,
  ruleChosen: boolean,
  borrowable: boolean,
  reason,
  idleSeconds: nullable(count),
  pausedUntil: nullable(count),
  members: list(
    fields({
      memberId: identifier,
      name: string(HOST_BORROW_NAME_LIMIT),
      fallback: boolean,
      accounts,
      runningAgentIds: list(identifier, HOST_BORROW_AGENT_LIMIT),
    }),
    HOST_BORROW_MEMBER_LIMIT,
  ),
});

export const HOST_BORROW_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [HOST_BORROW_ROUTES.status, adminRoute(empty, status)],
  [HOST_BORROW_ROUTES.pool, adminRoute(pool, status)],
  [
    HOST_BORROW_ROUTES.signIn,
    adminRoute(
      fields({ provider: oneOf(...PROVIDER_ACCOUNT_RELAY_V2_PROVIDERS) }),
      fields({ flowId: identifier, expiresAt: count }),
    ),
  ],
  [HOST_BORROW_ROUTES.remove, adminRoute(fields({ provider, accountId: PROVIDER_ACCOUNT_ID }), status)],
  [HOST_BORROW_ROUTES.overview, adminRoute(empty, overview)],
  [HOST_BORROW_ROUTES.update, adminRoute(settings, overview)],
  [HOST_BORROW_ROUTES.stopAll, adminRoute(empty, fields({ stopped: count }))],
]);
