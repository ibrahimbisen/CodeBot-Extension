import type {
  DynamicIslandAction,
  DynamicIslandAgentIdentity,
  DynamicIslandAttentionEntry,
  DynamicIslandBoard,
  DynamicIslandBoardReply,
  DynamicIslandBoardWorkingItem,
} from "@codebot/contracts/ipc";
import type { AppFormat, AppTextKey, AppTranslate } from "@codebot/i18n";
import type { JSX } from "@solidjs/web";
import { type Accessor, createEffect, createSignal, For, onSettled, Show, untrack } from "solid-js";
import { Badge } from "../../badge";
import { Button, IconButton } from "../../button";
import { Bot, Check, ChevronDown, MessageCircleQuestionMark, Monitor, OctagonX, SquareTerminal } from "../../icons";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { StopIcon } from "../conversation/ConversationIcons";

export type IslandBoardFocus = "overview" | "urgent";

type AttentionMode = DynamicIslandAttentionEntry["mode"];

export const ISLAND_BOARD_STACK_LIMIT = 4;

const MINUTE = 60_000;

const REPLY_PREVIEW_LIMIT = 3;

const ATTENTION_TAGS = {
  question: "island.tag.question",
  approval: "island.tag.approval",
  takeover: "island.tag.takeover",
  failed: "island.tag.failed",
} as const satisfies Record<AttentionMode, AppTextKey>;

const ATTENTION_BADGES = {
  question: "info-light",
  approval: "warning-light",
  takeover: "warning-light",
  failed: "destructive-light",
} as const satisfies Record<AttentionMode, "info-light" | "warning-light" | "destructive-light">;

export function islandAttentionTag(mode: AttentionMode): AppTextKey {
  return ATTENTION_TAGS[mode];
}

export function islandBoardAttentionKey(entry: DynamicIslandAttentionEntry): string {
  const id = entry.mode === "failed" ? entry.item.turnId : String(entry.item.requestId);
  return `${entry.serverId}\u0000${entry.mode}\u0000${entry.item.agent.id}\u0000${id}`;
}

