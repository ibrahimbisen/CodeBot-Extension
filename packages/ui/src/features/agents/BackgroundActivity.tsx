import type { AgentBackgroundProcess, BackgroundProcess, ConversationSubagent } from "@codebot/contracts/ipc";
import { Badge, Bot, Button, ChevronRight, Popover, Server, SquareTerminal, TriangleAlert } from "@codebot/ui";
import {
  createClock,
  StepGlyph,
  SUBAGENT_STATE_LABEL,
  SubagentStatus,
  timeOf,
  useDuration,
} from "@codebot/ui/features/conversation/Subagents";
import { useText } from "@codebot/ui/text";
import type { JSX } from "@solidjs/web";
import { createSignal, createUniqueId, For, type ParentProps, Show } from "solid-js";
import { RunningSubagents } from "./RunningSubagents";

const SUBAGENT_STEP_PREVIEW = 6;
const GENERAL_AGENT_TYPE = "general-purpose";

export interface BackgroundActivityProps {
  subagents: readonly ConversationSubagent[];
  processes: readonly AgentBackgroundProcess[];
  programs?: readonly BackgroundProcess[] | undefined;
}

type Timed = Pick<ConversationSubagent, "startedAt" | "endedAt">;

function elapsed(item: Timed, now: number): number {
  return timeOf(item.endedAt, now) - timeOf(item.startedAt, now);
}

function runningCount(items: readonly { status: string }[]): number {
  return items.filter((item) => item.status === "running").length;
}

export function BackgroundActivityPanel(props: BackgroundActivityProps) {
  const { t } = useText();
  const programs = () => props.programs ?? [];
  const now = createClock(() => runningCount(props.subagents) + runningCount(props.processes) + programs().length > 0);
  const finishedProcesses = () => props.processes.some((process) => process.status !== "running");
  return (
    <div class="background-activity">
      <Show
        when={props.subagents.length + props.processes.length + programs().length > 0}
        fallback={
          <div class="background-activity-empty" role="status">
            <span class="background-activity-empty-mark" aria-hidden="true">
              <Bot />
            </span>
            <p class="background-activity-empty-title">{t("agent.background.emptyTitle")}</p>
            <p class="background-activity-empty-body">{t("agent.background.emptyBody")}</p>
          </div>
        }
      >
        <div class="background-activity-sections">
          <Show when={props.subagents.length > 0}>
            <ActivitySection
              title={t("agent.background.subagents")}
              running={runningCount(props.subagents)}
              icon={<Bot aria-hidden="true" />}
            >
              <For each={props.subagents} keyed={(subagent) => subagent.id}>
                {(subagent) => <SubagentItem subagent={subagent()} now={now()} />}
              </For>
            </ActivitySection>
          </Show>
          <Show when={props.processes.length > 0}>
            <ActivitySection
              title={t("agent.background.processes")}
              running={runningCount(props.processes)}
              icon={<SquareTerminal aria-hidden="true" />}
            >
              <For each={props.processes} keyed={(process) => process.id}>
                {(process) => <ProcessItem process={process()} now={now()} />}
              </For>
            </ActivitySection>
          </Show>
          <Show when={programs().length > 0}>
            <ActivitySection
              title={t("agent.background.programs")}
              running={programs().length}
              icon={<Server aria-hidden="true" />}
            >
              <For each={programs()} keyed={(program) => program.id}>
                {(program) => <ProgramItem program={program()} now={now()} />}
              </For>
            </ActivitySection>
          </Show>
        </div>
        <Show when={finishedProcesses()}>
          <p class="background-activity-note">{t("agent.background.kept")}</p>
        </Show>
      </Show>
    </div>
  );
}

function ActivitySection(props: ParentProps<{ title: string; running: number; icon: JSX.Element }>) {
  const { t } = useText();
  const headingId = createUniqueId();
  return (
    <section class="background-activity-section" aria-labelledby={headingId}>
      <h3 class="background-activity-heading" id={headingId}>
        {props.icon}
        <span>{props.title}</span>
        <Show when={props.running > 0}>
          <Badge variant="info-light" class="background-activity-count">
            {t("agent.background.running", { count: props.running })}
          </Badge>
        </Show>
      </h3>
      <ul class="background-activity-list">{props.children}</ul>
    </section>
  );
}

