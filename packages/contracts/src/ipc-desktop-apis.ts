import type { AgentEvent } from "./ipc-agent-events";
import type { AgentFolderChange } from "./ipc-agent-folders";
import type { AttachmentImportEvent } from "./ipc-attachments";
import type { BrowserLiveViewInput } from "./ipc-browser";
import type { BridgedDesktopApi, GroupApi, IpcEndpoints, PathApi } from "./ipc-endpoints";
import type { DirectMessageRealtimeEvent, DirectTypingRealtimeEvent, TeamPresenceSnapshot } from "./ipc-team-host";

export interface AgentDesktopApi extends PathApi<"agent"> {
  addDroppedAgentFolder: (agentId: string, folder: File) => Promise<AgentFolderChange>;
  onAttachmentImport: (listener: (event: AttachmentImportEvent) => void) => () => void;
  retryAttachmentImport: (requestId: string) => void;
  discardAttachmentImport: (requestId: string) => void;
  onEvent: (listener: (event: AgentEvent) => void) => () => void;
}

export type AgentTemplatesDesktopApi = GroupApi<IpcEndpoints["agentTemplates"]>;

export type MarketplaceAgentsDesktopApi = GroupApi<IpcEndpoints["marketplaceAgents"]>;

export interface BrowserDesktopApi extends GroupApi<IpcEndpoints["browser"]> {
  sendLiveViewInput: (input: BrowserLiveViewInput) => Promise<void>;
  /**
   * Files dropped on the live view of a page that runs in the Rust browser: the page gets them through its file input
   * instead of a real drag and drop. `x`/`y` are fractions of the frame the person saw. Other views ignore the drop.
   */
  dropLiveViewFiles: (files: readonly File[], at: { x: number; y: number; sequence?: number }) => Promise<void>;
}

export type ComputerUseDesktopApi = GroupApi<IpcEndpoints["computerUse"]>;

export type CentralAuthDesktopApi = GroupApi<IpcEndpoints["auth"]>;

export type UpdateDesktopApi = GroupApi<IpcEndpoints["update"]>;

export type NotificationsDesktopApi = GroupApi<IpcEndpoints["notifications"]>;

export type ProviderRuntimesDesktopApi = GroupApi<IpcEndpoints["providerRuntimes"]>;

export type MaintenanceDesktopApi = GroupApi<IpcEndpoints["maintenance"]>;

export type DynamicIslandDesktopApi = GroupApi<IpcEndpoints["dynamicIsland"]>;

export interface HiddenReloadDesktopApi extends GroupApi<IpcEndpoints["hiddenReload"]> {
  memoryMb: () => Promise<number>;
}

export interface ServersDesktopApi extends GroupApi<IpcEndpoints["servers"]> {
  onPresence: (listener: (snapshot: TeamPresenceSnapshot) => void, serverId?: string) => () => void;
  onDirectMessage: (listener: (event: DirectMessageRealtimeEvent) => void) => () => void;
  onDirectTyping: (listener: (event: DirectTypingRealtimeEvent) => void) => () => void;
}

export type PluginsDesktopApi = GroupApi<IpcEndpoints["plugins"]>;

export type HostDesktopApi = GroupApi<IpcEndpoints["host"]>;

export type RemoteDesktopDesktopApi = GroupApi<IpcEndpoints["remoteDesktop"]>;

export type VoiceDesktopApi = GroupApi<IpcEndpoints["voice"]>;

export type SkillsDesktopApi = GroupApi<IpcEndpoints["skills"]>;

export type GitHubConnectorDesktopApi = GroupApi<IpcEndpoints["githubConnector"]>;
export type OnePasswordConnectorDesktopApi = GroupApi<IpcEndpoints["onePasswordConnector"]>;
export type RoutineFeedDesktopApi = GroupApi<IpcEndpoints["routineFeed"]>;

export type CustomProvidersDesktopApi = GroupApi<IpcEndpoints["customProviders"]>;

export type ProviderDetectionDesktopApi = GroupApi<IpcEndpoints["providerDetection"]>;
export type LocalModelServersDesktopApi = GroupApi<IpcEndpoints["localModelServers"]>;
export type CustomAgentsDesktopApi = GroupApi<IpcEndpoints["customAgents"]>;

export type ProviderAdminDesktopApi = GroupApi<IpcEndpoints["providerAdmin"]>;

export type HostAdminDesktopApi = GroupApi<IpcEndpoints["hostAdmin"]>;

export type MessagingDesktopApi = GroupApi<IpcEndpoints["messaging"]>;

export type StorageDesktopApi = GroupApi<IpcEndpoints["storage"]>;

export type AgentImportDesktopApi = GroupApi<IpcEndpoints["agentImport"]>;

export interface CodeBotDesktopApi extends Omit<BridgedDesktopApi, "agent" | "browser" | "hiddenReload" | "servers"> {
  agent: AgentDesktopApi;
  browser: BrowserDesktopApi;
  hiddenReload: HiddenReloadDesktopApi;
  servers: ServersDesktopApi;
}
