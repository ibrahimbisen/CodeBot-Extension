import { SIDEBAR_FOLDER_LEVELS } from "@codebot/contracts/ipc";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Badge,
  buttonVariants,
  ChevronDown,
  ChevronRight,
  ContextMenu,
  Copy,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  MessageCircle,
  Pencil,
  Progress,
  Trash2,
} from "@codebot/ui";
import { createMemo, For, Show } from "solid-js";
import { useText } from "../../text";
import { SidebarSectionEditor } from "./SidebarSectionEditor";
import { sidebarArchivedInSection } from "./sidebar-archived";
import { useSidebarScope } from "./sidebar-scope";

function SidebarArchivedSubmenu(menuProps: {
  title: string;
  chats: readonly { id: string; name: string }[];
  unarchiveLabel: string;
  onOpen: ((chatId: string) => void) | undefined;
  onUnarchive: ((chatId: string) => void) | undefined;
}) {
  const { t } = useText();
  return (
    <Show when={menuProps.chats.length > 0}>
      <ContextMenu.Sub>
        <ContextMenu.SubTrigger>
          <Archive class="agent-context-icon size-4" aria-hidden="true" />
          <span>{menuProps.title}</span>
          <span class="ui-menu-trailing">{menuProps.chats.length}</span>
          <ChevronRight class="agent-context-submenu-chevron size-4" aria-hidden="true" />
        </ContextMenu.SubTrigger>
        <ContextMenu.Portal>
          <ContextMenu.SubContent
            class="ui-action-menu agent-context-menu agent-context-submenu"
            aria-label={menuProps.title}
          >
            <For each={menuProps.chats}>
              {(chat) => (
                <ContextMenu.Sub>
                  <ContextMenu.SubTrigger>
                    <span>{chat.name}</span>
                    <ChevronRight class="agent-context-submenu-chevron size-4" aria-hidden="true" />
                  </ContextMenu.SubTrigger>
                  <ContextMenu.Portal>
                    <ContextMenu.SubContent
                      class="ui-action-menu agent-context-menu agent-context-submenu"
                      aria-label={chat.name}
                    >
                      <Show when={menuProps.onOpen}>
                        {(open) => (
                          <ContextMenu.Item onSelectAfterClose={() => open()(chat.id)}>
                            <MessageCircle class="agent-context-icon size-4" aria-hidden="true" />
                            <span>{t("sidebar.archived.open")}</span>
                          </ContextMenu.Item>
                        )}
                      </Show>
                      <Show when={menuProps.onUnarchive}>
                        {(unarchive) => (
                          <ContextMenu.Item onSelectAfterClose={() => unarchive()(chat.id)}>
                            <ArchiveRestore class="agent-context-icon size-4" aria-hidden="true" />
                            <span>{menuProps.unarchiveLabel}</span>
                          </ContextMenu.Item>
                        )}
                      </Show>
                    </ContextMenu.SubContent>
                  </ContextMenu.Portal>
                </ContextMenu.Sub>
              )}
            </For>
          </ContextMenu.SubContent>
        </ContextMenu.Portal>
      </ContextMenu.Sub>
    </Show>
  );
}

