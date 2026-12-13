import { isBoundedString } from "./ipc-bounded-values";
import { isDynamicRecord, isString } from "./runtime-values";

export const CLAUDE_SETTINGS_LIMITS = {
  path: 4_096,
  name: 64,
  event: 64,
  matcher: 500,
  command: 4_000,
  target: 500,
  content: 200_000,
} as const;

export const CLAUDE_SETTINGS_SCOPES = ["user", "project", "local"] as const;
export type ClaudeSettingsScope = (typeof CLAUDE_SETTINGS_SCOPES)[number];

export const CLAUDE_FILE_KINDS = ["agent", "outputStyle"] as const;
export type ClaudeFileKind = (typeof CLAUDE_FILE_KINDS)[number];

export const CLAUDE_PLUGIN_ACTIONS = [
  "install",
  "uninstall",
  "update",
  "marketplace-add",
  "marketplace-remove",
  "marketplace-update",
] as const;
export type ClaudePluginAction = (typeof CLAUDE_PLUGIN_ACTIONS)[number];

export interface ClaudeSettingsScopeFile {
  scope: ClaudeSettingsScope;
  file: string;
  exists: boolean;
  error: string | null;
  disableAllHooks: boolean;
  outputStyle: string | null;
}

export interface ClaudeHook {
  scope: ClaudeSettingsScope;
  file: string;
  event: string;
  groupIndex: number;
  hookIndex: number;
  matcher: string;
  type: string;
  command: string;
  timeout: number | null;
}

export interface ClaudeEnabledPlugin {
  scope: ClaudeSettingsScope;
  id: string;
  enabled: boolean;
}

export interface ClaudeMarkdownFile {
  scope: ClaudeSettingsScope;
  name: string;
  path: string;
  title: string | null;
  description: string | null;
  model: string | null;
  tools: string | null;
  content: string;
}

export interface ClaudeSettingsOverview {
  configDir: string;
  projectFolder: string | null;
  scopes: ClaudeSettingsScopeFile[];
  hooks: ClaudeHook[];
  enabledPlugins: ClaudeEnabledPlugin[];
  agents: ClaudeMarkdownFile[];
  outputStyles: ClaudeMarkdownFile[];
  hookEvents: string[];
}

export interface ClaudeInstalledPlugin {
  id: string;
  version?: string;
  scope?: string;
  enabled?: boolean;
  installPath?: string;
  projectPath?: string;
  errors?: string[];
}

export interface ClaudeMarketplace {
  name: string;
  source?: string;
  repo?: string;
  url?: string;
  path?: string;
}

export interface ClaudePluginsState {
  installed: ClaudeInstalledPlugin[];
  marketplaces: ClaudeMarketplace[];
  error: string | null;
}

export interface ClaudeSettingsProject {
  projectFolder?: string | null;
}

export interface ClaudeSaveHookInput extends ClaudeSettingsProject {
  scope: ClaudeSettingsScope;
  event: string;
  matcher: string;
  command: string;
  timeout?: number | null;
  previousEvent?: string;
  groupIndex?: number;
  hookIndex?: number;
}

export interface ClaudeRemoveHookInput extends ClaudeSettingsProject {
  scope: ClaudeSettingsScope;
  event: string;
  groupIndex: number;
  hookIndex: number;
}

export interface ClaudeSetValueInput extends ClaudeSettingsProject {
  scope: ClaudeSettingsScope;
  key: "disableAllHooks" | "outputStyle";
  value: boolean | string | null;
}

export interface ClaudeSetPluginEnabledInput extends ClaudeSettingsProject {
  scope: ClaudeSettingsScope;
  id: string;
  enabled: boolean;
}

export interface ClaudePluginCommandInput extends ClaudeSettingsProject {
  action: ClaudePluginAction;
  target: string;
  scope?: ClaudeSettingsScope;
}

export interface ClaudePluginCommandResult {
  ok: boolean;
  message: string;
}

export interface ClaudeSaveFileInput extends ClaudeSettingsProject {
  scope: ClaudeSettingsScope;
  kind: ClaudeFileKind;
  name: string;
  content: string;
  previousName?: string;
}

export interface ClaudeDeleteFileInput extends ClaudeSettingsProject {
  scope: ClaudeSettingsScope;
  kind: ClaudeFileKind;
  name: string;
}

function isScope(value: unknown): value is ClaudeSettingsScope {
  return CLAUDE_SETTINGS_SCOPES.some((scope) => scope === value);
}

function isKind(value: unknown): value is ClaudeFileKind {
  return CLAUDE_FILE_KINDS.some((kind) => kind === value);
}

function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 100_000;
}

