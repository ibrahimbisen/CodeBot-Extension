import { adminRoute, count, empty, fields, nullable, type OptionalRouteCodec } from "./admin-wire";

export const MACHINE_LOAD_CAPABILITY = "machine-load-v1";

export const MACHINE_LOAD_ROUTES = {
  load: "/v1/host/machine/load",
} as const;

export const MACHINE_LOAD_FIELDS = [
  "cpuPercent",
  "cpuMillicores",
  "memoryAvailableBytes",
  "memoryTotalBytes",
  "gpuPercent",
] as const;

const load = fields({
  cpuPercent: nullable(count),
  cpuMillicores: count,
  memoryAvailableBytes: nullable(count),
  memoryTotalBytes: nullable(count),
  gpuPercent: nullable(count),
});

export const MACHINE_LOAD_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [MACHINE_LOAD_ROUTES.load, adminRoute(empty, load)],
]);