function ActivityItem(
  props: ParentProps<{
    status: ConversationSubagent["status"];
    title: string;
    detail: string;
    mono?: boolean;
    time: string;
  }>,
) {
  const { t } = useText();
  const [open, setOpen] = createSignal(false);
  const detailsId = createUniqueId();
  const state = () => t(SUBAGENT_STATE_LABEL[props.status]).toLocaleLowerCase();
  return (
    <li class="background-activity-item" data-open={open() ? "" : undefined}>
      <Button
        type="button"
        variant="ghost"
        class="background-activity-row"
        aria-expanded={open() ? "true" : "false"}
        aria-controls={open() ? detailsId : undefined}
        aria-label={t("agent.background.details", { title: props.title, state: state() })}
        onClick={() => setOpen(!open())}
      >
        <SubagentStatus status={props.status} />
        <span class="background-activity-row-copy">
          <span class="background-activity-row-title" dir="auto">
            {props.title}
          </span>
          <Show when={props.detail}>
            <span
              class={["background-activity-row-detail", { "background-activity-mono": props.mono === true }]}
              dir={props.mono ? "ltr" : "auto"}
            >
              {props.detail}
            </span>
          </Show>
        </span>
        <span class="background-activity-time">{props.time}</span>
        <ChevronRight class="background-activity-chevron" aria-hidden="true" />
      </Button>
      <Show when={open()}>
        <div class="background-activity-details" id={detailsId}>
          {props.children}
        </div>
      </Show>
    </li>
  );
}

function DetailBlock(props: ParentProps<{ label: string }>) {
  return (
    <div class="background-activity-block">
      <span class="background-activity-label">{props.label}</span>
      {props.children}
    </div>
  );
}

function SubagentItem(props: { subagent: ConversationSubagent; now: number }) {
  const { t } = useText();
  const duration = useDuration();
  const lastText = () => props.subagent.steps.findLast((step) => step.kind === "text")?.text ?? "";
  const kind = () => (props.subagent.agentType === GENERAL_AGENT_TYPE ? null : props.subagent.agentType);
  const detail = () => {
    if (props.subagent.status === "failed") return props.subagent.error ?? "";
    const last = props.subagent.steps.at(-1)?.text ?? "";
    return [kind(), last].filter(Boolean).join(" · ");
  };
  const steps = () => props.subagent.steps.slice(-SUBAGENT_STEP_PREVIEW);
  return (
    <ActivityItem
      status={props.subagent.status}
      title={props.subagent.title || props.subagent.agentType || props.subagent.id}
      detail={detail()}
      time={duration(elapsed(props.subagent, props.now))}
    >
      <Show when={props.subagent.prompt}>
        {(prompt) => (
          <DetailBlock label={t("agent.background.task")}>
            <p class="background-activity-text background-activity-clamp" dir="auto">
              {prompt()}
            </p>
          </DetailBlock>
        )}
      </Show>
      <Show when={props.subagent.status !== "running" && lastText()}>
        {(text) => (
          <DetailBlock label={t("agent.background.result")}>
            <p class="background-activity-text" dir="auto">
              {text()}
            </p>
          </DetailBlock>
        )}
      </Show>
      <Show when={props.subagent.status === "running" && steps().length > 0}>
        <DetailBlock label={t("agent.background.lastMessage")}>
          <ol class="background-activity-steps">
            <For each={steps()} keyed={(step) => step.id}>
              {(step) => (
                <li class="background-activity-step">
                  <StepGlyph kind={step().kind} class="background-activity-step-glyph" />
                  <span dir={step().kind === "command" ? "ltr" : "auto"}>{step().text}</span>
                </li>
              )}
            </For>
          </ol>
        </DetailBlock>
      </Show>
      <Show when={props.subagent.error}>
        {(error) => (
          <p class="background-activity-error">
            <TriangleAlert aria-hidden="true" />
            {error()}
          </p>
        )}
      </Show>
    </ActivityItem>
  );
}