function hasProject(value: { projectFolder?: unknown }): boolean {
  return (
    value.projectFolder === undefined ||
    value.projectFolder === null ||
    isBoundedString(value.projectFolder, CLAUDE_SETTINGS_LIMITS.path)
  );
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

function isArrayOf<Item>(value: unknown, is: (item: unknown) => item is Item): value is Item[] {
  return Array.isArray(value) && value.every(is);
}

function isScopeFile(value: unknown): value is ClaudeSettingsScopeFile {
  return (
    isDynamicRecord(value) &&
    isScope(value.scope) &&
    isString(value.file) &&
    typeof value.exists === "boolean" &&
    isNullableString(value.error) &&
    typeof value.disableAllHooks === "boolean" &&
    isNullableString(value.outputStyle)
  );
}

function isHook(value: unknown): value is ClaudeHook {
  return (
    isDynamicRecord(value) &&
    isScope(value.scope) &&
    isString(value.event) &&
    isIndex(value.groupIndex) &&
    isIndex(value.hookIndex) &&
    isString(value.matcher) &&
    isString(value.type) &&
    isString(value.command) &&
    (value.timeout === null || typeof value.timeout === "number")
  );
}

function isEnabledPlugin(value: unknown): value is ClaudeEnabledPlugin {
  return isDynamicRecord(value) && isScope(value.scope) && isString(value.id) && typeof value.enabled === "boolean";
}

function isMarkdownFile(value: unknown): value is ClaudeMarkdownFile {
  return (
    isDynamicRecord(value) &&
    isScope(value.scope) &&
    isString(value.name) &&
    isString(value.path) &&
    isNullableString(value.title) &&
    isNullableString(value.description) &&
    isString(value.content)
  );
}

export function isClaudeSettingsOverview(value: unknown): value is ClaudeSettingsOverview {
  return (
    isDynamicRecord(value) &&
    isString(value.configDir) &&
    isNullableString(value.projectFolder) &&
    isArrayOf(value.scopes, isScopeFile) &&
    isArrayOf(value.hooks, isHook) &&
    isArrayOf(value.enabledPlugins, isEnabledPlugin) &&
    isArrayOf(value.agents, isMarkdownFile) &&
    isArrayOf(value.outputStyles, isMarkdownFile) &&
    isArrayOf(value.hookEvents, isString)
  );
}

function isInstalledPlugin(value: unknown): value is ClaudeInstalledPlugin {
  return isDynamicRecord(value) && isString(value.id);
}

function isMarketplace(value: unknown): value is ClaudeMarketplace {
  return isDynamicRecord(value) && isString(value.name);
}

export function isClaudePluginsState(value: unknown): value is ClaudePluginsState {
  return (
    isDynamicRecord(value) &&
    isArrayOf(value.installed, isInstalledPlugin) &&
    isArrayOf(value.marketplaces, isMarketplace) &&
    isNullableString(value.error)
  );
}

export function isClaudePluginCommandResult(value: unknown): value is ClaudePluginCommandResult {
  return isDynamicRecord(value) && typeof value.ok === "boolean" && isString(value.message);
}

export function isClaudeSettingsProject(value: unknown): value is ClaudeSettingsProject {
  return isDynamicRecord(value) && hasProject(value);
}

export function isClaudeSaveHookInput(value: unknown): value is ClaudeSaveHookInput {
  return (
    isDynamicRecord(value) &&
    hasProject(value) &&
    isScope(value.scope) &&
    isBoundedString(value.event, CLAUDE_SETTINGS_LIMITS.event) &&
    isBoundedString(value.matcher, CLAUDE_SETTINGS_LIMITS.matcher) &&
    isBoundedString(value.command, CLAUDE_SETTINGS_LIMITS.command) &&
    (value.timeout === undefined || value.timeout === null || typeof value.timeout === "number") &&
    (value.previousEvent === undefined || isBoundedString(value.previousEvent, CLAUDE_SETTINGS_LIMITS.event)) &&
    (value.groupIndex === undefined || isIndex(value.groupIndex)) &&
    (value.hookIndex === undefined || isIndex(value.hookIndex))
  );
}

export function isClaudeRemoveHookInput(value: unknown): value is ClaudeRemoveHookInput {
  return (
    isDynamicRecord(value) &&
    hasProject(value) &&
    isScope(value.scope) &&
    isBoundedString(value.event, CLAUDE_SETTINGS_LIMITS.event) &&
    isIndex(value.groupIndex) &&
    isIndex(value.hookIndex)
  );
}

export function isClaudeSetValueInput(value: unknown): value is ClaudeSetValueInput {
  return (
    isDynamicRecord(value) &&
    hasProject(value) &&
    isScope(value.scope) &&
    (value.key === "disableAllHooks" || value.key === "outputStyle") &&
    (value.value === null ||
      typeof value.value === "boolean" ||
      isBoundedString(value.value, CLAUDE_SETTINGS_LIMITS.name))
  );
}

export function isClaudeSetPluginEnabledInput(value: unknown): value is ClaudeSetPluginEnabledInput {
  return (
    isDynamicRecord(value) &&
    hasProject(value) &&
    isScope(value.scope) &&
    isBoundedString(value.id, CLAUDE_SETTINGS_LIMITS.target) &&
    typeof value.enabled === "boolean"
  );
}

export function isClaudePluginCommandInput(value: unknown): value is ClaudePluginCommandInput {
  return (
    isDynamicRecord(value) &&
    hasProject(value) &&
    CLAUDE_PLUGIN_ACTIONS.some((action) => action === value.action) &&
    isBoundedString(value.target, CLAUDE_SETTINGS_LIMITS.target) &&
    (value.scope === undefined || isScope(value.scope))
  );
}

export function isClaudeSaveFileInput(value: unknown): value is ClaudeSaveFileInput {
  return (
    isDynamicRecord(value) &&
    hasProject(value) &&
    isScope(value.scope) &&
    isKind(value.kind) &&
    isBoundedString(value.name, CLAUDE_SETTINGS_LIMITS.name) &&
    isBoundedString(value.content, CLAUDE_SETTINGS_LIMITS.content) &&
    (value.previousName === undefined || isBoundedString(value.previousName, CLAUDE_SETTINGS_LIMITS.name))
  );
}

export function isClaudeDeleteFileInput(value: unknown): value is ClaudeDeleteFileInput {
  return (
    isDynamicRecord(value) &&
    hasProject(value) &&
    isScope(value.scope) &&
    isKind(value.kind) &&
    isBoundedString(value.name, CLAUDE_SETTINGS_LIMITS.name)
  );
}
