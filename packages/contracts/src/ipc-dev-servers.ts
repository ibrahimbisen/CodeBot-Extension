import { integerInRange, isBoundedString } from "./ipc-bounded-values";
import { isDynamicRecord, isString } from "./runtime-values";

export const DEV_SERVER_LIMITS = {
  id: 200,
  name: 80,
  command: 4_000,
  path: 4_096,
  pagePath: 2_000,
  ports: 64,
  scripts: 30,
  scriptId: 64,
  scriptName: 60,
} as const;

export const DEV_SERVER_STATUSES = ["starting", "running", "exited", "failed", "stopped"] as const;
export type DevServerStatus = (typeof DEV_SERVER_STATUSES)[number];

export interface DevServer {
  id: string;
  name: string;
  command: string;
  cwd: string;
  status: DevServerStatus;
  pid: number | null;
  ports: number[];
  startedAt: number;
  exitCode: number | null;
  agentId: string | null;
  scriptId: string | null;
  /** The page that the open button opens, such as `/server-plan/`. A missing or `null` value is `/`. */
  path?: string | null;
}

export interface DevServerFolder {
  cwd?: string;
}

export interface StartDevServerInput {
  cwd: string;
  command: string;
  name?: string;
  scriptId?: string;
}

export interface DevServerRef {
  id: string;
}

export interface SetDevServerPathInput extends DevServerRef {
  /** The page, such as `/server-plan/` or `server-plan/index.html`. An empty text is `/`. */
  path: string;
}

export interface DevServerLogsInput extends DevServerRef {
  maxBytes?: number;
}

export interface DevServerLogs extends DevServerRef {
  text: string;
}

export interface DevServersChanged {
  servers: DevServer[];
}

export interface DevServerOutput extends DevServerRef {
  data: string;
}

export const PROJECT_SCRIPT_RUN_AS = ["terminal", "server"] as const;
export type ProjectScriptRunAs = (typeof PROJECT_SCRIPT_RUN_AS)[number];

export interface ProjectScript {
  id: string;
  name: string;
  command: string;
  runAs: ProjectScriptRunAs;
}

export interface ProjectScripts {
  scripts: ProjectScript[];
  setupScriptId: string | null;
  runSetupOnNewChat: boolean;
}

export interface ProjectScriptsFolder {
  folder: string;
}

export interface SaveProjectScriptsInput extends ProjectScriptsFolder {
  scripts: ProjectScripts;
}

function isNullableInteger(value: unknown): value is number | null {
  return value === null || integerInRange(value, -2_147_483_648, 4_294_967_295);
}

function isId(value: unknown, limit: number): value is string {
  return isBoundedString(value, limit) && value.length > 0;
}

function isNullableText(value: unknown, limit: number): value is string | null {
  return value === null || isBoundedString(value, limit);
}

export function isDevServer(value: unknown): value is DevServer {
  return (
    isDynamicRecord(value) &&
    isId(value.id, DEV_SERVER_LIMITS.id) &&
    isBoundedString(value.name, DEV_SERVER_LIMITS.name * 4) &&
    isBoundedString(value.command, DEV_SERVER_LIMITS.command * 4) &&
    isBoundedString(value.cwd, DEV_SERVER_LIMITS.path) &&
    DEV_SERVER_STATUSES.some((status) => status === value.status) &&
    isNullableInteger(value.pid) &&
    Array.isArray(value.ports) &&
    value.ports.length <= DEV_SERVER_LIMITS.ports &&
    value.ports.every((port) => integerInRange(port, 1, 65_535)) &&
    integerInRange(value.startedAt, 0, Number.MAX_SAFE_INTEGER) &&
    isNullableInteger(value.exitCode) &&
    isNullableText(value.agentId, DEV_SERVER_LIMITS.id) &&
    isNullableText(value.scriptId, DEV_SERVER_LIMITS.scriptId) &&
    (value.path === undefined || isNullableText(value.path, DEV_SERVER_LIMITS.pagePath * 4))
  );
}

export function isDevServerList(value: unknown): value is DevServer[] {
  return Array.isArray(value) && value.every(isDevServer);
}

export function isDevServerOrNull(value: unknown): value is DevServer | null {
  return value === null || isDevServer(value);
}

export function isDevServerLogs(value: unknown): value is DevServerLogs {
  return isDynamicRecord(value) && isId(value.id, DEV_SERVER_LIMITS.id) && isString(value.text);
}

export function isDevServersChanged(value: unknown): value is DevServersChanged {
  return isDynamicRecord(value) && isDevServerList(value.servers);
}

export function isDevServerOutput(value: unknown): value is DevServerOutput {
  return isDynamicRecord(value) && isId(value.id, DEV_SERVER_LIMITS.id) && isString(value.data);
}

export function isDevServerFolder(value: unknown): value is DevServerFolder {
  return isDynamicRecord(value) && (value.cwd === undefined || isBoundedString(value.cwd, DEV_SERVER_LIMITS.path));
}

export function isStartDevServerInput(value: unknown): value is StartDevServerInput {
  return (
    isDynamicRecord(value) &&
    isId(value.cwd, DEV_SERVER_LIMITS.path) &&
    isId(value.command, DEV_SERVER_LIMITS.command) &&
    (value.name === undefined || isBoundedString(value.name, DEV_SERVER_LIMITS.name)) &&
    (value.scriptId === undefined || isBoundedString(value.scriptId, DEV_SERVER_LIMITS.scriptId))
  );
}

export function isDevServerRef(value: unknown): value is DevServerRef {
  return isDynamicRecord(value) && isId(value.id, DEV_SERVER_LIMITS.id);
}

export function isSetDevServerPathInput(value: unknown): value is SetDevServerPathInput {
  return (
    isDynamicRecord(value) &&
    isId(value.id, DEV_SERVER_LIMITS.id) &&
    isBoundedString(value.path, DEV_SERVER_LIMITS.pagePath)
  );
}

export function isDevServerLogsInput(value: unknown): value is DevServerLogsInput {
  return (
    isDynamicRecord(value) &&
    isId(value.id, DEV_SERVER_LIMITS.id) &&
    (value.maxBytes === undefined || integerInRange(value.maxBytes, 0, Number.MAX_SAFE_INTEGER))
  );
}

export function isProjectScript(value: unknown): value is ProjectScript {
  return (
    isDynamicRecord(value) &&
    isId(value.id, DEV_SERVER_LIMITS.scriptId) &&
    isBoundedString(value.name, DEV_SERVER_LIMITS.scriptName * 2) &&
    isBoundedString(value.command, DEV_SERVER_LIMITS.command * 2) &&
    PROJECT_SCRIPT_RUN_AS.some((runAs) => runAs === value.runAs)
  );
}

export function isProjectScripts(value: unknown): value is ProjectScripts {
  return (
    isDynamicRecord(value) &&
    Array.isArray(value.scripts) &&
    value.scripts.length <= DEV_SERVER_LIMITS.scripts &&
    value.scripts.every(isProjectScript) &&
    isNullableText(value.setupScriptId, DEV_SERVER_LIMITS.scriptId) &&
    typeof value.runSetupOnNewChat === "boolean"
  );
}

export function isProjectScriptsFolder(value: unknown): value is ProjectScriptsFolder {
  return isDynamicRecord(value) && isId(value.folder, DEV_SERVER_LIMITS.path);
}

export function isSaveProjectScriptsInput(value: unknown): value is SaveProjectScriptsInput {
  return isDynamicRecord(value) && isId(value.folder, DEV_SERVER_LIMITS.path) && isProjectScripts(value.scripts);
}
