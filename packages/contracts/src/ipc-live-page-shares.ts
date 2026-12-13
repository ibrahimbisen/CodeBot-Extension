import { isBoolean, isDynamicRecord, isString } from "./runtime-values";

export type LivePageShareTarget = "user" | "group";
export type LivePageShareKind = LivePageShareTarget | "link" | "email" | "other";

export interface LivePagePerson {
  target: LivePageShareTarget;
  id: string;
  label: string;
}

export interface LivePageShare {
  id: string;
  kind: LivePageShareKind;
  withId: string;
  label: string;
  canEdit: boolean;
  canChange: boolean;
}

export interface LivePageSharesInput {
  path: string;
}

export interface LivePagePeopleInput {
  path: string;
  query: string;
}

export interface LivePageShareAddInput {
  path: string;
  target: LivePageShareTarget;
  id: string;
  canEdit: boolean;
}

export interface LivePageShareChangeInput {
  path: string;
  shareId: string;
  canEdit: boolean;
}

export interface LivePageShareRemoveInput {
  path: string;
  shareId: string;
}

function parseKind(value: unknown): LivePageShareKind | null {
  return value === "user" || value === "group" || value === "link" || value === "email" || value === "other"
    ? value
    : null;
}

export function parseLivePagePeople(value: unknown): LivePagePerson[] | null {
  if (!Array.isArray(value)) return null;
  const people: LivePagePerson[] = [];
  for (const item of value) {
    if (!isDynamicRecord(item) || !isString(item.id) || !isString(item.label)) return null;
    if (item.target !== "user" && item.target !== "group") return null;
    people.push({ target: item.target, id: item.id, label: item.label });
  }
  return people;
}

export function parseLivePageShares(value: unknown): LivePageShare[] | null {
  if (!Array.isArray(value)) return null;
  const shares: LivePageShare[] = [];
  for (const item of value) {
    if (!isDynamicRecord(item)) return null;
    const kind = parseKind(item.kind);
    if (
      kind === null ||
      !isString(item.id) ||
      !isString(item.withId) ||
      !isString(item.label) ||
      !isBoolean(item.canEdit) ||
      !isBoolean(item.canChange)
    ) {
      return null;
    }
    shares.push({
      id: item.id,
      kind,
      withId: item.withId,
      label: item.label,
      canEdit: item.canEdit,
      canChange: item.canChange,
    });
  }
  return shares;
}
