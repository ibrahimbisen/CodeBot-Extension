import { INPUT_LIMITS } from "@codebot/contracts/input-limits";
import {
  type AgentApproval,
  type AgentEvent,
  DYNAMIC_ISLAND_BOARD_LIMIT,
  DYNAMIC_ISLAND_FINISHED_LIMIT,
  DYNAMIC_ISLAND_MAX_COUNT,
  type DynamicIslandAgentIdentity,
  type DynamicIslandApprovalItem,
  type DynamicIslandAttentionEntry,
  type DynamicIslandBoard,
  type DynamicIslandFailureItem,
  type DynamicIslandPresentation,
  type DynamicIslandPromptItem,
  type DynamicIslandQuestionItem,
  type DynamicIslandTakeoverItem,
  type QueueSnapshot,
} from "@codebot/contracts/ipc";

const BACKGROUND_WORK_ID = "background";

type PromptEvent = Extract<AgentEvent, { type: "prompt" }>;
type BrowserTakeoverEvent = Extract<AgentEvent, { type: "browser-takeover-requested" }>;
type AttentionCandidate =
  | { mode: "approval"; item: DynamicIslandApprovalItem }
  | { mode: "takeover"; item: DynamicIslandTakeoverItem }
  | { mode: "question"; item: DynamicIslandPromptItem }
  | { mode: "failed"; item: DynamicIslandFailureItem };

export interface DynamicIslandText {
  taskWorking: string;
  subagentsRunning: (count: number) => string;
  backgroundRunning: (count: number) => string;
  questionHeader: string;
  questionText: string;
  optionFallback: (number: number) => string;
  takeoverTitle: string;
  takeoverDetail: string;
  failureTitle: string;
  failureDetail: string;
  approvalCommand: string;
  approvalFileChange: string;
  approvalPermissions: string;
  errorMessage: (error: unknown, fallback: string) => string;
}

export interface DynamicIslandPresentationInput {
  serverId: string;
  agents: DynamicIslandAgentSource[];
  activeTurns: Record<string, string | null>;
  queues: Record<string, QueueSnapshot>;
  unreadReplies: Record<string, number>;
  unreadMessageIds?: Record<string, string | null>;
  liveMessages: Record<string, DynamicIslandMessageSource[]>;
  pendingPrompts: Record<string, PromptEvent | BrowserTakeoverEvent | undefined>;
  pendingApprovals: Record<string, AgentApproval | undefined>;
  failedTurns: Record<string, string | undefined>;
  subagents?: Record<string, number>;
  backgroundWork?: Record<string, number>;
  backgroundSince?: Record<string, string>;
}

export interface DynamicIslandBoardSources {
  workStart: (agentId: string, workId: string) => string;
  attentionSince: (key: string) => string;
  finished: readonly { agentId: string; at: string }[];
}

export interface DynamicIslandAgentSource {
  id: string;
  name: string;
  avatarSeed: string;
  avatarHue: DynamicIslandAgentIdentity["avatarHue"];
  avatarColor?: DynamicIslandAgentIdentity["avatarColor"];
  avatarUrl: string | null;
  notifications: boolean;
  preview?: string;
  updatedAt?: string | null;
}

export interface DynamicIslandMessageSource {
  id: string;
  author: string;
  body: string;
  time: string;
  createdAt?: string;
}

export function selectDynamicIslandPresentation(
  presentations: readonly DynamicIslandPresentation[],
  attentionCount = presentations.reduce((total, presentation) => total + presentationAttentionCount(presentation), 0),
): DynamicIslandPresentation {
  const selected = presentations.reduce<DynamicIslandPresentation | undefined>(
    (current, presentation) =>
      !current || presentationPriority(presentation.mode) < presentationPriority(current.mode) ? presentation : current,
    undefined,
  );
  if (!selected) return { serverId: "local", mode: "idle" };
  if (selected.mode !== "approval" && selected.mode !== "question") return selected;
  return { ...selected, remainingCount: islandCount(attentionCount - 1) };
}

function islandCount(count: number): number {
  return Math.min(DYNAMIC_ISLAND_MAX_COUNT, Math.max(0, count));
}

export function countDynamicIslandAttention(input: DynamicIslandPresentationInput, text: DynamicIslandText): number {
  const visibleAgents = input.agents.filter((agent) => agent.notifications);
  return collectAttention(input, new Map(visibleAgents.map((agent) => [agent.id, agent])), text).length;
}

