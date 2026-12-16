import { isBoolean, isDynamicRecord, isNumber, isString } from "./runtime-values";

export interface LivePage {
  path: string;
  fileId: string;
  name: string;
  ownerId: string;
  ownerName: string;
  mine: boolean;
  canEdit: boolean;
  modifiedAt: number;
  version: string;
}

export interface LivePagesList {
  pages: LivePage[];
  complete: boolean;
}

export const LIVE_PAGE_PHASES = [
  "loading",
  "live",
  "saving",
  "saved",
  "updating",
  "update-waiting",
  "read-only",
  "unreadable",
  "unknown-format",
  "offline",
  "offline-changes",
  "missing",
  "too-large",
  "crashed",
  "signed-out",
  "failed",
] as const;
export type LivePagePhase = (typeof LIVE_PAGE_PHASES)[number];

export interface LivePageState {
  path: string;
  name: string;
  kind: "app" | "doc" | null;
  phase: LivePagePhase;
  canEdit: boolean;
}

export interface LivePageOpenInput {
  path: string;
}

export interface LivePagePreviewInput {
  path: string;
  fileId: string;
  version: string;
  /** The user asked again: a failed preview is drawn again now, not after its pause. */
  retry?: boolean;
}

export const LIVE_PAGE_PREVIEW_LINE_KINDS = ["heading", "text", "item"] as const;
export type LivePagePreviewLineKind = (typeof LIVE_PAGE_PREVIEW_LINE_KINDS)[number];

export interface LivePagePreviewLine {
  kind: LivePagePreviewLineKind;
  text: string;
}

export const LIVE_PAGE_PREVIEW_PROBLEMS = ["offline", "signed-out", "missing", "too-large", "failed"] as const;
export type LivePagePreviewProblem = (typeof LIVE_PAGE_PREVIEW_PROBLEMS)[number];

export type LivePagePreview =
  | { kind: "image"; url: string }
  | { kind: "text"; lines: LivePagePreviewLine[] }
  | { kind: "none" }
  | { kind: "unavailable"; reason: LivePagePreviewProblem };

export const LIVE_PAGE_PREVIEW_URL_PREFIX = "data:image/jpeg;base64,";
export const LIVE_PAGE_PREVIEW_URL_LIMIT = 250_000;
export const LIVE_PAGE_PREVIEW_LINE_LIMIT = 14;
export const LIVE_PAGE_PREVIEW_TEXT_LIMIT = 160;

export interface LivePageBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LivePagePlacement {
  bounds: LivePageBounds | null;
}

/** The folders file of the Cloud Sync account: its JSON text and ETag, or nulls when there is none yet. */
export interface LivePageFoldersFile {
  text: string | null;
  etag: string | null;
}

/** A new text of the folders file. `etag` is the one it replaces (null for a new file). */
export interface LivePageFoldersSave {
  text: string;
  etag: string | null;
}

export const LIVE_PAGE_FOLDERS_MAX_BYTES = 512 * 1024;

export function parseLivePageFoldersFile(value: unknown): LivePageFoldersFile | null {
  if (!isDynamicRecord(value)) return null;
  const { text, etag } = value;
  if ((text !== null && !isString(text)) || (etag !== null && !isString(etag))) return null;
  return { text, etag };
}

function parseLivePage(value: unknown): LivePage | null {
  if (
    !isDynamicRecord(value) ||
    !isString(value.path) ||
    !isString(value.fileId) ||
    !isString(value.name) ||
    !isString(value.ownerId) ||
    !isString(value.ownerName) ||
    !isBoolean(value.mine) ||
    !isBoolean(value.canEdit) ||
    !isNumber(value.modifiedAt) ||
    !isString(value.version)
  ) {
    return null;
  }
  return {
    path: value.path,
    fileId: value.fileId,
    name: value.name,
    ownerId: value.ownerId,
    ownerName: value.ownerName,
    mine: value.mine,
    canEdit: value.canEdit,
    modifiedAt: value.modifiedAt,
    version: value.version,
  };
}

export function parseLivePagesList(value: unknown): LivePagesList | null {
  if (!isDynamicRecord(value) || !Array.isArray(value.pages) || !isBoolean(value.complete)) return null;
  const pages: LivePage[] = [];
  for (const item of value.pages) {
    const page = parseLivePage(item);
    if (!page) return null;
    pages.push(page);
  }
  return { pages, complete: value.complete };
}

export function parseLivePageState(value: unknown): LivePageState | null {
  if (!isDynamicRecord(value) || !isString(value.path) || !isString(value.name) || !isBoolean(value.canEdit)) {
    return null;
  }
  const kind = value.kind;
  const phase = LIVE_PAGE_PHASES.find((known) => known === value.phase);
  if ((kind !== "app" && kind !== "doc" && kind !== null) || phase === undefined) return null;
  return { path: value.path, name: value.name, kind, phase, canEdit: value.canEdit };
}

function parseLivePagePreviewLine(value: unknown): LivePagePreviewLine | null {
  if (!isDynamicRecord(value) || !isString(value.text) || value.text.length > LIVE_PAGE_PREVIEW_TEXT_LIMIT) return null;
  const kind = LIVE_PAGE_PREVIEW_LINE_KINDS.find((known) => known === value.kind);
  return kind === undefined ? null : { kind, text: value.text };
}

export function parseLivePagePreview(value: unknown): LivePagePreview | null {
  if (!isDynamicRecord(value)) return null;
  if (value.kind === "none") return { kind: "none" };
  if (value.kind === "unavailable") {
    const reason = LIVE_PAGE_PREVIEW_PROBLEMS.find((known) => known === value.reason);
    return reason === undefined ? null : { kind: "unavailable", reason };
  }
  if (value.kind === "image") {
    const { url } = value;
    if (!isString(url) || url.length > LIVE_PAGE_PREVIEW_URL_LIMIT || !url.startsWith(LIVE_PAGE_PREVIEW_URL_PREFIX))
      return null;
    return { kind: "image", url };
  }
  if (value.kind !== "text" || !Array.isArray(value.lines) || value.lines.length > LIVE_PAGE_PREVIEW_LINE_LIMIT)
    return null;
  const lines: LivePagePreviewLine[] = [];
  for (const item of value.lines) {
    const line = parseLivePagePreviewLine(item);
    if (!line) return null;
    lines.push(line);
  }
  return { kind: "text", lines };
}
