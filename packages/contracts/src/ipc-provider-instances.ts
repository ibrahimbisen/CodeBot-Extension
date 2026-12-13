import type { AgentProviderId } from "./agent-providers";
import { INPUT_LIMITS } from "./input-limits";
import { isProviderAccountId, PROVIDER_ACCOUNT_LABEL_MAX_LENGTH } from "./ipc-agent-status";
import {
  PROVIDER_ENVIRONMENT_LIMITS,
  PROVIDER_ENVIRONMENT_NAME_PATTERN,
  type ProviderEnvironmentVariable,
  type ProviderEnvironmentVariableInput,
} from "./ipc-provider-environment";
import { isBoolean, isDynamicRecord, isOneOf, isString } from "./runtime-values";

export const PROVIDER_INSTANCE_PROVIDERS = [
  "claude",
  "codex",
  "grok",
  "antigravity",
] as const satisfies readonly AgentProviderId[];
export type ProviderInstanceProvider = (typeof PROVIDER_INSTANCE_PROVIDERS)[number];

export function isProviderInstanceProvider(value: unknown): value is ProviderInstanceProvider {
  return isOneOf(PROVIDER_INSTANCE_PROVIDERS, value);
}

export const PROVIDER_INSTANCE_ARGUMENT_PROVIDERS = ["claude", "codex"] as const satisfies readonly AgentProviderId[];

export function providerInstanceTakesArguments(provider: AgentProviderId): boolean {
  return isOneOf(PROVIDER_INSTANCE_ARGUMENT_PROVIDERS, provider);
}

export const PROVIDER_INSTANCE_LIMITS = {
  cliPath: INPUT_LIMITS.path,
  launchArguments: 32,
  launchArgument: 1_024,
} as const;

const COMMON_RESERVED = ["PATH", "HOME", "NODE_OPTIONS", "CODEBOT_AGENT_PROCESS"] as const;
const INSTANCE_RESERVED_NAMES: Readonly<Record<ProviderInstanceProvider, readonly string[]>> = {
  claude: [...COMMON_RESERVED, "CLAUDE_CONFIG_DIR"],
  codex: [...COMMON_RESERVED, "CODEX_HOME"],
  grok: [...COMMON_RESERVED, "GROK_HOME"],
  antigravity: [...COMMON_RESERVED, "GEMINI_HOME", "WSL_DISTRO_NAME"],
};

export type ProviderInstanceProblem = "name" | "reserved" | "duplicate";

export function providerInstanceVariableProblem(
  provider: ProviderInstanceProvider,
  name: string,
  names: readonly string[],
): ProviderInstanceProblem | null {
  const trimmed = name.trim();
  if (!PROVIDER_ENVIRONMENT_NAME_PATTERN.test(trimmed) || trimmed.length > PROVIDER_ENVIRONMENT_LIMITS.name)
    return "name";
  if (INSTANCE_RESERVED_NAMES[provider].includes(trimmed)) return "reserved";
  if (names.filter((other) => other === trimmed).length > 1) return "duplicate";
  return null;
}

export interface ProviderInstanceSetup {
  provider: ProviderInstanceProvider;
  accountId: string;
  variables: ProviderEnvironmentVariable[];
  cliPath: string | null;
  launchArguments: string[];
}

export interface ProviderInstanceRef {
  provider: ProviderInstanceProvider;
  accountId: string;
}

export interface ProviderInstanceUpdate {
  provider: ProviderInstanceProvider;
  accountId: string | null;
  label?: string | null;
  variables: ProviderEnvironmentVariableInput[];
  cliPath: string | null;
  launchArguments: string[];
}

function isVariable(value: unknown): value is ProviderEnvironmentVariable {
  return (
    isDynamicRecord(value) &&
    isString(value.name) &&
    value.name.length <= PROVIDER_ENVIRONMENT_LIMITS.name &&
    isString(value.value) &&
    value.value.length <= PROVIDER_ENVIRONMENT_LIMITS.value &&
    isBoolean(value.sensitive) &&
    isBoolean(value.stored)
  );
}