export function createDynamicIslandPresentation(
  input: DynamicIslandPresentationInput,
  text: DynamicIslandText,
): DynamicIslandPresentation {
  const visibleAgents = input.agents.filter((agent) => agent.notifications);
  const agentsById = new Map(visibleAgents.map((agent) => [agent.id, agent]));
  const attentionItems = collectAttention(input, agentsById, text).sort(
    (left, right) => presentationPriority(left.mode) - presentationPriority(right.mode),
  );
  const attention = attentionItems[0];

  if (attention?.mode === "approval") {
    return {
      serverId: input.serverId,
      mode: "approval",
      item: attention.item,
      remainingCount: islandCount(attentionItems.length - 1),
    };
  }
  if (attention?.mode === "takeover") return { serverId: input.serverId, mode: "takeover", item: attention.item };
  if (attention?.mode === "question") {
    return {
      serverId: input.serverId,
      mode: "question",
      item: attention.item,
      remainingCount: islandCount(attentionItems.length - 1),
    };
  }
  if (attention?.mode === "failed") return { serverId: input.serverId, mode: "failed", item: attention.item };

  const working = visibleAgents
    .filter((agent) => isAgentWorking(agent.id, input))
    .slice(0, 3)
    .map((agent) => ({
      agent: agentIdentity(agent),
      task: currentTask(agent.id, input, text),
      turnId: input.activeTurns[agent.id] ?? null,
    }));
  if (working.length > 0) return { serverId: input.serverId, mode: "working", working };

  const message = latestUnreadMessage(input, visibleAgents);
  if (message) {
    return {
      serverId: input.serverId,
      mode: "message",
      unreadCount: islandCount(
        visibleAgents.reduce((total, agent) => total + Math.max(0, input.unreadReplies[agent.id] ?? 0), 0),
      ),
      message,
    };
  }
  return { serverId: input.serverId, mode: "idle" };
}

export function createDynamicIslandBoard(
  input: DynamicIslandPresentationInput,
  text: DynamicIslandText,
  sources: DynamicIslandBoardSources,
): DynamicIslandBoard {
  const visibleAgents = input.agents.filter((agent) => agent.notifications);
  const agentsById = new Map(visibleAgents.map((agent) => [agent.id, agent]));
  const attention = collectAttention(input, agentsById, text).map(
    (candidate): DynamicIslandAttentionEntry => ({
      serverId: input.serverId,
      since: sources.attentionSince(dynamicIslandAttentionKey(candidate)),
      ...candidate,
    }),
  );
  const waiting = new Set(attention.map((entry) => entry.item.agent.id));
  const workingAgents = visibleAgents.filter((agent) => !waiting.has(agent.id) && isAgentWorking(agent.id, input));
  const working = workingAgents.map((agent) => ({
    serverId: input.serverId,
    agent: agentIdentity(agent),
    task: currentTask(agent.id, input, text),
    turnId: input.activeTurns[agent.id] ?? null,
    startedAt: workStartedAt(agent.id, input, sources),
    subagents: islandCount(input.subagents?.[agent.id] ?? 0),
    background: islandCount(input.backgroundWork?.[agent.id] ?? 0),
  }));
  const workingIds = new Set(workingAgents.map((agent) => agent.id));
  const idleAgents = visibleAgents.filter((agent) => !workingIds.has(agent.id) && !waiting.has(agent.id));
  const replies = unreadMessages(input, idleAgents).map((message) => ({
    serverId: input.serverId,
    ...message,
    unreadCount: islandCount(input.unreadReplies[message.agent.id] ?? 0),
  }));
  const finished = sources.finished.flatMap(({ agentId, at }) => {
    const agent = agentsById.get(agentId);
    return agent && !workingIds.has(agentId)
      ? [{ serverId: input.serverId, agent: agentIdentity(agent), finishedAt: at }]
      : [];
  });
  return { attention, working, replies, finished };
}

export function mergeDynamicIslandBoards(boards: readonly DynamicIslandBoard[]): DynamicIslandBoard {
  const attention = boards
    .flatMap((board) => board.attention)
    .sort(
      (left, right) =>
        timestamp(right.since) - timestamp(left.since) ||
        presentationPriority(left.mode) - presentationPriority(right.mode),
    );
  const replies = boards
    .flatMap((board) => board.replies)
    .sort((left, right) => timestamp(right.createdAt) - timestamp(left.createdAt));
  const finished = boards
    .flatMap((board) => board.finished)
    .sort((left, right) => timestamp(right.finishedAt) - timestamp(left.finishedAt));
  return {
    attention: attention.slice(0, DYNAMIC_ISLAND_BOARD_LIMIT),
    working: boards.flatMap((board) => board.working).slice(0, DYNAMIC_ISLAND_BOARD_LIMIT),
    replies: replies.slice(0, DYNAMIC_ISLAND_BOARD_LIMIT),
    finished: finished.slice(0, DYNAMIC_ISLAND_FINISHED_LIMIT),
  };
}

