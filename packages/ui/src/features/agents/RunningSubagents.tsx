import type { AppTranslate } from "@codebot/i18n";
import { Bot, SquareTerminal } from "@codebot/ui";
import { Show } from "solid-js";
import { useText } from "../../text";

export function runningSubagentsLabel(count: number, t: AppTranslate): string {
  return count > 0 ? t("sidebar.state.subagents", { count }) : t("sidebar.state.subagentsUnknown");
}

export function backgroundActivityLabel(subagents: number | undefined, processes: number, t: AppTranslate): string {
  return [
    subagents === undefined ? "" : runningSubagentsLabel(subagents, t),
    processes > 0 ? t("sidebar.state.processes", { count: processes }) : "",
  ]
    .filter(Boolean)
    .join(". ");
}

export function RunningSubagents(props: {
  count: number | undefined;
  processes?: number | undefined;
  ref?: ((element: HTMLSpanElement) => void) | undefined;
}) {
  const { t } = useText();
  const processes = () => props.processes ?? 0;
  const label = () => backgroundActivityLabel(props.count, processes(), t);
  return (
    <span ref={props.ref} class="running-subagents" role="img" aria-label={label()} title={label()}>
      <Show when={props.count !== undefined}>
        <Bot aria-hidden="true" />
        <Show when={(props.count ?? 0) > 0}>
          <span aria-hidden="true">{props.count}</span>
        </Show>
      </Show>
      <Show when={processes() > 0}>
        <SquareTerminal aria-hidden="true" />
        <span aria-hidden="true">{processes()}</span>
      </Show>
    </span>
  );
}