function isLaunchArguments(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= PROVIDER_INSTANCE_LIMITS.launchArguments &&
    value.every((item) => isString(item) && item.length <= PROVIDER_INSTANCE_LIMITS.launchArgument)
  );
}

export function decodeProviderInstanceSetup(value: unknown): ProviderInstanceSetup {
  if (
    !isDynamicRecord(value) ||
    !isProviderInstanceProvider(value.provider) ||
    !isProviderAccountId(value.accountId) ||
    !Array.isArray(value.variables) ||
    value.variables.length > PROVIDER_ENVIRONMENT_LIMITS.variables ||
    !value.variables.every(isVariable) ||
    !(
      value.cliPath === null ||
      (isString(value.cliPath) && value.cliPath.length <= PROVIDER_INSTANCE_LIMITS.cliPath)
    ) ||
    !isLaunchArguments(value.launchArguments)
  )
    throw new Error("Invalid provider instance.");
  return {
    provider: value.provider,
    accountId: value.accountId,
    variables: value.variables.map(({ name, value: text, sensitive, stored }) => ({
      name,
      value: text,
      sensitive,
      stored,
    })),
    cliPath: value.cliPath,
    launchArguments: [...value.launchArguments],
  };
}

export function parseProviderInstanceRef(value: unknown): ProviderInstanceRef {
  if (!isDynamicRecord(value) || !isProviderInstanceProvider(value.provider) || !isProviderAccountId(value.accountId))
    throw new Error("Invalid provider instance.");
  return { provider: value.provider, accountId: value.accountId };
}

export function parseProviderInstanceUpdate(value: unknown): ProviderInstanceUpdate {
  if (
    !isDynamicRecord(value) ||
    !isProviderInstanceProvider(value.provider) ||
    !(value.accountId === null || isProviderAccountId(value.accountId)) ||
    !Array.isArray(value.variables) ||
    value.variables.length > PROVIDER_ENVIRONMENT_LIMITS.variables ||
    !(
      value.cliPath === null ||
      (isString(value.cliPath) && value.cliPath.length <= PROVIDER_INSTANCE_LIMITS.cliPath)
    ) ||
    !isLaunchArguments(value.launchArguments) ||
    !(
      value.label === undefined ||
      value.label === null ||
      (isString(value.label) && value.label.length <= PROVIDER_ACCOUNT_LABEL_MAX_LENGTH)
    )
  )
    throw new Error("Invalid provider instance.");
  const variables: ProviderEnvironmentVariableInput[] = [];
  for (const item of value.variables) {
    if (
      !isDynamicRecord(item) ||
      !isString(item.name) ||
      item.name.length > PROVIDER_ENVIRONMENT_LIMITS.name ||
      !isBoolean(item.sensitive) ||
      !(item.value === null || (isString(item.value) && item.value.length <= PROVIDER_ENVIRONMENT_LIMITS.value))
    )
      throw new Error("Invalid provider instance.");
    variables.push({ name: item.name, value: item.value, sensitive: item.sensitive });
  }
  return {
    provider: value.provider,
    accountId: value.accountId,
    ...(value.label === undefined ? {} : { label: value.label }),
    variables,
    cliPath: value.cliPath,
    launchArguments: [...value.launchArguments],
  };
}

export function claudeLaunchFlags(launchArguments: readonly string[]): Record<string, string | null> | null {
  const flags: Record<string, string | null> = {};
  for (let index = 0; index < launchArguments.length; index += 1) {
    const argument = launchArguments[index] ?? "";
    if (!argument.startsWith("--") || argument.length <= 2) return null;
    const equals = argument.indexOf("=");
    if (equals > 2) {
      flags[argument.slice(2, equals)] = argument.slice(equals + 1);
      continue;
    }
    const next = launchArguments[index + 1];
    if (next !== undefined && !next.startsWith("-")) {
      flags[argument.slice(2)] = next;
      index += 1;
    } else flags[argument.slice(2)] = null;
  }
  return flags;
}
