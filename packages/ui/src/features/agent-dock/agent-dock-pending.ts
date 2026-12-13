import type { AgentMessage } from "../../data";

export interface AgentDockPendingMessage {
  key: number;
  text: string;
  messageId: string | null;
  after: string | null;
}

export function isOwnDockMessage(message: AgentMessage): boolean {
  return message.author === "you" && !message.senderMember;
}

export function pendingMessageDelivered(pending: AgentDockPendingMessage, messages: readonly AgentMessage[]): boolean {
  if (pending.messageId !== null && messages.some((message) => message.id === pending.messageId)) return true;
  const start = pending.after === null ? 0 : messages.findIndex((message) => message.id === pending.after) + 1;
  return messages.slice(start).some((message) => isOwnDockMessage(message) && message.body.trim() === pending.text);
}
