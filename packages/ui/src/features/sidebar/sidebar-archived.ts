import { SIDEBAR_UNASSIGNED_SECTION_ID, type SidebarLayoutSnapshot } from "@codebot/contracts/ipc";

export function sidebarArchivedInSection<Chat extends { id: string }>(
  archived: readonly Chat[] | undefined,
  layout: Pick<SidebarLayoutSnapshot, "sections" | "agentAssignments">,
  sectionId: string,
): Chat[] {
  if (!archived || archived.length === 0) return [];
  const known = new Set(layout.sections.map((section) => section.id));
  return archived.filter((chat) => {
    const assigned = layout.agentAssignments[chat.id];
    const folder = assigned && known.has(assigned) ? assigned : SIDEBAR_UNASSIGNED_SECTION_ID;
    return folder === sectionId;
  });
}
