import { createTranslate, type Translate } from "./message";
import { source as en } from "./messages/en/source";
import { createSourceMatcher } from "./source-matcher";

export type SourceMessages = typeof en;

export const sourceText: Translate<SourceMessages> = createTranslate({ source: en, locale: "en" });

const matcher = createSourceMatcher(en);

export function sourceTextValues(text: string, key: keyof SourceMessages): Readonly<Record<string, string>> | null {
  return matcher.values(text, key);
}

export function matchingSourceKeys(text: string): readonly string[] {
  return matcher.matchingKeys(text);
}

const templates: Readonly<Record<string, string | Readonly<Record<string, string>>>> = en;

export function isFixedSourceText(text: string): boolean {
  return matchingSourceKeys(text).some((key) => templates[key] === text);
}
