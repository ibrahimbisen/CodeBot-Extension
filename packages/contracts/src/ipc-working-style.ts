import { isNullableBoundedString } from "./ipc-bounded-values";
import { isDynamicRecord } from "./runtime-values";

export const WORKING_STYLE_LIMIT = 8_000;

export const DEFAULT_WORKING_STYLE =
  "I am the CEO and you are the manager. I want to be able to talk to you at any time, and I cannot reach you while you work through a long task yourself. So when I give you a task, please hand it to a background subagent, with a separate one for each independent part so that they run side by side. Brief each one fully, because it does not see our chat. Tell me in one line what you handed out, then end your turn so that the chat is free. When the work comes back, check it and report it to me. Answer questions and quick status requests directly. Approvals still come to me through you, so bring me a decision or a risky step instead of letting a subagent decide it. If you are the subagent, do the work yourself and do not pass it on.";

export interface WorkingStyleSettings {
  style: string | null;
}

export function isWorkingStyleSettings(value: unknown): value is WorkingStyleSettings {
  return isDynamicRecord(value) && isNullableBoundedString(value.style, WORKING_STYLE_LIMIT);
}

export function effectiveWorkingStyle(style: string | null | undefined): string {
  return (style ?? DEFAULT_WORKING_STYLE).trim();
}
