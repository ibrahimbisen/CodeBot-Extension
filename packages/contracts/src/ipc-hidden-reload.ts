import { isIdentifier } from "./ipc-bounded-values";
import { isDynamicRecord, isNumber } from "./runtime-values";

const HIDDEN_RELOAD_BLOCKERS = [
  "workspace",
  "page",
  "dialog",
  "input",
  "draft",
  "edit",
  "upload",
  "sending",
  "working",
  "voice",
  "scroll",
  "side-panel",
  "remote-desktop",
  "dock",
  "island",
] as const;

export type HiddenReloadBlocker = (typeof HIDDEN_RELOAD_BLOCKERS)[number];

export interface HiddenReloadRequest {
  requestId: string;
}

export interface HiddenReloadAnswer {
  requestId: string;
  blockers: HiddenReloadBlocker[];
  memoryMb: number;
}

function isHiddenReloadBlocker(value: unknown): value is HiddenReloadBlocker {
  return HIDDEN_RELOAD_BLOCKERS.some((blocker) => blocker === value);
}

export function isHiddenReloadRequest(value: unknown): value is HiddenReloadRequest {
  return isDynamicRecord(value) && isIdentifier(value.requestId);
}

export function isHiddenReloadAnswer(value: unknown): value is HiddenReloadAnswer {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.requestId) &&
    Array.isArray(value.blockers) &&
    value.blockers.length <= HIDDEN_RELOAD_BLOCKERS.length &&
    value.blockers.every(isHiddenReloadBlocker) &&
    isNumber(value.memoryMb) &&
    Number.isFinite(value.memoryMb) &&
    value.memoryMb >= 0
  );
}