function ProcessItem(props: { process: AgentBackgroundProcess; now: number }) {
  const { t } = useText();
  const duration = useDuration();
  const exitCode = () =>
    props.process.exitCode === null ? null : t("agent.background.exitCode", { code: props.process.exitCode });
  const title = () => props.process.title || props.process.command || props.process.id;
  const detail = () => {
    const command = props.process.command && props.process.command !== title() ? props.process.command : "";
    return [command, exitCode()].filter(Boolean).join(" · ");
  };
  return (
    <ActivityItem
      status={props.process.status}
      title={title()}
      detail={detail()}
      mono={Boolean(props.process.command && props.process.command !== title())}
      time={duration(elapsed(props.process, props.now))}
    >
      <Show when={props.process.command}>
        {(command) => (
          <DetailBlock label={t("agent.background.command")}>
            <pre class="background-activity-code">{command()}</pre>
          </DetailBlock>
        )}
      </Show>
      <Show when={props.process.summary}>
        {(summary) => (
          <DetailBlock label={t("agent.background.result")}>
            <p class="background-activity-text" dir="auto">
              {summary()}
            </p>
          </DetailBlock>
        )}
      </Show>
      <Show when={props.process.status !== "running"}>
        <DetailBlock label={t("agent.background.output")}>
          <Show
            when={props.process.output}
            fallback={
              <p class="background-activity-text background-activity-muted">{t("agent.background.noOutput")}</p>
            }
          >
            {(output) => <pre class="background-activity-code background-activity-output">{output()}</pre>}
          </Show>
        </DetailBlock>
      </Show>
    </ActivityItem>
  );
}

function ProgramItem(props: { program: BackgroundProcess; now: number }) {
  const { t, format } = useText();
  const duration = useDuration();
  const ports = () =>
    props.program.ports.length > 0
      ? t("settings.backgroundProcesses.ports", {
          count: props.program.ports.length,
          ports: format.list(props.program.ports.map(String)),
        })
      : "";
  const pid = () => t("agent.background.pid", { pid: props.program.pid });
  return (
    <ActivityItem
      status="running"
      title={props.program.command}
      detail={[ports(), pid()].filter(Boolean).join(" · ")}
      time={duration(props.now - props.program.startedAt)}
    >
      <DetailBlock label={t("agent.background.command")}>
        <pre class="background-activity-code">{props.program.command}</pre>
      </DetailBlock>
      <p class="background-activity-text background-activity-muted">{t("agent.background.programNote")}</p>
    </ActivityItem>
  );
}

export interface BackgroundActivityButtonProps {
  subagents: number | undefined;
  processes: number;
  children: JSX.Element;
}

export function BackgroundActivityButton(props: BackgroundActivityButtonProps) {
  const { t } = useText();
  return (
    <Popover.Root placement="bottom-start" gutter={6}>
      <Popover.Trigger
        class="background-activity-trigger no-drag"
        aria-label={t("agent.background.open")}
        title={t("agent.background.open")}
      >
        <RunningSubagents count={props.subagents} processes={props.processes} />
      </Popover.Trigger>
      <BackgroundActivitySurface>{props.children}</BackgroundActivitySurface>
    </Popover.Root>
  );
}

export interface BackgroundActivityPopoverProps {
  open: boolean;
  anchor: HTMLElement | undefined;
  onClose: () => void;
  children: JSX.Element;
}

export function BackgroundActivityPopover(props: BackgroundActivityPopoverProps) {
  return (
    <Popover.Root
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      anchorRef={() => props.anchor}
      placement="right-start"
      gutter={10}
    >
      <BackgroundActivitySurface>{props.children}</BackgroundActivitySurface>
    </Popover.Root>
  );
}

function BackgroundActivitySurface(props: { children: JSX.Element }) {
  const { t } = useText();
  return (
    <Popover.Portal>
      <Popover.Content class="ui-popover-menu-surface background-activity-popover">
        <Popover.Title class="background-activity-title">{t("agent.background.title")}</Popover.Title>
        {props.children}
      </Popover.Content>
    </Popover.Portal>
  );
}