function workStartedAt(
  agentId: string,
  input: DynamicIslandPresentationInput,
  sources: DynamicIslandBoardSources,
): string {
  const workId = runningDelivery(input.queues[agentId])?.id ?? input.activeTurns[agentId];
  if (workId) return sources.workStart(agentId, workId);
  return input.backgroundSince?.[agentId] ?? sources.workStart(agentId, BACKGROUND_WORK_ID);
}

function dynamicIslandAttentionKey(candidate: AttentionCandidate): string {
  const id = candidate.mode === "failed" ? candidate.item.turnId : String(candidate.item.requestId);
  return `${candidate.mode}\u0000${candidate.item.agent.id}\u0000${id}`;
}

function timestamp(value: string | null): number {
  return value ? messageTimestamp(value) : 0;
}

function latestUnreadMessage(input: DynamicIslandPresentationInput, agents: readonly DynamicIslandAgentSource[]) {
  return unreadMessages(input, agents)[0];
}

function unreadMessages(input: DynamicIslandPresentationInput, agents: readonly DynamicIslandAgentSource[]) {
  return agents
    .filter((agent) => (input.unreadReplies[agent.id] ?? 0) > 0)
    .flatMap((agent) => {
      const message = [...(input.liveMessages[agent.id] ?? [])]
        .reverse()
        .find((candidate) => candidate.author === "agent");
      const messageId = message?.id ?? input.unreadMessageIds?.[agent.id];
      const text = message?.body.trim() || agent.preview?.trim();
      if (!messageId || !text) return [];
      const createdAt = message?.createdAt || agent.updatedAt || message?.time || new Date(0).toISOString();
      return [{ agent: agentIdentity(agent), messageId, text: truncate(text, 600), createdAt }];
    })
    .sort((left, right) => messageTimestamp(right.createdAt) - messageTimestamp(left.createdAt));
}

