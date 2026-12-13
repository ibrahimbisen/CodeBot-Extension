import type { SidebarAgentState } from "./sidebar-types";

export interface SidebarFolderTree {
  chatIds: (sectionId: string) => readonly string[];
  children: (sectionId: string) => readonly string[];
}

export function sidebarFolderChatIds(tree: SidebarFolderTree, sectionId: string): string[] {
  return [
    ...tree.chatIds(sectionId),
    ...tree.children(sectionId).flatMap((childId) => sidebarFolderChatIds(tree, childId)),
  ];
}

export function sidebarStateWorks(state: SidebarAgentState | undefined): boolean {
  return state?.kind === "working" || (state?.kind === "routine" && state.phase === "running");
}

export function sidebarFolderWorkingCount(
  tree: SidebarFolderTree,
  sectionId: string,
  states: Readonly<Record<string, SidebarAgentState | undefined>>,
): number {
  return sidebarFolderChatIds(tree, sectionId).filter((chatId) => sidebarStateWorks(states[chatId])).length;
}
