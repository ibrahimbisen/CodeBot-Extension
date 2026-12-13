/*
 * chooseLoadBalancedMachine is adapted from packages/client-runtime/src/load-balancing.ts of
 * https://github.com/pingdotgg/t3code
 *
 * MIT License
 *
 * Copyright (c) 2026 T3 Tools Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import {
  type AgentProviderId,
  type AgentStatus,
  type ClientAgentModelOption,
  DEFAULT_PROVIDER_ACCOUNT_ID,
  type MachineLoadReading,
  type ServerSummary,
} from "@codebot/contracts/ipc";
import type { AppTranslate } from "@codebot/i18n";

export const MACHINE_PREFERENCES = ["prefer", "normal", "less", "manual"] as const;
export type MachinePreference = (typeof MACHINE_PREFERENCES)[number];
export const DEFAULT_MACHINE_PREFERENCE: MachinePreference = "normal";

export const MACHINE_PREFERENCE_WEIGHTS = {
  prefer: 100,
  normal: 50,
  less: 25,
  manual: 0,
} as const satisfies Record<MachinePreference, number>;

export const MACHINE_LOAD_MAX_AGE_MS = 15_000;
const MACHINE_BUSY_CPU = 0.95;
const MACHINE_LOW_MEMORY = 0.05;

export interface MachineLoad {
  cpuCount: number;
  cpuUtilization: number | null;
  availableMemoryBytes: number;
  totalMemoryBytes: number;
  gpuUtilization: number | null;
  receivedAt: number;
}

type MachineLoadInput = Omit<MachineLoadReading, "gpuPercent"> & { gpuPercent?: number | null };

export function machineLoad(metrics: MachineLoadInput | null, receivedAt: number): MachineLoad | null {
  if (!metrics || metrics.memoryAvailableBytes === null || metrics.memoryTotalBytes === null) return null;
  return {
    cpuCount: metrics.cpuMillicores / 1000,
    cpuUtilization: metrics.cpuPercent === null ? null : metrics.cpuPercent / 100,
    availableMemoryBytes: metrics.memoryAvailableBytes,
    totalMemoryBytes: metrics.memoryTotalBytes,
    gpuUtilization: metrics.gpuPercent === undefined || metrics.gpuPercent === null ? null : metrics.gpuPercent / 100,
    receivedAt,
  };
}

function loadUsable(load: MachineLoad | null, now: number): load is MachineLoad & { cpuUtilization: number } {
  return (
    load !== null &&
    now - load.receivedAt <= MACHINE_LOAD_MAX_AGE_MS &&
    load.receivedAt <= now + 5_000 &&
    load.cpuUtilization !== null &&
    load.totalMemoryBytes > 0 &&
    load.cpuCount > 0
  );
}

function loadBusy(load: MachineLoad & { cpuUtilization: number }): boolean {
  return (
    load.cpuUtilization >= MACHINE_BUSY_CPU || load.availableMemoryBytes / load.totalMemoryBytes <= MACHINE_LOW_MEMORY
  );
}

export function machineScore(load: MachineLoad | null, weight: number, now: number): number | null {
  if (!Number.isFinite(weight) || weight <= 0 || !loadUsable(load, now) || loadBusy(load)) return null;
  const memoryAvailable = load.availableMemoryBytes / load.totalMemoryBytes;
  return weight * load.cpuCount * (1 - load.cpuUtilization) * memoryAvailable;
}

function chooseLoadBalancedMachine(
  candidates: ReadonlyArray<{ serverId: string; load: MachineLoad | null; weight: number }>,
  now: number,
): string | null {
  let selected: string | null = null;
  let bestScore = 0;
  for (const { serverId, load, weight } of candidates) {
    const score = machineScore(load, weight, now);
    if (score === null) continue;
    if (score > bestScore) {
      selected = serverId;
      bestScore = score;
    }
  }
  return selected;
}

type MachineBlockReason =
  | "offline"
  | "not-joined"
  | "manual"
  | "not-shared"
  | "no-provider"
  | "no-account"
  | "no-model";
export type MachineSkipReason = MachineBlockReason | "no-load" | "busy";

export interface MachineRequest {
  provider: AgentProviderId;
  model: string;
  providerAccountId?: string | undefined;
}

export interface MachineFacts {
  server: ServerSummary;
  preference: MachinePreference;
  status: AgentStatus | null;
  models: readonly ClientAgentModelOption[] | null;
  load: MachineLoad | null;
  borrowable?: boolean | null;
}

function machineBlock(facts: MachineFacts, request: MachineRequest): MachineBlockReason | null {
  const { server, status, models } = facts;
  if (server.state !== "online" || server.capabilitiesPending) return "offline";
  if (server.hidden || (server.kind === "remote" && server.role === null)) return "not-joined";
  if (facts.preference === "manual") return "manual";
  if (facts.borrowable === false) return "not-shared";
  if (!status) return "offline";
  const listed = models?.filter((option) => option.provider === request.provider) ?? [];
  const explicit = status.providers?.find((item) => item.id === request.provider);
  if (explicit ? explicit.off || explicit.state !== "available" : !listed.length) return "no-provider";
  const accountId = request.providerAccountId;
  if (
    accountId &&
    accountId !== DEFAULT_PROVIDER_ACCOUNT_ID &&
    !explicit?.accounts?.some((account) => account.id === accountId && account.state === "connected")
  )
    return "no-account";
  if (listed.length && !listed.some((option) => option.id === request.model)) return "no-model";
  return null;
}

export type MachinePickWhy = "load" | "no-load" | "busy";

export interface MachinePick {
  serverId: string;
  name: string;
  why: MachinePickWhy;
  load: MachineLoad | null;
  preference: MachinePreference;
}

export interface MachinePickResult {
  pick: MachinePick | null;
  skipped: { serverId: string; name: string; reason: MachineSkipReason }[];
}

export function pickMachine(
  machines: readonly MachineFacts[],
  request: MachineRequest,
  currentServerId: string,
  now: number,
): MachinePickResult {
  const skipped: MachinePickResult["skipped"] = [];
  const eligible: MachineFacts[] = [];
  for (const facts of machines) {
    const reason = machineBlock(facts, request);
    if (reason) skipped.push({ serverId: facts.server.id, name: facts.server.name, reason });
    else eligible.push(facts);
  }
  const chosenId = chooseLoadBalancedMachine(
    eligible.map((facts) => ({
      serverId: facts.server.id,
      load: facts.load,
      weight: MACHINE_PREFERENCE_WEIGHTS[facts.preference],
    })),
    now,
  );
  for (const facts of eligible) {
    if (facts.server.id === chosenId) continue;
    const load = facts.load;
    const reason = !loadUsable(load, now) ? "no-load" : loadBusy(load) ? "busy" : null;
    if (reason) skipped.push({ serverId: facts.server.id, name: facts.server.name, reason });
  }
  const chosen = eligible.find((facts) => facts.server.id === chosenId);
  if (chosen) return { pick: toPick(chosen, "load"), skipped: skipped.filter((entry) => entry.serverId !== chosenId) };
  const fallback = [...eligible].sort(
    (left, right) =>
      MACHINE_PREFERENCE_WEIGHTS[right.preference] - MACHINE_PREFERENCE_WEIGHTS[left.preference] ||
      Number(right.server.id === currentServerId) - Number(left.server.id === currentServerId),
  )[0];
  if (!fallback) return { pick: null, skipped };
  const why: MachinePickWhy = eligible.some((facts) => loadUsable(facts.load, now)) ? "busy" : "no-load";
  return {
    pick: toPick(fallback, why),
    skipped: skipped.filter((entry) => entry.serverId !== fallback.server.id),
  };
}

function toPick(facts: MachineFacts, why: MachinePickWhy): MachinePick {
  return {
    serverId: facts.server.id,
    name: facts.server.name,
    why,
    load: facts.load,
    preference: facts.preference,
  };
}

function percent(ratio: number): number {
  return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
}

export function machinePickText(t: AppTranslate, result: MachinePickResult): string {
  const pick = result.pick;
  if (!pick) return t("agent.setup.computerPickNone");
  const load = pick.load;
  if (pick.why === "load" && load && load.cpuUtilization !== null && load.totalMemoryBytes > 0) {
    const cpu = percent(load.cpuUtilization);
    const memory = percent(1 - load.availableMemoryBytes / load.totalMemoryBytes);
    return load.gpuUtilization === null
      ? t("agent.setup.computerPickLoad", { name: pick.name, cpu, memory })
      : t("agent.setup.computerPickLoadGpu", { name: pick.name, cpu, memory, gpu: percent(load.gpuUtilization) });
  }
  return pick.why === "busy"
    ? t("agent.setup.computerPickBusy", { name: pick.name })
    : t("agent.setup.computerPickNoLoad", { name: pick.name });
}

export interface MachinePickPort {
  getStatus(serverId: string): Promise<AgentStatus>;
  listModels(serverId: string): Promise<ClientAgentModelOption[]>;
  getMachineLoad(serverId: string): Promise<MachineLoadReading | null>;
  borrowable?(server: ServerSummary): Promise<boolean | null>;
}

const MACHINE_READ_TIMEOUT_MS = 6_000;

function withinTime<T>(read: () => Promise<T>): Promise<T | null> {
  return new Promise((done) => {
    const timer = setTimeout(() => done(null), MACHINE_READ_TIMEOUT_MS);
    read().then(
      (value) => {
        clearTimeout(timer);
        done(value);
      },
      () => {
        clearTimeout(timer);
        done(null);
      },
    );
  });
}

export async function readMachineFacts(
  servers: readonly ServerSummary[],
  preferenceOf: (serverId: string) => MachinePreference,
  port: MachinePickPort,
  known: ReadonlyMap<string, Pick<MachineFacts, "status" | "models">> = new Map(),
  clock: () => number = Date.now,
): Promise<MachineFacts[]> {
  return Promise.all(
    servers.map(async (server) => {
      const preference = preferenceOf(server.id);
      const reachable = server.state === "online" && !server.hidden && preference !== "manual";
      if (!reachable) return { server, preference, status: null, models: null, load: null };
      const cached = known.get(server.id);
      const borrowable = port.borrowable;
      const [status, models, metrics, shared] = await Promise.all([
        cached ? Promise.resolve(cached.status) : withinTime(() => port.getStatus(server.id)),
        cached ? Promise.resolve(cached.models) : withinTime(() => port.listModels(server.id)),
        withinTime(() => port.getMachineLoad(server.id)),
        borrowable ? withinTime(() => borrowable(server)) : Promise.resolve(null),
      ]);
      return { server, preference, status, models, load: machineLoad(metrics, clock()), borrowable: shared };
    }),
  );
}
