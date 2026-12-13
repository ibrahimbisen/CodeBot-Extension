import { integerInRange, isBoundedString } from "./ipc-bounded-values";
import { isDynamicRecord, isString } from "./runtime-values";

export const TERMINAL_LIMITS = {
  id: 200,
  text: 4_096,
  minSize: 2,
  maxSize: 1_000,
} as const;

export interface TerminalSize {
  cols: number;
  rows: number;
}

export interface OpenTerminalInput extends TerminalSize {
  cwd: string | null;
}

export interface TerminalSession {
  id: string;
  shell: string;
  cwd: string;
}

export interface TerminalSessionRef {
  id: string;
}

export interface WriteTerminalInput extends TerminalSessionRef {
  data: string;
}

export interface ResizeTerminalInput extends TerminalSessionRef, TerminalSize {}

export interface TerminalData extends TerminalSessionRef {
  data: string;
}

export interface TerminalExit extends TerminalSessionRef {
  code: number | null;
}

function isTerminalId(value: unknown): value is string {
  return isBoundedString(value, TERMINAL_LIMITS.id) && value.length > 0;
}

export function isTerminalSession(value: unknown): value is TerminalSession {
  return (
    isDynamicRecord(value) &&
    isTerminalId(value.id) &&
    isBoundedString(value.shell, TERMINAL_LIMITS.text) &&
    isBoundedString(value.cwd, TERMINAL_LIMITS.text)
  );
}

export function isTerminalData(value: unknown): value is TerminalData {
  return isDynamicRecord(value) && isTerminalId(value.id) && isString(value.data);
}

export function isTerminalExit(value: unknown): value is TerminalExit {
  return (
    isDynamicRecord(value) &&
    isTerminalId(value.id) &&
    (value.code === null || integerInRange(value.code, -2_147_483_648, 4_294_967_295))
  );
}

function isTerminalDimension(value: unknown): value is number {
  return integerInRange(value, TERMINAL_LIMITS.minSize, TERMINAL_LIMITS.maxSize);
}

export function isTerminalSessionRef(value: unknown): value is TerminalSessionRef {
  return isDynamicRecord(value) && isTerminalId(value.id);
}

export function isOpenTerminalInput(value: unknown): value is OpenTerminalInput {
  return (
    isDynamicRecord(value) &&
    (value.cwd === null || isBoundedString(value.cwd, TERMINAL_LIMITS.text)) &&
    isTerminalDimension(value.cols) &&
    isTerminalDimension(value.rows)
  );
}

export function isWriteTerminalInput(value: unknown): value is WriteTerminalInput {
  return isDynamicRecord(value) && isTerminalId(value.id) && isString(value.data);
}

export function isResizeTerminalInput(value: unknown): value is ResizeTerminalInput {
  return (
    isDynamicRecord(value) &&
    isTerminalId(value.id) &&
    isTerminalDimension(value.cols) &&
    isTerminalDimension(value.rows)
  );
}