export function islandBoardAgents(board: DynamicIslandBoard): DynamicIslandAgentIdentity[] {
  const seen = new Set<string>();
  const agents: DynamicIslandAgentIdentity[] = [];
  for (const { serverId, agent } of [
    ...board.attention.map((entry) => ({ serverId: entry.serverId, agent: entry.item.agent })),
    ...board.working,
  ]) {
    const key = `${serverId}\u0000${agent.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    agents.push(agent);
  }
  return agents;
}

export function islandBoardIsBusy(board: DynamicIslandBoard | undefined): board is DynamicIslandBoard {
  return board !== undefined && (board.attention.length > 0 || board.working.length > 0 || board.replies.length > 0);
}

export function islandPlainText(text: string): string {
  const plain = text
    .replace(/```[^\n]*\n?/gu, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gmu, "")
    .replace(/\*\*|__|`/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return plain || text;
}

export function islandTimeAgo(t: AppTranslate, format: AppFormat, value: string | null, now: number): string {
  const time = value ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time) || time <= 0) return "";
  const minutes = Math.floor(Math.max(0, now - time) / MINUTE);
  if (minutes < 1) return t("island.time.now");
  if (minutes < 60) return t("island.time.minutesAgo", { minutes });
  const sameDay = new Date(time).toDateString() === new Date(now).toDateString();
  return format.date(time, sameDay ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
}

export function islandElapsed(t: AppTranslate, value: string | null, now: number): string {
  const time = value ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time)) return "";
  const minutes = Math.floor(Math.max(0, now - time) / MINUTE);
  if (minutes < 1) return t("island.elapsed.underMinute");
  if (minutes < 60) return t("island.elapsed.minutes", { minutes });
  return t("island.elapsed.hours", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
}

function useMinuteClock(): Accessor<number> {
  const [now, setNow] = createSignal(Date.now());
  onSettled(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  });
  return now;
}

function attentionText(entry: DynamicIslandAttentionEntry): string {
  if (entry.mode === "question") return entry.item.questions[0]?.question ?? entry.item.detail ?? entry.item.title;
  if (entry.mode === "approval") return entry.item.title;
  return entry.item.detail ?? entry.item.title;
}

export function IslandAttentionIcon(props: { mode: AttentionMode }): JSX.Element {
  return (
    <Show
      when={props.mode === "question"}
      fallback={
        <Show
          when={props.mode === "failed"}
          fallback={
            <Show when={props.mode === "takeover"} fallback={<Check data-icon="inline-start" aria-hidden="true" />}>
              <Monitor data-icon="inline-start" aria-hidden="true" />
            </Show>
          }
        >
          <OctagonX data-icon="inline-start" aria-hidden="true" />
        </Show>
      }
    >
      <MessageCircleQuestionMark data-icon="inline-start" aria-hidden="true" />
    </Show>
  );
}

export function IslandBoardStack(props: { agents: DynamicIslandAgentIdentity[] }): JSX.Element {
  const { t } = useText();
  const shown = () => props.agents.slice(0, ISLAND_BOARD_STACK_LIMIT);
  const more = () => Math.max(0, props.agents.length - ISLAND_BOARD_STACK_LIMIT);
  return (
    <span class="island-board-stack" data-island-motion-content>
      <For each={shown()} keyed={(agent) => agent.id}>
        {(agent) => (
          <span class="island-board-stack-item">
            <AgentAvatar agent={agent()} motion="hover" mood="working" class="dynamic-island-surface-avatar" />
          </span>
        )}
      </For>
      <Show when={more() > 0}>
        <span class="island-board-more">{t("island.board.more", { number: more() })}</span>
      </Show>
    </span>
  );
}

export function IslandBoardStatus(props: { board: DynamicIslandBoard }): JSX.Element {
  const { t } = useText();
  const first = () => props.board.attention[0];
  return (
    <span class="island-board-status" data-island-spatial-anchor="end" data-island-motion-content aria-hidden="true">
      <Show when={first()}>
        {(entry) => (
          <Badge
            variant={ATTENTION_BADGES[entry().mode]}
            class="dynamic-island-surface-status-badge island-board-status-chip"
            data-kind={entry().mode}
          >
            <IslandAttentionIcon mode={entry().mode} />
            <span class="dynamic-island-surface-status-badge-label">{t(ATTENTION_TAGS[entry().mode])}</span>
          </Badge>
        )}
      </Show>
      <Show when={props.board.attention.length > 1}>
        <span class="island-board-more">{t("island.board.more", { number: props.board.attention.length - 1 })}</span>
      </Show>
      <Show when={props.board.working.length > 0}>
        <span class="island-board-working-count">
          <span class="island-board-dot" data-tone="working" />
          {props.board.working.length}
        </span>
      </Show>
    </span>
  );
}

export interface IslandBoardPanelProps {
  board: DynamicIslandBoard;
  focus: IslandBoardFocus;
  inlineReply?: boolean | undefined;
  onAction: (action: DynamicIslandAction) => Promise<boolean> | undefined;
  renderRequest: (entry: DynamicIslandAttentionEntry) => JSX.Element;
  renderReply: (reply: DynamicIslandBoardReply) => JSX.Element;
}

export function IslandBoardPanel(props: IslandBoardPanelProps): JSX.Element {
  const { t, format } = useText();
  const now = useMinuteClock();
  const [showAll, setShowAll] = createSignal(untrack(() => props.focus) === "overview");
  createEffect(
    () => props.focus,
    (focus) => {
      if (focus === "overview") setShowAll(true);
    },
  );
  const attention = () => props.board.attention;
  const [chosenRequest, setChosenRequest] = createSignal<string>();
  const openRequest = () => {
    const chosen = chosenRequest();
    if (chosen && attention().some((entry) => islandBoardAttentionKey(entry) === chosen)) return chosen;
    const first = attention()[0];
    return first ? islandBoardAttentionKey(first) : undefined;
  };
  const replyKey = (reply: DynamicIslandBoardReply) => `${reply.serverId}\u0000${reply.agent.id}`;
  const [allReplies, setAllReplies] = createSignal(false);
  const shownReplies = () => (allReplies() ? props.board.replies : props.board.replies.slice(0, REPLY_PREVIEW_LIMIT));
  const hiddenReplies = () => props.board.replies.length - shownReplies().length;
  const [openReply, setOpenReply] = createSignal<string | undefined>(
    untrack(() => {
      const board = props.board;
      const newest = board.replies[0];
      return board.attention.length === 0 && board.working.length === 0 && newest ? replyKey(newest) : undefined;
    }),
  );
  const finishedText = () =>
    format.list(
      props.board.finished.map((item) =>
        t("island.board.finishedItem", {
          name: item.agent.name,
          time: islandTimeAgo(t, format, item.finishedAt, now()),
        }),
      ),
    );
  const showAllLabel = () => {
    const working = props.board.working.length;
    const replies = props.board.replies.length;
    if (working > 0 && replies > 0) {
      return t("island.board.showAll", { working, replies: t("island.board.newReplies", { count: replies }) });
    }
    if (working > 0) return t("island.board.showAllWorking", { count: working });
    return t("island.board.showAllReplies", { count: replies });
  };
  const rest = () => props.board.working.length > 0 || props.board.replies.length > 0;

  function openChat(entry: DynamicIslandAttentionEntry): void {
    if (entry.mode === "failed") {
      void props.onAction({ type: "open-agent", serverId: entry.serverId, agentId: entry.item.agent.id });
      return;
    }
    void props.onAction({
      type: "review-attention",
      serverId: entry.serverId,
      agentId: entry.item.agent.id,
      requestId: entry.item.requestId,
    });
  }

  return (
    <div class="island-board" data-focus={showAll() ? "overview" : "urgent"}>
      <section class="island-board-scroll" aria-label={t("island.board.label")}>
        <Show when={attention().length > 0}>
          <section class="island-board-section" aria-label={t("island.board.needsYou")}>
            <BoardHeading title={t("island.board.needsYou")} count={attention().length} tone="attention" />
            <ul class="island-board-list">
              <For each={attention()} keyed={islandBoardAttentionKey}>
                {(entry) => {
                  const open = () => openRequest() === islandBoardAttentionKey(entry());
                  return (
                    <li class="island-board-item island-board-attention" data-open={open() ? "true" : undefined}>
                      <Button
                        variant="ghost"
                        class="island-board-row island-board-attention-head"
                        data-open={open() ? "true" : undefined}
                        aria-expanded={open() ? "true" : "false"}
                        onClick={() =>
                          open() ? openChat(entry()) : setChosenRequest(islandBoardAttentionKey(entry()))
                        }
                      >
                        <AgentAvatar agent={entry().item.agent} motion="hover" class="island-board-avatar" />
                        <span class="island-board-name">{entry().item.agent.name}</span>
                        <span class="island-board-tag" data-kind={entry().mode}>
                          {t(ATTENTION_TAGS[entry().mode])}
                        </span>
                        <span class="island-board-text">{attentionText(entry())}</span>
                        <time class="island-board-time" datetime={entry().since ?? undefined}>
                          {islandTimeAgo(t, format, entry().since, now())}
                        </time>
                      </Button>
                      <Show when={open()}>
                        <div
                          class="island-board-body"
                          onFocusIn={() => setChosenRequest(islandBoardAttentionKey(entry()))}
                          onPointerDown={() => setChosenRequest(islandBoardAttentionKey(entry()))}
                        >
                          {props.renderRequest(entry())}
                        </div>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ul>
          </section>
        </Show>
        <Show when={showAll() || attention().length === 0}>
          <Show when={props.board.working.length > 0}>
            <section class="island-board-section" aria-label={t("island.board.working")}>
              <BoardHeading title={t("island.board.working")} count={props.board.working.length} tone="working" />
              <ul class="island-board-list">
                <For each={props.board.working} keyed={(item) => `${item.serverId}\u0000${item.agent.id}`}>
                  {(item) => (
                    <WorkingRow item={item()} now={now()} inlineReply={props.inlineReply} onAction={props.onAction} />
                  )}
                </For>
              </ul>
            </section>
          </Show>
          <Show when={props.board.replies.length > 0}>
            <section class="island-board-section" aria-label={t("island.board.replies")}>
              <BoardHeading title={t("island.board.replies")} count={props.board.replies.length} tone="reply" />
              <ul class="island-board-list">
                <For each={shownReplies()} keyed={replyKey}>
                  {(reply) => {
                    const open = () => openReply() === replyKey(reply());
                    return (
                      <li class="island-board-item island-board-reply" data-open={open() ? "true" : undefined}>
                        <Button
                          variant="ghost"
                          class="island-board-row"
                          data-open={open() ? "true" : undefined}
                          aria-expanded={open() ? "true" : "false"}
                          onClick={() => setOpenReply(open() ? undefined : replyKey(reply()))}
                        >
                          <AgentAvatar agent={reply().agent} motion="hover" class="island-board-avatar" />
                          <span class="island-board-name">{reply().agent.name}</span>
                          <span class="island-board-counts">
                            <Show when={reply().unreadCount > 1}>
                              <span
                                class="island-board-count island-board-unread"
                                role="img"
                                aria-label={t("island.board.unread", { count: reply().unreadCount })}
                              >
                                {reply().unreadCount}
                              </span>
                            </Show>
                          </span>
                          <span class="island-board-text">{islandPlainText(reply().text)}</span>
                          <time class="island-board-time" datetime={reply().createdAt}>
                            {islandTimeAgo(t, format, reply().createdAt, now())}
                          </time>
                        </Button>
                        <Show when={open()}>
                          <div class="island-board-body">{props.renderReply(reply())}</div>
                        </Show>
                      </li>
                    );
                  }}
                </For>
              </ul>
              <Show when={hiddenReplies() > 0}>
                <Button variant="ghost" size="sm" class="island-board-more-replies" onClick={() => setAllReplies(true)}>
                  <ChevronDown aria-hidden="true" />
                  {t("island.board.moreReplies", { count: hiddenReplies() })}
                </Button>
              </Show>
            </section>
          </Show>
          <Show when={props.board.finished.length > 0}>
            <p class="island-board-finished">
              <Check aria-hidden="true" />
              <span>
                {t("island.board.finished")} {finishedText()}
              </span>
            </p>
          </Show>
        </Show>
      </section>
      <Show when={!showAll() && attention().length > 0 && rest()}>
        <Button variant="ghost" size="sm" class="island-board-show-all" onClick={() => setShowAll(true)}>
          <ChevronDown aria-hidden="true" />
          {showAllLabel()}
        </Button>
      </Show>
    </div>
  );
}

function BoardHeading(props: { title: string; count: number; tone: "attention" | "working" | "reply" }): JSX.Element {
  return (
    <h3 class="island-board-heading">
      <span class="island-board-dot" data-tone={props.tone} aria-hidden="true" />
      {props.title}
      <span class="island-board-heading-count">{props.count}</span>
    </h3>
  );
}

function WorkingRow(props: {
  item: DynamicIslandBoardWorkingItem;
  now: number;
  inlineReply?: boolean | undefined;
  onAction: (action: DynamicIslandAction) => Promise<boolean> | undefined;
}): JSX.Element {
  const { t } = useText();
  const elapsed = () => islandElapsed(t, props.item.startedAt, props.now);
  return (
    <li class="island-board-item island-board-working">
      <Button
        variant="ghost"
        class="island-board-row"
        onClick={() =>
          props.onAction({ type: "open-agent", serverId: props.item.serverId, agentId: props.item.agent.id })
        }
      >
        <AgentAvatar agent={props.item.agent} motion="hover" class="island-board-avatar" />
        <span class="island-board-name">{props.item.agent.name}</span>
        <span class="island-board-counts">
          <Show when={props.item.subagents > 0}>
            <span
              class="island-board-count"
              data-kind="subagents"
              role="img"
              aria-label={t("sidebar.state.subagents", { count: props.item.subagents })}
            >
              <Bot aria-hidden="true" />
              {props.item.subagents}
            </span>
          </Show>
          <Show when={props.item.background > 0}>
            <span
              class="island-board-count"
              data-kind="background"
              role="img"
              aria-label={t("island.board.background", { count: props.item.background })}
            >
              <SquareTerminal aria-hidden="true" />
              {props.item.background}
            </span>
          </Show>
        </span>
        <span class="island-board-text">{props.item.task}</span>
        <time
          class="island-board-time"
          datetime={props.item.startedAt ?? undefined}
          title={elapsed() ? t("island.board.workingFor", { time: elapsed() }) : undefined}
        >
          {elapsed()}
        </time>
      </Button>
      <Show when={props.inlineReply ? props.item.turnId : null}>
        {(turnId) => (
          <IconButton
            variant="ghost"
            size="icon-xs"
            class="island-board-stop"
            label={t("island.action.stopAgent", { name: props.item.agent.name })}
            onClick={() =>
              props.onAction({
                type: "stop-agent",
                serverId: props.item.serverId,
                agentId: props.item.agent.id,
                turnId: turnId(),
              })
            }
          >
            <StopIcon />
          </IconButton>
        )}
      </Show>
    </li>
  );
}