function messageTimestamp(value: string): number {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function isAgentWorking(agentId: string, input: DynamicIslandPresentationInput): boolean {
  return (
    Boolean(input.activeTurns[agentId]) ||
    Boolean(runningDelivery(input.queues[agentId])) ||
    (input.subagents?.[agentId] ?? 0) > 0 ||
    (input.backgroundWork?.[agentId] ?? 0) > 0
  );
}

function currentTask(agentId: string, input: DynamicIslandPresentationInput, text: DynamicIslandText): string {
  const delivery = runningDelivery(input.queues[agentId])?.text.trim();
  return truncate(
    delivery || (input.activeTurns[agentId] ? text.taskWorking : backgroundTask(agentId, input, text)),
    240,
  );
}

function backgroundTask(agentId: string, input: DynamicIslandPresentationInput, text: DynamicIslandText): string {
  const subagents = input.subagents?.[agentId] ?? 0;
  if (subagents > 0) return text.subagentsRunning(subagents);
  const background = input.backgroundWork?.[agentId] ?? 0;
  return background > 0 ? text.backgroundRunning(background) : text.taskWorking;
}

function runningDelivery(snapshot: QueueSnapshot | undefined) {
  return snapshot?.deliveries.find((delivery) => delivery.status === "starting" || delivery.status === "running");
}

function collectAttention(
  input: DynamicIslandPresentationInput,
  agentsById: Map<string, DynamicIslandAgentSource>,
  text: DynamicIslandText,
): AttentionCandidate[] {
  const items: AttentionCandidate[] = [];
  for (const [agentId, approval] of Object.entries(input.pendingApprovals)) {
    const agent = agentsById.get(agentId);
    if (!agent || !approval) continue;
    items.push({
      mode: "approval",
      item: {
        requestId: approval.requestId,
        agent: agentIdentity(agent),
        title: approvalTitle(approval, text),
        detail: truncateNullable(approval.reason ?? approval.command),
        truncated:
          ("truncated" in approval && approval.truncated === true) ||
          [approval.command, approval.cwd, approval.reason, approval.grantRoot].some(
            (value) => value !== null && value.length > 600,
          ) ||
          Boolean(
            approval.permissions &&
              (approval.permissions.fileSystem.read.length > 3 ||
                approval.permissions.fileSystem.write.length > 3 ||
                [...approval.permissions.fileSystem.read, ...approval.permissions.fileSystem.write].some(
                  (path) => path.length > 600,
                )),
          ),
        approval: {
          kind: approval.kind,
          command: truncateNullable(approval.command),
          cwd: truncateNullable(approval.cwd),
          reason: truncateNullable(approval.reason),
          grantRoot: truncateNullable(approval.grantRoot),
          permissions: approval.permissions
            ? {
                fileSystem: {
                  read: approval.permissions.fileSystem.read.slice(0, 3).map((path) => truncate(path, 600)),
                  write: approval.permissions.fileSystem.write.slice(0, 3).map((path) => truncate(path, 600)),
                },
                network: approval.permissions.network,
              }
            : null,
        },
      },
    });
  }
  for (const [agentId, event] of Object.entries(input.pendingPrompts)) {
    const agent = agentsById.get(agentId);
    if (!agent || !event) continue;
    if (event.type === "prompt") {
      const questions = normalizeQuestions(event.questions, text);
      const question = questions[0];
      items.push({
        mode: "question",
        item: {
          requestId: event.requestId,
          agent: agentIdentity(agent),
          title: truncate(question?.header || text.questionHeader, 180),
          detail: truncateNullable(question?.question),
          questions,
        },
      });
      continue;
    }
    items.push({
      mode: "takeover",
      item: {
        requestId: event.request.requestId,
        agent: agentIdentity(agent),
        title: text.takeoverTitle,
        detail: text.takeoverDetail,
      },
    });
  }
  for (const [agentId, turnId] of Object.entries(input.failedTurns)) {
    const agent = agentsById.get(agentId);
    if (!agent || !turnId) continue;
    const delivery = input.queues[agentId]?.deliveries.find(
      (candidate) => candidate.status === "failed" && candidate.turnId === turnId,
    );
    items.push({
      mode: "failed",
      item: {
        turnId,
        agent: agentIdentity(agent),
        title: text.failureTitle,
        detail: failureDetail(delivery?.error, text),
      },
    });
  }
  return items;
}

function failureDetail(error: string | null | undefined, text: DynamicIslandText): string {
  return truncate(text.errorMessage(error, text.failureDetail), 600);
}

function truncate(value: string, length: number): string {
  return value.slice(0, length);
}

function normalizeQuestions(questions: PromptEvent["questions"], text: DynamicIslandText): DynamicIslandQuestionItem[] {
  return questions.slice(0, INPUT_LIMITS.promptQuestions).map((question, questionIndex) => ({
    id: normalizeTechnical(question.id, `question-${questionIndex + 1}`, INPUT_LIMITS.identifier),
    header: normalizeRequired(question.header, text.questionHeader, INPUT_LIMITS.promptHeader),
    question: normalizeRequired(question.question, text.questionText, INPUT_LIMITS.promptQuestion),
    ...questionDetail(question.detail),
    isSecret: question.isSecret,
    options:
      question.options?.slice(0, INPUT_LIMITS.promptOptions).map((option, optionIndex) => {
        const fallback = `Option ${optionIndex + 1}`;
        const label = normalizeTechnical(option.label, fallback, INPUT_LIMITS.promptOptionLabel);
        const displayLabel = normalizeRequired(
          option.label,
          text.optionFallback(optionIndex + 1),
          INPUT_LIMITS.promptOptionLabel,
        );
        return {
          label,
          description: normalizeRequired(option.description, displayLabel, INPUT_LIMITS.promptOptionDescription),
        };
      }) ?? null,
  }));
}

function questionDetail(detail: string | undefined): { detail?: string } {
  const text = detail?.trim();
  return text ? { detail: truncate(text, INPUT_LIMITS.promptQuestion) } : {};
}

function normalizeTechnical(value: string, fallback: string, length: number): string {
  return truncate(value || fallback, length);
}

function normalizeRequired(value: string, fallback: string, length: number): string {
  return truncate(value.trim() || fallback, length);
}

function truncateNullable(value: string | null | undefined): string | null {
  if (!value) return null;
  return truncate(value, 600);
}

function approvalTitle(approval: AgentApproval, text: DynamicIslandText) {
  if (approval.kind === "command") return text.approvalCommand;
  if (approval.kind === "file-change") return text.approvalFileChange;
  return text.approvalPermissions;
}

export function presentationPriority(mode: DynamicIslandPresentation["mode"]): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  if (mode === "question") return 0;
  if (mode === "approval") return 1;
  if (mode === "takeover") return 2;
  if (mode === "failed") return 3;
  if (mode === "working") return 4;
  if (mode === "message") return 5;
  return 6;
}

function presentationAttentionCount(presentation: DynamicIslandPresentation): number {
  if (presentation.mode === "approval" || presentation.mode === "question") return 1 + presentation.remainingCount;
  if (presentation.mode === "takeover" || presentation.mode === "failed") return 1;
  return 0;
}

function agentIdentity(agent: DynamicIslandAgentSource): DynamicIslandAgentIdentity {
  return {
    id: agent.id,
    name: agent.name,
    avatarSeed: agent.avatarSeed,
    avatarHue: agent.avatarHue,
    avatarColor: agent.avatarColor ?? null,
    avatarUrl: agent.avatarUrl,
  };
}
