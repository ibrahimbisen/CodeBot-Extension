export const LIVE_PAGE_SCHEME = "codebot-live";
export const LIVE_PAGE_SEED_CHANNEL = "codebot-live-page:seed";
export const LIVE_PAGE_LINK_CHANNEL = "codebot-live-page:link";
export const LIVE_PAGE_MESSAGE_CHANNEL = "codebot-live-page:message";
export const LIVE_PAGE_MESSAGE_LIMIT = 48_000_000;
export const LIVE_PAGE_LINK_LIMIT = 2048;

export const LIVE_PAGE_MESSAGE_TYPES = ["storage", "local", "idle", "ready", "save", "error", "too-large"] as const;
export type LivePageMessageType = (typeof LIVE_PAGE_MESSAGE_TYPES)[number];

export type LivePageSeed = { kind: "app"; storage: string; local: string; restore: string | null } | { kind: "doc" };

export interface LivePageMessage {
  type: LivePageMessageType;
  text: string;
}

export function parseLivePageSeed(value: unknown): LivePageSeed | null {
  if (typeof value !== "object" || value === null || !("kind" in value)) return null;
  if (value.kind === "doc") return { kind: "doc" };
  if (value.kind !== "app" || !("storage" in value) || !("local" in value) || !("restore" in value)) return null;
  if (typeof value.storage !== "string" || typeof value.local !== "string") return null;
  if (value.restore !== null && typeof value.restore !== "string") return null;
  return { kind: "app", storage: value.storage, local: value.local, restore: value.restore };
}

export function parseLivePageMessage(value: unknown): LivePageMessage | null {
  if (typeof value !== "object" || value === null || !("type" in value) || !("text" in value)) return null;
  const type = LIVE_PAGE_MESSAGE_TYPES.find((known) => known === value.type);
  if (type === undefined || typeof value.text !== "string" || value.text.length > LIVE_PAGE_MESSAGE_LIMIT) return null;
  return { type, text: value.text };
}