export function SidebarSectionHeader(headerProps: { sectionId: string; name: string; depth?: number }) {
  const {
    customSectionById,
    duplicateSection,
    filteredChatsBySection,
    foldersSupported,
    layoutMutable,
    moveFolderTo,
    moveSection,
    openDelete,
    pending,
    props,
    sectionCanNest,
    sectionChatCount,
    sectionChildren,
    sectionIsCollapsed,
    sectionLabel,
    sectionParent,
    sectionSiblingIndex,
    sectionUnreadCount,
    sectionWorkingCount,
    sidebarClickIsSuppressed,
    startCreateSection,
    startRenameSection,
    startSectionDragging,
    stopSidebarDragging,
    visibleSectionIds,
    layoutDraggable,
  } = useSidebarScope();
  const { t } = useText();
  const editing = () => {
    const target = pending.sectionEditor?.target;
    return target?.kind === "rename" && target.sectionId === headerProps.sectionId;
  };
  const collapsed = () => sectionIsCollapsed(headerProps.sectionId);
  const custom = () => customSectionById().has(headerProps.sectionId);
  const locked = () => props.lockedSectionIds?.has(headerProps.sectionId) ?? false;
  const extraItems = () => props.sectionMenu?.(headerProps.sectionId) ?? [];
  const archivedHere = () => sidebarArchivedInSection(props.archivedAgents, props.layout, headerProps.sectionId);
  const archivedChannelsHere = () =>
    sidebarArchivedInSection(props.archivedChannels, props.layout, headerProps.sectionId);
  const anyArchivedHere = () => archivedHere().length > 0 || archivedChannelsHere().length > 0;
  const sibling = () => sectionSiblingIndex(headerProps.sectionId);
  const depth = () => headerProps.depth ?? 0;
  const parentId = () => sectionParent(headerProps.sectionId);
  const unread = () => (collapsed() ? sectionUnreadCount(headerProps.sectionId) : 0);
  const hidden = createMemo(() => (collapsed() ? sectionChatCount(headerProps.sectionId) : 0));
  const working = createMemo(() => (collapsed() ? sectionWorkingCount(headerProps.sectionId) : 0));
  const empty = () =>
    (filteredChatsBySection().get(headerProps.sectionId)?.length ?? 0) === 0 &&
    sectionChildren(headerProps.sectionId).length === 0;
  const canHoldFolder = () => depth() + 1 < SIDEBAR_FOLDER_LEVELS;
  const destinations = () =>
    visibleSectionIds().filter(
      (sectionId) =>
        customSectionById().has(sectionId) &&
        sectionId !== parentId() &&
        sectionCanNest(headerProps.sectionId, sectionId),
    );
  const createInside = () => {
    if (collapsed()) props.onToggleSection(headerProps.sectionId);
    startCreateSection(undefined, headerProps.sectionId);
  };
  return (
    <Show when={!editing()} fallback={<SidebarSectionEditor />}>
      <header>
        <ContextMenu.Root modal={false}>
          <ContextMenu.Trigger
            as="button"
            type="button"
            class={buttonVariants({
              variant: "ghost",
              class: "sidebar-section-toggle sidebar-section-drag-handle",
            })}
            draggable={!layoutDraggable() || props.compact ? "false" : "true"}
            title={!layoutMutable() ? t("sidebar.section.layoutUnsupported") : undefined}
            aria-expanded={collapsed() ? "false" : "true"}
            aria-controls={`sidebar-section-body-${headerProps.sectionId}`}
            data-cuelume-open={collapsed() ? "" : undefined}
            data-cuelume-close={collapsed() ? undefined : ""}
            data-cuelume-emphasis="subtle"
            onClick={(event: MouseEvent) => {
              if (!sidebarClickIsSuppressed(event)) props.onToggleSection(headerProps.sectionId);
            }}
            onDragStart={(event: DragEvent & { currentTarget: HTMLElement }) =>
              startSectionDragging(event, headerProps.sectionId)
            }
            onDragEnd={stopSidebarDragging}
          >
            <span
              class="sidebar-section-name"
              title={custom() ? sectionLabel(headerProps.sectionId) : headerProps.name}
            >
              {headerProps.name}
            </span>
            <Show when={hidden() > 0}>
              <span class="sidebar-section-count" aria-hidden="true">
                {t("sidebar.section.count", { count: hidden() })}
              </span>
              <span class="sr-only">{t("sidebar.section.chatCount", { count: hidden() })}</span>
            </Show>
            <span class="sidebar-folder-end">
              <Show when={unread() > 0}>
                <Badge class="sidebar-folder-unread" variant="primary-light" aria-hidden="true">
                  {Math.min(unread(), 99)}
                </Badge>
                <span class="sr-only">{t("sidebar.folder.unread", { count: unread() })}</span>
              </Show>
              <Show
                when={custom()}
                fallback={
                  <ChevronDown
                    class={`sidebar-section-chevron size-4${collapsed() ? " sidebar-section-chevron-collapsed" : ""}`}
                    aria-hidden="true"
                  />
                }
              >
                <Show
                  when={collapsed() || empty()}
                  fallback={<FolderOpen class="sidebar-folder-icon size-4" aria-hidden="true" />}
                >
                  <Folder class="sidebar-folder-icon size-4" aria-hidden="true" />
                </Show>
              </Show>
            </span>
            <Show when={working() > 0}>
              <Progress class="sidebar-folder-working" indeterminate aria-hidden="true" />
              <span class="sr-only">{t("sidebar.folder.working", { count: working() })}</span>
            </Show>
          </ContextMenu.Trigger>
          <Show when={layoutMutable() || extraItems().length > 0 || anyArchivedHere()}>
            <ContextMenu.Portal>
              <ContextMenu.Content class="agent-context-menu" aria-label={t("sidebar.section.actions")}>
                <For each={extraItems().filter((item) => !item.danger)}>
                  {(item) => (
                    <ContextMenu.Item onSelectAfterClose={item.onSelect}>
                      <item.icon class="agent-context-icon size-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </ContextMenu.Item>
                  )}
                </For>
                <SidebarArchivedSubmenu
                  title={t("sidebar.archived.title")}
                  chats={archivedHere()}
                  unarchiveLabel={t("sidebar.agentMenu.unarchive")}
                  onOpen={props.onOpenArchivedAgent ?? props.onSelectAgent}
                  onUnarchive={props.onUnarchiveAgent}
                />
                <SidebarArchivedSubmenu
                  title={t("sidebar.archived.channels")}
                  chats={archivedChannelsHere()}
                  unarchiveLabel={t("sidebar.channelMenu.unarchive")}
                  onOpen={props.onSelectChannel}
                  onUnarchive={props.onUnarchiveChannel}
                />
                <Show when={layoutMutable()}>
                  <Show when={extraItems().some((item) => !item.danger) || anyArchivedHere()}>
                    <ContextMenu.Separator />
                  </Show>
                  <Show when={custom()}>
                    <ContextMenu.Item onSelectAfterClose={() => startRenameSection(headerProps.sectionId)}>
                      <Pencil class="agent-context-icon size-4" aria-hidden="true" />
                      <span>{t("common.rename")}</span>
                    </ContextMenu.Item>
                  </Show>
                  <Show when={custom() && !locked()}>
                    <Show when={foldersSupported()}>
                      <ContextMenu.Item disabled={!canHoldFolder()} onSelectAfterClose={createInside}>
                        <FolderPlus class="agent-context-icon size-4" aria-hidden="true" />
                        <span>{t("sidebar.folder.newInside")}</span>
                      </ContextMenu.Item>
                    </Show>
                    <Show when={props.sectionDuplicateSupported && props.onDuplicateSection}>
                      <ContextMenu.Item
                        disabled={props.duplicatingSectionIds?.has(headerProps.sectionId) ?? false}
                        onSelect={() => duplicateSection(headerProps.sectionId)}
                      >
                        <Copy class="agent-context-icon size-4" aria-hidden="true" />
                        <span>
                          {props.duplicatingSectionIds?.has(headerProps.sectionId)
                            ? t("sidebar.section.duplicating")
                            : t("sidebar.section.duplicate")}
                        </span>
                      </ContextMenu.Item>
                    </Show>
                  </Show>
                  <Show when={custom() && foldersSupported() && (parentId() !== null || destinations().length > 0)}>
                    <ContextMenu.Sub>
                      <ContextMenu.SubTrigger>
                        <FolderInput class="agent-context-icon size-4" aria-hidden="true" />
                        <span>{t("sidebar.moveTo")}</span>
                        <ChevronRight class="agent-context-submenu-chevron size-4" aria-hidden="true" />
                      </ContextMenu.SubTrigger>
                      <ContextMenu.Portal>
                        <ContextMenu.SubContent
                          class="ui-action-menu agent-context-menu agent-context-submenu"
                          aria-label={t("sidebar.moveTo")}
                        >
                          <Show when={parentId() !== null}>
                            <ContextMenu.Item onSelect={() => moveFolderTo(headerProps.sectionId, null)}>
                              <FolderOpen class="agent-context-icon size-4" aria-hidden="true" />
                              <span>{t("sidebar.folder.topLevel")}</span>
                            </ContextMenu.Item>
                          </Show>
                          <For each={destinations()}>
                            {(sectionId) => (
                              <ContextMenu.Item onSelect={() => moveFolderTo(headerProps.sectionId, sectionId)}>
                                <Folder class="agent-context-icon size-4" aria-hidden="true" />
                                <span>{sectionLabel(sectionId)}</span>
                              </ContextMenu.Item>
                            )}
                          </For>
                        </ContextMenu.SubContent>
                      </ContextMenu.Portal>
                    </ContextMenu.Sub>
                  </Show>
                  <ContextMenu.Item
                    disabled={sibling().index <= 0}
                    onSelect={() => moveSection(headerProps.sectionId, "up")}
                  >
                    <ArrowUp class="agent-context-icon size-4" aria-hidden="true" />
                    <span>{t("sidebar.section.moveUp")}</span>
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    disabled={sibling().index < 0 || sibling().index >= sibling().total - 1}
                    onSelect={() => moveSection(headerProps.sectionId, "down")}
                  >
                    <ArrowDown class="agent-context-icon size-4" aria-hidden="true" />
                    <span>{t("sidebar.section.moveDown")}</span>
                  </ContextMenu.Item>
                  <Show when={custom() && !locked()}>
                    <ContextMenu.Separator />
                    <ContextMenu.Item
                      class="ui-action-menu-danger agent-context-danger"
                      onSelect={() => openDelete("section", headerProps.sectionId)}
                    >
                      <Trash2 class="agent-context-icon agent-context-danger-icon size-4" aria-hidden="true" />
                      <span>{t("common.delete")}</span>
                    </ContextMenu.Item>
                  </Show>
                </Show>
                <Show when={extraItems().some((item) => item.danger)}>
                  <ContextMenu.Separator />
                  <For each={extraItems().filter((item) => item.danger)}>
                    {(item) => (
                      <ContextMenu.Item
                        class="ui-action-menu-danger agent-context-danger"
                        onSelectAfterClose={item.onSelect}
                      >
                        <item.icon class="agent-context-icon agent-context-danger-icon size-4" aria-hidden="true" />
                        <span>{item.label}</span>
                      </ContextMenu.Item>
                    )}
                  </For>
                </Show>
              </ContextMenu.Content>
            </ContextMenu.Portal>
          </Show>
        </ContextMenu.Root>
      </header>
    </Show>
  );
}
