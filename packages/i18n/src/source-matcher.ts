import type { Message, MessageCatalog } from "./message";

export interface SourceMatcher {
  matchingKeys: (text: string) => readonly string[];
  values: (text: string, key: string) => Readonly<Record<string, string>> | null;
}

interface Template {
  readonly key: string;
  readonly pattern: RegExp;
  readonly names: readonly string[];
}

const BUCKET_LENGTH = 4;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function forms(message: Message): readonly string[] {
  if (typeof message === "string") return [message];
  return [message.zero, message.one, message.two, message.few, message.many, message.other].filter(
    (form): form is string => form !== undefined,
  );
}

const PRODUCT_NAME = "CodeBot";
// The product name before the rename to CodeBot, which older hosts still send.
const FORMER_PRODUCT_NAME = "OpenBot Code";

function productPattern(escaped: string): string {
  return escaped.split(PRODUCT_NAME).join(`(?:${PRODUCT_NAME}|${FORMER_PRODUCT_NAME})`);
}

function placeholderPattern(name: string) {
  if (name === "count") return "(-?\\d+(?:\\.\\d+)?)";
  if (name === "reason" || name === "detail") return "([\\s\\S]+?)";
  return "([^\\n]+?)";
}

function compile(key: string, text: string): Template {
  const names: string[] = [];
  let pattern = "";
  let last = 0;
  for (const match of text.matchAll(/\{(\w+)\}/g)) {
    const name = match[1] ?? "";
    pattern += productPattern(escapeRegExp(text.slice(last, match.index)));
    pattern += placeholderPattern(name);
    names.push(name);
    last = match.index + match[0].length;
  }
  pattern += productPattern(escapeRegExp(text.slice(last)));
  return { key, pattern: new RegExp(`^${pattern}$`), names };
}

function literalPrefix(text: string): string {
  const brace = text.indexOf("{");
  return brace === -1 ? text : text.slice(0, brace);
}

export function createSourceMatcher(source: MessageCatalog): SourceMatcher {
  let byPrefix: Map<string, Template[]> | undefined;
  const unbucketed: Template[] = [];

  function buckets(): ReadonlyMap<string, readonly Template[]> {
    if (byPrefix) return byPrefix;
    byPrefix = new Map();
    for (const [key, message] of Object.entries(source)) {
      for (const text of forms(message)) {
        const template = compile(key, text);
        const prefix = literalPrefix(text);
        if (prefix.length < BUCKET_LENGTH) {
          unbucketed.push(template);
          continue;
        }
        const bucket = prefix.slice(0, BUCKET_LENGTH);
        byPrefix.set(bucket, [...(byPrefix.get(bucket) ?? []), template]);
      }
    }
    return byPrefix;
  }

  function candidates(text: string): readonly Template[] {
    const renamed = text.startsWith(FORMER_PRODUCT_NAME)
      ? `${PRODUCT_NAME}${text.slice(FORMER_PRODUCT_NAME.length)}`
      : text;
    const bucket = text.slice(0, BUCKET_LENGTH);
    const renamedBucket = renamed.slice(0, BUCKET_LENGTH);
    return [
      ...(buckets().get(bucket) ?? []),
      ...(renamedBucket === bucket ? [] : (buckets().get(renamedBucket) ?? [])),
      ...unbucketed,
    ];
  }

  return {
    matchingKeys: (text) =>
      candidates(text)
        .filter((template) => template.pattern.test(text))
        .map((template) => template.key),
    values: (text, key) => {
      for (const template of candidates(text)) {
        const match = template.key === key ? template.pattern.exec(text) : null;
        if (match) return Object.fromEntries(template.names.map((name, position) => [name, match[position + 1] ?? ""]));
      }
      return null;
    },
  };
}
