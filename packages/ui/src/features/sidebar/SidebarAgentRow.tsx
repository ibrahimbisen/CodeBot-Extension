import { AppWindow, Archive, buttonVariants, Clock3, ContextMenu, Lock } from "@codebot/ui";
import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import type { AgentProfile } from "../../data";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { agentAccessLockLabel } from "../agents/agent-access";
import { BackgroundActivityPopover } from "../agents/BackgroundActivity";
import { backgroundActivityLabel, RunningSubagents } from "../agents/RunningSubagents";
import { SidebarAgentContextMenu } from "./SidebarAgentContextMenu";
import { SidebarAgentIndicator, SidebarWaitChip, SidebarWaitTooltip } from "./SidebarAgentIndicator";
import { SidebarAgentThreads } from "./SidebarAgentThreads";
import { SidebarNameTooltip } from "./SidebarNameTooltip";
import { sidebarAgentStateLabel, sidebarMessageTime, sidebarUsageResetTime } from "./sidebar-filtering";
import { useSidebarScope } from "./sidebar-scope";

export function SidebarAgentRow(rowProps: { agent: AgentProfile; waiting?: boolean; userHidden?: boolean }) {
  const {
    dragOffset,
    draggedChatId,
    endChatDragging,
    chatsDraggable,
    props,
    sidebarClickIsSuppressed,
    startChatDragging,
    userHiddenSince,
  } = useSidebarScope();
  const { t, format } = useText();
  const title = () => rowProps.agent.title.trim();
  const lockLabel = () => agentAccessLockLabel(rowProps.agent, t);
  const accessLabel = () => (lockLabel() ? `. ${lockLabel()}` : "");
  const archivedPeek = () => props.archivedPeekAgentId === rowProps.agent.id;
  const inWindow = () => props.windowAgentIds?.has(rowProps.agent.id) ?? false;
  const windowLabel = () => (inWindow() ? `. ${t("sidebar.agentMenu.inWindow")}` : "");
  const paused = () => rowProps.userHidden === true && props.userHiddenAgentsWork !== true;
  const hiddenByUser = () => userHiddenSince(rowProps.agent.id) !== undefined;
  const state = () => (paused() ? undefined : props.agentStates[rowProps.agent.id]);
  const hiddenDetail = () => {
    const since = paused() ? userHiddenSince(rowProps.agent.id) : undefined;
    return since
      ? t("sidebar.hidden.since", { date: format.date(new Date(since), { month: "short", day: "numeric" }) })
      : "";
  };
  const mood = () => (paused() ? "asleep" : (props.agentMoods[rowProps.agent.id] ?? "idle"));
  const subagents = () => (paused() ? undefined : props.agentSubagents?.[rowProps.agent.id]);
  const processes = () => (paused() ? 0 : (props.agentProcesses?.[rowProps.agent.id] ?? 0));
  const subagentLabel = () => backgroundActivityLabel(subagents(), processes(), t);
  const working = () => mood() === "working" || subagents() !== undefined;
  const hiddenLabel = () => (hiddenByUser() ? `${t("sidebar.hidden.title")}. ` : "");
  const draggable = () =>
    chatsDraggable() && !props.compact && !rowProps.waiting && !rowProps.userHidden && !archivedPeek();
  const wait = () => {
    const current = state();
    return rowProps.waiting && current?.kind === "waiting" ? current : undefined;
  };
  const detail = () => hiddenDetail() || wait()?.detail || rowProps.agent.preview;
  const labelDetail = () => (wait()?.detail ? "" : `. ${hiddenLabel()}${detail()}`);
  const [menuOpen, setMenuOpen] = createSignal(false);
  const [rowElement, setRowElement] = createSignal<HTMLElement>();
  const [threadCardOpen, setThreadCardOpen] = createSignal(false);
  const [activityOpen, setActivityOpen] = createSignal(false);
  const [badge, setBadge] = createSignal<HTMLSpanElement>();
  const coverOpen = () => menuOpen() || threadCardOpen() || activityOpen();
  const opensActivity = (event: MouseEvent) =>
    props.renderBackgroundActivity !== undefined &&
    event.target instanceof Node &&
    badge()?.contains(event.target) === true;
  let dragFromThreads = false;
  const threads = () => (props.compact || paused() ? undefined : props.agentThreads);
  const limit = () => {
    const current = state();
    return current?.kind === "limited" ? current : undefined;
  };
  const stateLabel = () => {
    const current = state();
    return current?.kind === "routine" || current?.kind === "waiting" || current?.kind === "limited"
      ? sidebarAgentStateLabel(current, t, format)
      : "";
  };
  const routineLabel = () => (state()?.kind === "routine" || limit() ? stateLabel() : "");
  const tooltipDetail = () => [routineLabel(), subagentLabel()].filter(Boolean).join(". ");
  const row = (): JSX.Element => (
    <ContextMenu.Root modal={false} onOpenChange={setMenuOpen}>
      <ContextMenu.Trigger
        ref={setRowElement}
        as="button"
        type="button"
        class={[
          buttonVariants({ variant: "ghost" }),
          "agent-row",
          {
            "agent-row-active": props.activeAgentId === rowProps.agent.id,
            "sidebar-agent-row-dragging": draggedChatId() === rowProps.agent.id,
          },
        ]}
        aria-label={`${rowProps.agent.name}${title() ? `, ${title()}` : ""}${archivedPeek() ? `, ${t("sidebar.archived.badge")}` : ""}${accessLabel()}${windowLabel()}${labelDetail()}${stateLabel() ? `. ${stateLabel()}` : ""}${subagentLabel() ? `. ${subagentLabel()}` : ""}`}
        title={props.compact ? undefined : routineLabel() || undefined}
        aria-pressed={props.activeAgentId === rowProps.agent.id ? "true" : "false"}
        data-cuelume-navigate=""
        onClick={(event: MouseEvent) => {
          if (sidebarClickIsSuppressed(event)) return;
          if (opensActivity(event)) setActivityOpen(true);
          else props.onSelectAgent(rowProps.agent.id);
        }}
      >
        <span class="agent-row-avatar" data-working={working() ? "" : undefined}>
          <AgentAvatar agent={rowProps.agent} motion="idle" mood={mood()} workingFaces />
          <SidebarAgentIndicator state={state} />
        </span>
        <span class="agent-row-copy">
          <span class="agent-row-heading">
            <span class="agent-row-title">
              <span class="agent-row-name">
                <strong dir="auto">{rowProps.agent.name}</strong>
                <Show when={archivedPeek()}>
                  <span class="agent-row-access" title={t("sidebar.archived.badge")}>
                    <Archive aria-hidden="true" />
                  </span>
                </Show>
                <Show when={lockLabel()}>
                  <span class="agent-row-access" title={lockLabel()}>
                    <Lock aria-hidden="true" />
                  </span>
                </Show>
                <Show when={inWindow()}>
                  <span class="agent-row-access" title={t("sidebar.agentMenu.inWindow")}>
                    <AppWindow aria-hidden="true" />
                  </span>
                </Show>
                <Show when={subagents() !== undefined || processes() > 0}>
                  <RunningSubagents ref={setBadge} count={subagents()} processes={processes()} />
                </Show>
              </span>
            </span>
            <Show
              when={wait()}
              fallback={
                <Show
                  when={limit()}
                  fallback={
                    <Show when={!paused()}>
                      <span class="agent-row-time">
                        {rowProps.agent.updatedAt
                          ? sidebarMessageTime(rowProps.agent.updatedAt, format)
                          : rowProps.agent.time}
                      </span>
                    </Show>
                  }
                >
                  {(current) => (
                    <span class="agent-row-wait-chip">
                      <Clock3 aria-hidden="true" />
                      {sidebarUsageResetTime(current().resetsAt, format) ?? t("sidebar.state.usageLimitChip")}
                    </span>
                  )}
                </Show>
              }
            >
              {(current) => <SidebarWaitChip reason={current().reason} />}
            </Show>
          </span>
          <span class="agent-row-preview" dir="auto">
            {detail()}
          </span>
        </span>
        <Show when={state()}>
          {(state) => <span class="sr-only">{sidebarAgentStateLabel(state(), t, format)}</span>}
        </Show>
      </ContextMenu.Trigger>
      <SidebarAgentContextMenu agent={rowProps.agent} pinned={false} userHidden={hiddenByUser()} />
    </ContextMenu.Root>
  );
  return (
    /* biome-ignore lint/a11y/noStaticElementInteractions: Native drag belongs to the wrapper around the accessible button. */
    <div
      class={[
        "sidebar-agent-item",
        {
          "sidebar-agent-item-user-hidden": rowProps.userHidden === true,
          "sidebar-agent-item-archived-peek": archivedPeek(),
          "sidebar-agent-item-dragging": draggedChatId() === rowProps.agent.id,
          "sidebar-drag-shifting": dragOffset(rowProps.agent.id).y !== 0,
        },
      ]}
      style={`--sidebar-drag-y: ${dragOffset(rowProps.agent.id).y}px;`}
      data-chat-id={rowProps.waiting || rowProps.userHidden || archivedPeek() ? undefined : rowProps.agent.id}
      draggable={draggable() ? "true" : "false"}
      onPointerDown={(event: PointerEvent) => {
        dragFromThreads = event.target instanceof Element && event.target.closest(".sidebar-threads") !== null;
      }}
      onDragStart={(event: DragEvent & { currentTarget: HTMLElement }) => {
        if (dragFromThreads) {
          event.preventDefault();
          return;
        }
        startChatDragging(event, rowProps.agent.id);
      }}
      onDragEnd={endChatDragging}
    >
      <Show
        when={wait()}
        fallback={
          <SidebarNameTooltip
            name={rowProps.agent.name}
            title={title()}
            preview={detail()}
            detail={tooltipDetail()}
            menuOpen={coverOpen()}
          >
            {row()}
          </SidebarNameTooltip>
        }
      >
        {(current) => (
          <SidebarWaitTooltip
            wait={current()}
            menuOpen={coverOpen()}
            name={props.compact ? rowProps.agent.name : undefined}
          >
            {row()}
          </SidebarWaitTooltip>
        )}
      </Show>
      <Show when={props.renderBackgroundActivity}>
        {(render) => (
          <BackgroundActivityPopover open={activityOpen()} anchor={badge()} onClose={() => setActivityOpen(false)}>
            {render()(rowProps.agent.id)}
          </BackgroundActivityPopover>
        )}
      </Show>
      <Show when={threads()}>
        {(model) => (
          <SidebarAgentThreads
            model={model()}
            agentId={rowProps.agent.id}
            agentName={rowProps.agent.name}
            row={rowElement()}
            menuOpen={menuOpen()}
            onCardChange={setThreadCardOpen}
          />
        )}
      </Show>
    </div>
  );
}
