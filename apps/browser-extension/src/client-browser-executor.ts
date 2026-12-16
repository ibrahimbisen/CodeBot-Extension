import { type DynamicRecord, isBoolean, isDynamicRecord, isNumber, isString } from "@codebot/contracts/runtime-values";
import {
  CLIENT_BROWSER_LIMITS,
  type ClientBrowserCommand,
  type ClientBrowserFailureCode,
  type ClientBrowserResult,
  type ClientBrowserTarget,
  type ClientTab,
} from "@codebot/contracts/team-protocol/client-browser-v1";
import type { AskKind } from "./client-browser-messages";

const ATTACH_IDLE_MS = 30_000;
const LOAD_WAIT_MS = 15_000;
const SCREENSHOT_WAIT_MS = 15_000;
const SEND_WAIT_MS = 20_000;
const TAB_NOT_ANSWERING =
  "The tab did not answer in time, so CodeBot stopped this action. The action may have happened: read the page before you try again.";
const SNAPSHOT_TEXT = 40_000;
const SNAPSHOT_ELEMENTS = 400;

export class BrowserCommandError extends Error {
  constructor(
    readonly code: ClientBrowserFailureCode,
    message: string,
  ) {
    super(message);
  }
}

export interface CommandContext {
  groupId: number | null;
  allow: (kind: AskKind, url: string, detail: string) => Promise<void>;
  /** True when the person allowed this site for always. */
  approved: (url: string) => Promise<boolean>;
  addToGroup: (tabId: number) => Promise<void>;
  watchDownloads: (url: string, allowed: boolean, action: () => Promise<void>) => Promise<string[]>;
  workingLabel: string;
}

interface Attached {
  idle: ReturnType<typeof setTimeout> | undefined;
}

/** What the person allowed for the command that now runs on a tab. A tab has one command at a time. */
interface TabSession {
  /** True after the person pressed "Cancel" on the Chrome bar while this command ran: it does nothing more. */
  cancelled: boolean;
  context: CommandContext;
  origin: string;
  origins: Set<string>;
}

const attached = new Map<number, Attached>();
const sessions = new Map<number, TabSession>();
/**
 * Tabs where the person pressed "Cancel" on the Chrome bar. The next attach needs a new answer. The list is also in
 * session storage, so that a restart of the background worker does not forget it.
 */
const stopped = new Set<number>();
const STOPPED_KEY = "codebot.client-browser.stopped.v1";
let restored: Promise<void> = Promise.resolve();

function saveStopped(): void {
  void chrome.storage.session.set({ [STOPPED_KEY]: [...stopped] }).catch(() => undefined);
}

function restoreStopped(): Promise<void> {
  return chrome.storage.session
    .get(STOPPED_KEY)
    .then((items) => {
      const saved = items[STOPPED_KEY];
      if (Array.isArray(saved)) for (const id of saved) if (typeof id === "number") stopped.add(id);
    })
    .catch(() => undefined);
}

const MOVED_TEXT = "The tab moved to another site. Ask the person to allow that site first.";
const MOVED_ERROR =
  "The tab moved to another site after the person allowed the action. CodeBot did nothing. Take a new snapshot.";
const STOPPED_ERROR = "The person stopped CodeBot in this tab. Ask the person before you use the tab again.";

function originOf(url: string | undefined): string | null {
  return isWebUrl(url) && URL.canParse(url) ? new URL(url).origin : null;
}

export const isWebUrl = (url: string | undefined): url is string => Boolean(url && /^https?:\/\//iu.test(url));

function looksLikeGrant(url: string | undefined): boolean {
  if (!url || !URL.canParse(url)) return false;
  const parsed = new URL(url);
  return /authori[sz]e|oauth/iu.test(parsed.pathname) && parsed.searchParams.has("client_id");
}

export function clientTab(tab: chrome.tabs.Tab): ClientTab | null {
  if (tab.id === undefined) return null;
  return {
    id: String(tab.id),
    url: (tab.url ?? "").slice(0, CLIENT_BROWSER_LIMITS.url),
    title: (tab.title ?? "").slice(0, CLIENT_BROWSER_LIMITS.title),
    active: tab.active,
  };
}

export function installExecutor(): void {
  chrome.debugger.onDetach.addListener((source, reason) => {
    if (source.tabId === undefined) return;
    if (reason === "canceled_by_user") {
      stopped.add(source.tabId);
      saveStopped();
      // The command that runs on this tab stops: its next step fails, and it does not ask to resume.
      const running = sessions.get(source.tabId);
      if (running) running.cancelled = true;
    }
    forget(source.tabId);
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    forget(tabId);
    if (stopped.delete(tabId)) saveStopped();
    sessions.delete(tabId);
  });
  restored = restoreStopped();
}

const worlds = new Map<number, number>();

function forget(tabId: number): void {
  clearTimeout(attached.get(tabId)?.idle);
  attached.delete(tabId);
  worlds.delete(tabId);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type ProtocolParams = chrome.debugger.Params;

class TabNotAnswering extends BrowserCommandError {}

async function letGo(tabId: number): Promise<void> {
  forget(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => undefined);
}

async function send(
  tabId: number,
  method: string,
  params?: ProtocolParams,
  waitMs = SEND_WAIT_MS,
): Promise<DynamicRecord> {
  if (sessions.get(tabId)?.cancelled) throw new BrowserCommandError("denied", STOPPED_ERROR);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silent = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new TabNotAnswering("failed", TAB_NOT_ANSWERING)), waitMs);
  });
  let answer: unknown;
  try {
    answer = await Promise.race([chrome.debugger.sendCommand({ tabId }, method, params), silent]);
  } catch (error) {
    if (stopped.has(tabId)) throw new BrowserCommandError("denied", STOPPED_ERROR);
    if (!(error instanceof TabNotAnswering))
      throw new BrowserCommandError("failed", `${method} failed: ${errorText(error)}`);
    await letGo(tabId);
    throw error;
  } finally {
    clearTimeout(timer);
  }
  return isDynamicRecord(answer) ? answer : {};
}

/** Throws when the tab is no longer on the site that the person allowed. */
async function confirmSite(tabId: number): Promise<void> {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) throw new BrowserCommandError("not-found", "The tab closed.");
  const session = sessions.get(tabId);
  if (session && originOf(tab.url) !== session.origin) throw new BrowserCommandError("failed", MOVED_ERROR);
}

async function attach(tabId: number): Promise<Attached> {
  const session = sessions.get(tabId);
  await restored;
  if (session?.cancelled) throw new BrowserCommandError("denied", STOPPED_ERROR);
  await session?.context.addToGroup(tabId).catch(() => undefined);
  if (stopped.has(tabId)) {
    if (!session) throw new BrowserCommandError("denied", STOPPED_ERROR);
    await session.context.allow("resume", session.origin, "");
    if (session.cancelled) throw new BrowserCommandError("denied", STOPPED_ERROR);
    stopped.delete(tabId);
    saveStopped();
  }
  await confirmSite(tabId);
  let entry = attached.get(tabId);
  if (!entry) {
    await chrome.debugger.attach({ tabId }, "1.3").catch((error: unknown) => {
      throw new BrowserCommandError("failed", `Chrome could not attach to the tab: ${errorText(error)}`);
    });
    entry = { idle: undefined };
    attached.set(tabId, entry);
    await send(tabId, "Page.enable");
  }
  clearTimeout(entry.idle);
  entry.idle = undefined;
  await confirmSite(tabId);
  await overlay(tabId, { step: "show", label: labelOf(tabId), x: 0, y: 0 });
  return entry;
}

const labelOf = (tabId: number) => sessions.get(tabId)?.context.workingLabel ?? "";

type OverlayInput = Parameters<typeof pageOverlay>[0];

async function overlay(tabId: number, input: OverlayInput): Promise<void> {
  await inPage(tabId, pageOverlay, input).catch((error: unknown) => {
    if (error instanceof TabNotAnswering) throw error;
  });
}

function release(tabId: number): void {
  const entry = attached.get(tabId);
  if (!entry) return;
  clearTimeout(entry.idle);
  entry.idle = setTimeout(() => void detach(tabId), ATTACH_IDLE_MS);
}

async function detach(tabId: number): Promise<void> {
  if (attached.has(tabId)) await overlay(tabId, { step: "remove", label: "", x: 0, y: 0 }).catch(() => undefined);
  await letGo(tabId);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function world(tabId: number, fresh: boolean): Promise<number> {
  const kept = worlds.get(tabId);
  if (!fresh && kept !== undefined) return kept;
  const tree = await send(tabId, "Page.getFrameTree");
  const frame = isDynamicRecord(tree.frameTree) ? tree.frameTree.frame : null;
  if (!isDynamicRecord(frame) || !isString(frame.id))
    throw new BrowserCommandError("failed", "The page has no frame yet.");
  const created = await send(tabId, "Page.createIsolatedWorld", { frameId: frame.id, worldName: "codebot" });
  if (!isNumber(created.executionContextId))
    throw new BrowserCommandError("failed", "Chrome did not make a script context for the page.");
  worlds.set(tabId, created.executionContextId);
  return created.executionContextId;
}

async function inPage<I>(tabId: number, script: (input: I) => object, input: I): Promise<DynamicRecord> {
  const call = `(${script.toString()})(${JSON.stringify(input)})`;
  const origin = sessions.get(tabId)?.origin;
  // The page must still be on the site that the person allowed, or the script does not run.
  const guarded = origin ? `location.origin === ${JSON.stringify(origin)} ? ${call} : { originChanged: true }` : call;
  const evaluate = async (fresh: boolean) =>
    send(tabId, "Runtime.evaluate", {
      expression: guarded,
      contextId: await world(tabId, fresh),
      returnByValue: true,
      awaitPromise: true,
    });
  const answer = await evaluate(false).catch((error: unknown) => {
    if (error instanceof TabNotAnswering) throw error;
    return evaluate(true);
  });
  if (isDynamicRecord(answer.exceptionDetails)) {
    const detail = isString(answer.exceptionDetails.text) ? answer.exceptionDetails.text : "";
    throw new BrowserCommandError("failed", `The page script failed. ${detail}`.trim());
  }
  const value = isDynamicRecord(answer.result) ? answer.result.value : null;
  if (!isDynamicRecord(value)) throw new BrowserCommandError("failed", "The page did not answer.");
  if (value.originChanged === true) throw new BrowserCommandError("failed", MOVED_ERROR);
  return value;
}

async function waitForLoad(tabId: number): Promise<chrome.tabs.Tab> {
  const deadline = Date.now() + LOAD_WAIT_MS;
  await sleep(250);
  for (;;) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw new BrowserCommandError("not-found", "The tab closed.");
    if (tab.status !== "loading" || Date.now() > deadline) return tab;
    await sleep(200);
  }
}

async function sharedTab(tabId: string): Promise<{ id: number; tab: chrome.tabs.Tab }> {
  const id = Number(tabId);
  const tab = Number.isSafeInteger(id) ? await chrome.tabs.get(id).catch(() => null) : null;
  if (!tab) throw new BrowserCommandError("not-found", "The tab is closed.");
  if (!isWebUrl(tab.url)) throw new BrowserCommandError("failed", "Agents can use only web pages (http and https).");
  return { id, tab };
}

function result(text: string, tab: chrome.tabs.Tab | null, image: string | null = null): ClientBrowserResult {
  return { text: text.slice(0, CLIENT_BROWSER_LIMITS.resultText), image, tab: tab ? clientTab(tab) : null };
}

function targetWords(target: ClientBrowserTarget): string {
  if ("ref" in target) return `[${target.ref}]`;
  if ("css" in target) return target.css;
  if ("text" in target) return `"${target.text}"`;
  return `(${target.x}, ${target.y})`;
}

export async function runCommand(command: ClientBrowserCommand, context: CommandContext): Promise<ClientBrowserResult> {
  if (command.kind === "open") return openTab(command.url, context);
  if (command.kind === "press") parseKey(command.key);
  const { id, tab } = await sharedTab(command.tabId);
  const url = tab.url ?? "";
  const origin = originOf(url) ?? "";
  sessions.set(id, { cancelled: false, context, origin, origins: new Set([origin]) });
  try {
    switch (command.kind) {
      case "navigate":
        return await navigate(id, url, command, context);
      case "snapshot":
        await context.allow("site", url, "");
        return await snapshot(id);
      case "screenshot":
        await context.allow("site", url, "");
        return await screenshot(id, tab);
      case "click":
        return await click(id, url, command.target, context);
      case "type":
        return await typeText(id, url, command, context);
      case "press":
        await context.allow("site", url, command.key);
        if (looksLikeGrant(url)) await context.allow("sign-in", url, command.key);
        await attach(id);
        if (typesText(command.key)) {
          const focused = await inPage(id, focusedField, {});
          if (focused.password === true) await context.allow("password", url, command.key);
          else if (focused.payment === true || (await focusInClosedShadow(id)))
            await context.allow("payment", url, command.key);
        }
        await confirmSite(id);
        await pressKey(id, command.key);
        return await reply(id, `Pressed ${command.key}.`, await waitForLoad(id));
      case "scroll":
        await context.allow("site", url, "");
        return await scroll(id, command.deltaX, command.deltaY);
      case "wait_for":
        if ("ms" in command) {
          await sleep(command.ms);
          return await reply(id, `Waited ${Math.round(command.ms)} ms.`, await chrome.tabs.get(id));
        }
        await context.allow("site", url, "");
        return await waitForText(id, command.text);
      case "close_tab":
        await context.allow("site", url, "");
        await chrome.tabs.remove(id);
        return result("Closed the tab.", null);
    }
  } finally {
    release(id);
    sessions.delete(id);
  }
}

/** Answers with the tab only when the tab is still on a site that the person allowed. */
async function reply(
  id: number,
  text: string,
  tab: chrome.tabs.Tab | null,
  image: string | null = null,
): Promise<ClientBrowserResult> {
  const session = sessions.get(id);
  if (!session || !tab) return result(text, tab, image);
  const origin = originOf(tab.url) ?? "";
  if (session.origins.has(origin) || (await session.context.approved(tab.url ?? ""))) return result(text, tab, image);
  return result(MOVED_TEXT, null);
}

async function openTab(url: string, context: CommandContext): Promise<ClientBrowserResult> {
  await context.allow("site", url, url);
  if (looksLikeGrant(url)) await context.allow("sign-in", url, url);
  const group = context.groupId === null ? null : await chrome.tabGroups.get(context.groupId).catch(() => null);
  const created = await chrome.tabs.create(
    group ? { url, windowId: group.windowId, active: true } : { url, active: true },
  );
  if (created.id === undefined) throw new BrowserCommandError("failed", "Chrome did not open the tab.");
  await context.addToGroup(created.id);
  const tab = await waitForLoad(created.id);
  return result(`Opened ${tab.url ?? url} in a new tab of the CodeBot group.`, tab);
}

async function navigate(
  id: number,
  url: string,
  command: Extract<ClientBrowserCommand, { kind: "navigate" }>,
  context: CommandContext,
): Promise<ClientBrowserResult> {
  if ("url" in command) {
    await context.allow("site", url, command.url);
    if (!URL.canParse(command.url) || new URL(command.url).origin !== new URL(url).origin)
      await context.allow("site", command.url, command.url);
    if (looksLikeGrant(command.url)) await context.allow("sign-in", command.url, command.url);
    await confirmSite(id);
    sessions.get(id)?.origins.add(originOf(command.url) ?? "");
    await chrome.tabs.update(id, { url: command.url });
  } else {
    await context.allow("site", url, command.direction);
    await confirmSite(id);
    if (command.direction === "back") await chrome.tabs.goBack(id);
    else if (command.direction === "forward") await chrome.tabs.goForward(id);
    else await chrome.tabs.reload(id);
  }
  const tab = await waitForLoad(id);
  return reply(id, `The tab is at ${tab.url ?? ""}. Title: ${tab.title ?? ""}`, tab);
}

async function snapshot(id: number): Promise<ClientBrowserResult> {
  await attach(id);
  const value = await inPage(id, pageSnapshot, {
    text: SNAPSHOT_TEXT,
    elements: SNAPSHOT_ELEMENTS,
    interactive: INTERACTIVE,
  });
  if (
    !isString(value.title) ||
    !isString(value.url) ||
    !isString(value.elements) ||
    !isString(value.text) ||
    !isNumber(value.scrollY) ||
    !isNumber(value.height) ||
    !isNumber(value.viewport)
  )
    throw new BrowserCommandError("failed", "The page gave no snapshot.");
  if (value.pdf === true)
    return result(
      `Title: ${value.title}\nURL: ${value.url}\nThis tab shows a PDF. A PDF has no page text for agents. Use a screenshot to read it.`,
      await chrome.tabs.get(id),
    );
  const frames = Array.isArray(value.frames) ? value.frames.filter(isString) : [];
  const text = [
    `Title: ${value.title}`,
    `URL: ${value.url}`,
    'A ref target: {"ref":"e1"}. A ref names the same element in the next snapshots, until the page removes the element.',
    `Scroll: ${value.scrollY} of ${Math.max(0, value.height - value.viewport)} px.`,
    "",
    ...frames.map(
      (origin) => `Note: a frame from another site (${origin}) is on this page. CodeBot cannot read or use it.`,
    ),
    "Interactive elements:",
    value.elements || "(none)",
    "",
    "Page text:",
    value.text,
  ].join("\n");
  return reply(id, text, await chrome.tabs.get(id));
}

async function viewport(id: number): Promise<{ x: number; y: number; width: number; height: number; page: number }> {
  const value = await inPage(id, pageViewport, null);
  if (
    !isNumber(value.x) ||
    !isNumber(value.y) ||
    !isNumber(value.width) ||
    !isNumber(value.height) ||
    !isNumber(value.page)
  )
    throw new BrowserCommandError("failed", "The page did not give its size.");
  return { x: value.x, y: value.y, width: value.width, height: value.height, page: value.page };
}

async function screenshot(id: number, tab: chrome.tabs.Tab): Promise<ClientBrowserResult> {
  if (!tab.active) await chrome.tabs.update(id, { active: true });
  await attach(id);
  const size = await viewport(id);
  await overlay(id, { step: "hide", label: "", x: 0, y: 0 });
  try {
    return await capture(id, size);
  } finally {
    await overlay(id, { step: "show", label: labelOf(id), x: 0, y: 0 }).catch(() => undefined);
  }
}

async function capture(
  id: number,
  size: { x: number; y: number; width: number; height: number },
): Promise<ClientBrowserResult> {
  for (const step of [
    { quality: 70, scale: 1 },
    { quality: 50, scale: 1 },
    { quality: 50, scale: 0.6 },
    { quality: 40, scale: 0.4 },
  ]) {
    const params: ProtocolParams =
      step.scale === 1
        ? { format: "jpeg", quality: step.quality }
        : {
            format: "jpeg",
            quality: step.quality,
            clip: { x: size.x, y: size.y, width: size.width, height: size.height, scale: step.scale },
          };
    const answer = await send(id, "Page.captureScreenshot", params, SCREENSHOT_WAIT_MS).catch((error: unknown) => {
      if (!(error instanceof TabNotAnswering)) throw error;
      throw new BrowserCommandError("failed", "The tab did not paint. Ask the person to show the tab.");
    });
    const data = isString(answer.data) ? answer.data : "";
    if (data && data.length <= CLIENT_BROWSER_LIMITS.image) {
      const scaled = step.scale === 1 ? "" : `, scaled to ${Math.round(step.scale * 100)} %`;
      return reply(
        id,
        `Screenshot of the visible page, ${size.width}×${size.height} CSS px${scaled}.`,
        await chrome.tabs.get(id),
        data,
      );
    }
  }
  throw new BrowserCommandError("failed", "The screenshot is too large.");
}

interface Located {
  x: number;
  y: number;
  label: string;
  href: string;
  download: boolean;
  password: boolean;
  payment: boolean;
}

async function locate(id: number, target: ClientBrowserTarget, focus: boolean): Promise<Located> {
  const value = await inPage(id, pageLocate, { target, focus, interactive: INTERACTIVE });
  if (value.found !== true)
    throw new BrowserCommandError(
      "failed",
      isString(value.reason) ? value.reason : `No element matches ${targetWords(target)}. Take a new snapshot.`,
    );
  const { x, y, label, href, download, password, payment } = value;
  if (
    !isNumber(x) ||
    !isNumber(y) ||
    !isString(label) ||
    !isString(href) ||
    !isBoolean(download) ||
    !isBoolean(password) ||
    !isBoolean(payment)
  )
    throw new BrowserCommandError("failed", "The page did not answer.");
  return { x, y, label, href, download, password, payment };
}

async function mouseClick(id: number, x: number, y: number): Promise<void> {
  await send(id, "Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await send(id, "Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await send(id, "Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x,
    y,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}

async function click(
  id: number,
  url: string,
  target: ClientBrowserTarget,
  context: CommandContext,
): Promise<ClientBrowserResult> {
  await context.allow("site", url, targetWords(target));
  await attach(id);
  const found = await locate(id, target, false);
  if (looksLikeGrant(url) || looksLikeGrant(found.href)) await context.allow("sign-in", url, found.label);
  if (found.download) await context.allow("download", url, found.href || found.label);
  await confirmSite(id);
  await overlay(id, { step: "click", label: labelOf(id), x: found.x, y: found.y });
  const downloads = await context.watchDownloads(url, found.download, () => mouseClick(id, found.x, found.y));
  const tab = await waitForLoad(id);
  const moved = tab.url && tab.url !== url ? ` The tab is now at ${tab.url}.` : "";
  const files = downloads.length ? ` ${downloads.join(" ")}` : "";
  return reply(id, `Clicked ${found.label}.${moved}${files}`, tab);
}

async function typeText(
  id: number,
  url: string,
  command: Extract<ClientBrowserCommand, { kind: "type" }>,
  context: CommandContext,
): Promise<ClientBrowserResult> {
  await context.allow("site", url, targetWords(command.target));
  await attach(id);
  const found = await locate(id, command.target, false);
  if (found.password) await context.allow("password", url, found.label);
  else if (found.payment) await context.allow("payment", url, found.label);
  if (looksLikeGrant(url)) await context.allow("sign-in", url, found.label);
  await confirmSite(id);
  await overlay(id, { step: "point", label: labelOf(id), x: found.x, y: found.y });
  await locate(id, command.target, true);
  if (!found.password && !found.payment && (await focusInClosedShadow(id)))
    await context.allow("payment", url, found.label);
  await confirmSite(id);
  if (command.text) await send(id, "Input.insertText", { text: command.text });
  else await pressKey(id, "Backspace");
  if (command.submit) await pressKey(id, "Enter");
  const tab = command.submit ? await waitForLoad(id) : await chrome.tabs.get(id);
  return reply(
    id,
    `Typed ${command.text.length} characters into ${found.label}${command.submit ? " and pressed Enter" : ""}.`,
    tab,
  );
}

async function scroll(id: number, deltaX: number, deltaY: number): Promise<ClientBrowserResult> {
  await attach(id);
  const before = await viewport(id);
  await send(id, "Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: Math.round(before.width / 2),
    y: Math.round(before.height / 2),
    deltaX,
    deltaY,
  });
  await sleep(300);
  const after = await viewport(id);
  return reply(
    id,
    `Scrolled to ${Math.round(after.y)} of ${Math.max(0, Math.round(after.page - after.height))} px.`,
    await chrome.tabs.get(id),
  );
}

async function waitForText(id: number, text: string): Promise<ClientBrowserResult> {
  await attach(id);
  const deadline = Date.now() + CLIENT_BROWSER_LIMITS.waitMs;
  for (;;) {
    if ((await inPage(id, pageHasText, text)).found === true)
      return reply(id, `The page shows "${text}".`, await chrome.tabs.get(id));
    if (Date.now() > deadline) throw new BrowserCommandError("failed", `The page did not show "${text}" in 30 s.`);
    await sleep(250);
  }
}

const NAMED_KEYS: Record<string, { code: string; keyCode: number; text?: string }> = {
  Enter: { code: "Enter", keyCode: 13, text: "\r" },
  Tab: { code: "Tab", keyCode: 9 },
  Escape: { code: "Escape", keyCode: 27 },
  Backspace: { code: "Backspace", keyCode: 8 },
  Delete: { code: "Delete", keyCode: 46 },
  ArrowUp: { code: "ArrowUp", keyCode: 38 },
  ArrowDown: { code: "ArrowDown", keyCode: 40 },
  ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
  ArrowRight: { code: "ArrowRight", keyCode: 39 },
  Home: { code: "Home", keyCode: 36 },
  End: { code: "End", keyCode: 35 },
  PageUp: { code: "PageUp", keyCode: 33 },
  PageDown: { code: "PageDown", keyCode: 34 },
  Space: { code: "Space", keyCode: 32, text: " " },
};
const MODIFIERS: Record<string, number> = { Alt: 1, Control: 2, Ctrl: 2, Meta: 4, Cmd: 4, Shift: 8 };

function typesText(key: string): boolean {
  const main = key.split("+").pop() || "+";
  const named = NAMED_KEYS[main === " " ? "Space" : main];
  return named ? named.text !== undefined : true;
}

async function focusInClosedShadow(tabId: number): Promise<boolean> {
  const focused = await send(tabId, "Runtime.evaluate", {
    expression:
      "(() => { let field = document.activeElement; for (let depth = 0; depth < 5; depth += 1) { while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement; const inner = (field?.tagName === 'IFRAME' || field?.tagName === 'FRAME') ? field.contentDocument?.activeElement : null; if (!inner) break; field = inner; } return field; })()",
    contextId: await world(tabId, false),
  });
  const objectId = isDynamicRecord(focused.result) ? focused.result.objectId : null;
  if (!isString(objectId)) return false;
  const described = await send(tabId, "DOM.describeNode", { objectId, depth: 1, pierce: true }).catch(
    (error: unknown) => {
      if (error instanceof TabNotAnswering) throw error;
      return null;
    },
  );
  const roots = described && isDynamicRecord(described.node) ? described.node.shadowRoots : null;
  return Array.isArray(roots) && roots.some((root) => isDynamicRecord(root) && root.shadowRootType === "closed");
}

function focusedField() {
  let field = document.activeElement;
  for (let depth = 0; depth < 5; depth += 1) {
    while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
    const inner =
      field instanceof HTMLIFrameElement || field instanceof HTMLFrameElement
        ? field.contentDocument?.activeElement
        : null;
    if (!inner) break;
    field = inner;
  }
  const tokens = (field?.getAttribute("autocomplete") ?? "").split(/\s+/);
  const opaque = field?.tagName === "IFRAME" || field?.tagName === "FRAME" || field?.tagName === "OBJECT";
  return {
    password: field?.tagName === "INPUT" && field.getAttribute("type")?.toLowerCase() === "password",
    payment: opaque || tokens.some((token) => token.startsWith("cc-")),
  };
}

interface ParsedKey {
  modifiers: number;
  event: { key: string; code: string; keyCode: number; text?: string };
}

/** Reads a key such as "Control+a". It throws before any question to the person when the key is not known. */
function parseKey(key: string): ParsedKey {
  const parts = key.split("+");
  const main = parts.pop() || "+";
  let modifiers = 0;
  for (const part of parts) {
    const bit = MODIFIERS[part];
    if (bit === undefined) throw new BrowserCommandError("failed", `Unknown modifier: ${part}.`);
    modifiers |= bit;
  }
  const named = NAMED_KEYS[main === " " ? "Space" : main];
  let event: ParsedKey["event"];
  if (named) event = { key: main === "Space" ? " " : main, ...named };
  else if ([...main].length === 1) {
    const upper = main.toUpperCase();
    const letter = /^[A-Z]$/u.test(upper);
    const digit = /^\d$/u.test(main);
    const code = letter ? `Key${upper}` : digit ? `Digit${main}` : "";
    event = { key: main, code, keyCode: letter || digit ? upper.charCodeAt(0) : 0, text: main };
  } else throw new BrowserCommandError("failed", `Unknown key: ${main}.`);
  return { modifiers, event };
}

async function pressKey(id: number, key: string): Promise<void> {
  const { modifiers, event } = parseKey(key);
  const text = modifiers & (2 | 4) ? undefined : event.text;
  const base = { modifiers, key: event.key, code: event.code, windowsVirtualKeyCode: event.keyCode };
  await send(id, "Input.dispatchKeyEvent", text ? { ...base, type: "keyDown", text } : { ...base, type: "rawKeyDown" });
  await send(id, "Input.dispatchKeyEvent", { ...base, type: "keyUp" });
}

const INTERACTIVE =
  "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=option], [role=switch], [role=textbox], [role=combobox], [role=searchbox], [contenteditable=''], [contenteditable=true]";

function pageSnapshot(input: { text: number; elements: number; interactive: string }) {
  const clean = (value: string, max: number) => {
    const text = value.replace(/\s+/g, " ").trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  };
  // Refs stay the same for the same element in all snapshots, so an old ref never names another element.
  const refs = globalThis.codebotRefs ?? new Map<string, WeakRef<Element>>();
  const ids = globalThis.codebotRefIds ?? new WeakMap<Element, string>();
  globalThis.codebotRefs = refs;
  globalThis.codebotRefIds = ids;
  for (const [ref, kept] of refs) if (!kept.deref()?.isConnected) refs.delete(ref);
  if (document.contentType === "application/pdf")
    return {
      pdf: true,
      title: document.title,
      url: location.href,
      elements: "",
      text: "",
      scrollY: 0,
      height: 0,
      viewport: 0,
    };
  // The page and its frames of the same site. A frame of another site has no document that this script can read.
  const documents: Document[] = [];
  const hidden = new Set<string>();
  const collect = (doc: Document, depth: number) => {
    documents.push(doc);
    if (depth >= 4) return;
    for (const frame of doc.querySelectorAll("iframe, frame")) {
      let inner: Document | null = null;
      try {
        inner = frame instanceof HTMLIFrameElement || frame instanceof HTMLFrameElement ? frame.contentDocument : null;
      } catch {}
      if (inner) collect(inner, depth + 1);
      else {
        // A frame of another site: the snapshot says that it is there, and that it cannot be read.
        const src = frame.getAttribute("src") ?? "";
        const origin = URL.canParse(src, doc.baseURI) ? new URL(src, doc.baseURI).origin : "";
        if (/^https?:/u.test(origin) && origin !== doc.location.origin && hidden.size < 10) hidden.add(origin);
      }
    }
  };
  collect(document, 0);
  const lines: string[] = [];
  let count = 0;
  for (const doc of documents) {
    const view = doc.defaultView;
    if (!view) continue;
    const frameName = doc === document ? "" : ` (in frame ${clean(doc.title || doc.location.pathname, 40)})`;
    for (const element of doc.querySelectorAll(input.interactive)) {
      if (count >= input.elements) break;
      if (!(element instanceof view.HTMLElement)) continue;
      const box = element.getBoundingClientRect();
      const style = view.getComputedStyle(element);
      if (box.width < 1 || box.height < 1 || style.visibility === "hidden" || style.display === "none") continue;
      count += 1;
      let ref = ids.get(element);
      if (!ref) {
        ref = `e${globalThis.codebotRefNext ?? 1}`;
        globalThis.codebotRefNext = (globalThis.codebotRefNext ?? 1) + 1;
        ids.set(element, ref);
      }
      refs.set(ref, new WeakRef(element));
      const field = element instanceof view.HTMLInputElement ? element : null;
      const tag = element.tagName.toLowerCase();
      const role = element.getAttribute("role") ?? (tag === "a" ? "link" : field ? `input ${field.type}` : tag);
      const tokens = (element.getAttribute("autocomplete") ?? "").split(/\s+/);
      const password = field?.type === "password";
      const payment = tokens.some((token) => token.startsWith("cc-"));
      const name = clean(
        element.getAttribute("aria-label") ||
          (field?.labels?.[0]?.innerText ?? "") ||
          element.innerText ||
          element.getAttribute("placeholder") ||
          element.getAttribute("title") ||
          (field && (field.type === "submit" || field.type === "button") ? field.value : ""),
        120,
      );
      let value = "";
      if (field && !password && !payment && field.type !== "submit" && field.type !== "button") {
        value = field.type === "checkbox" || field.type === "radio" ? "" : clean(field.value, 80);
      } else if (element instanceof view.HTMLTextAreaElement && !payment) value = clean(element.value, 80);
      else if (element instanceof view.HTMLSelectElement) value = clean(element.selectedOptions[0]?.text ?? "", 80);
      const flags = [
        password ? "password field" : "",
        payment ? "payment field" : "",
        field?.checked ? "checked" : "",
        element.matches(":disabled") ? "disabled" : "",
      ].filter(Boolean);
      const href = element instanceof view.HTMLAnchorElement ? ` -> ${element.href.slice(0, 200)}` : "";
      lines.push(
        `[${ref}] ${role} "${name}"${value ? ` value="${value}"` : ""}${flags.length ? ` (${flags.join(", ")})` : ""}${href}${frameName}`,
      );
    }
  }
  const texts = documents.map((doc) => (doc.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n").trim());
  const text = texts.filter(Boolean).join("\n\n[Frame]\n");
  return {
    pdf: false,
    title: document.title,
    url: location.href,
    elements: lines.join("\n"),
    frames: [...hidden],
    text: text.length > input.text ? `${text.slice(0, input.text)}…` : text,
    scrollY: Math.round(window.scrollY),
    height: document.documentElement.scrollHeight,
    viewport: window.innerHeight,
  };
}

async function pageOverlay(input: {
  step: "show" | "hide" | "remove" | "point" | "click";
  label: string;
  x: number;
  y: number;
}) {
  const TAG = "codebot-agent-overlay";
  const ACCENT = "214 173 242";
  const EDGE = "217 138 201";
  const INK = "#040007";
  const LIFE_MS = 36_000;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let host = document.querySelector<HTMLElement>(TAG);
  if (input.step === "remove") {
    host?.remove();
    return { done: true };
  }
  if (!host) {
    host = document.createElement(TAG);
    Object.assign(host.style, { position: "fixed", inset: "0", zIndex: "2147483647", pointerEvents: "none" });
    const root = host.attachShadow({ mode: "open" });
    const glow = document.createElement("div");
    Object.assign(glow.style, {
      position: "fixed",
      inset: "0",
      backgroundImage: ["to right", "to left", "to bottom", "to top"]
        .map((side) => `linear-gradient(${side}, rgb(${EDGE} / 0.42), rgb(${ACCENT} / 0.14) 28px, transparent 72px)`)
        .join(", "),
    });
    if (!reduced)
      glow.animate([{ opacity: 1 }, { opacity: 0.7 }, { opacity: 1 }], {
        duration: 2600,
        easing: "ease-in-out",
        iterations: Infinity,
      });
    const pill = document.createElement("div");
    Object.assign(pill.style, {
      position: "fixed",
      top: "10px",
      left: "50%",
      transform: "translateX(-50%)",
      display: "flex",
      alignItems: "center",
      gap: "8px",
      maxWidth: "calc(100vw - 32px)",
      padding: "6px 12px 6px 10px",
      borderRadius: "999px",
      background: "rgb(24 24 27 / 0.92)",
      color: "#ffffff",
      font: "500 13px/1.2 system-ui, -apple-system, sans-serif",
      whiteSpace: "nowrap",
      boxShadow: "0 4px 16px rgb(0 0 0 / 0.25)",
    });
    const dot = document.createElement("span");
    Object.assign(dot.style, {
      width: "8px",
      height: "8px",
      flex: "none",
      borderRadius: "50%",
      background: `rgb(${ACCENT})`,
    });
    if (!reduced)
      dot.animate([{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 1400, iterations: Infinity });
    const label = document.createElement("span");
    label.id = "label";
    Object.assign(label.style, { overflow: "hidden", textOverflow: "ellipsis" });
    pill.append(dot, label);
    const svg = "http://www.w3.org/2000/svg";
    const cursor = document.createElementNS(svg, "svg");
    cursor.id = "cursor";
    cursor.setAttribute("width", "24");
    cursor.setAttribute("height", "24");
    cursor.setAttribute("viewBox", "0 0 24 24");
    Object.assign(cursor.style, {
      position: "fixed",
      left: "0",
      top: "0",
      display: "none",
      filter: "drop-shadow(0 2px 3px rgb(0 0 0 / 0.35))",
    });
    const arrow = document.createElementNS(svg, "path");
    arrow.setAttribute("d", "M3 2 L20 11.2 L12.6 12.9 L9.2 20 Z");
    arrow.setAttribute("fill", `rgb(${ACCENT})`);
    arrow.setAttribute("stroke", INK);
    arrow.setAttribute("stroke-width", "1.6");
    arrow.setAttribute("stroke-linejoin", "round");
    cursor.append(arrow);
    root.append(glow, pill, cursor);
    document.documentElement.append(host);
    if (!reduced) host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  }
  const root = host.shadowRoot;
  if (!root) return { done: false };
  host.style.display = input.step === "hide" ? "none" : "block";
  if (input.step === "hide") return { done: true };
  const label = root.getElementById("label");
  if (label && input.label) label.textContent = input.label;
  for (const animation of host.getAnimations()) if (animation.id === "life") animation.cancel();
  const life = host.animate([{ opacity: 1 }, { opacity: 1, offset: 0.98 }, { opacity: 0 }], {
    duration: LIFE_MS,
    fill: "forwards",
  });
  life.id = "life";
  if (input.step === "show") return { done: true };
  const cursor = root.getElementById("cursor");
  if (!(cursor instanceof SVGElement)) return { done: false };
  const to = `translate(${input.x - 3}px, ${input.y - 2}px)`;
  const from =
    cursor.style.display === "none"
      ? `translate(${input.x - 3 - 60}px, ${input.y - 2 + 40}px)`
      : cursor.style.transform;
  cursor.style.display = "block";
  cursor.style.transform = to;
  if (!reduced && from !== to)
    await cursor
      .animate([{ transform: from }, { transform: to }], { duration: 350, easing: "cubic-bezier(0.22, 1, 0.36, 1)" })
      .finished.catch(() => undefined);
  if (input.step === "click") {
    const ripple = document.createElement("div");
    Object.assign(ripple.style, {
      position: "fixed",
      left: `${input.x - 14}px`,
      top: `${input.y - 14}px`,
      width: "28px",
      height: "28px",
      borderRadius: "50%",
      border: `2px solid rgb(${ACCENT})`,
      background: `rgb(${ACCENT} / 0.3)`,
      boxShadow: `0 0 0 1px ${INK}`,
    });
    root.append(ripple);
    const press = reduced
      ? ripple.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 })
      : ripple.animate(
          [
            { transform: "scale(0.3)", opacity: 1 },
            { transform: "scale(1.6)", opacity: 0 },
          ],
          { duration: 450, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
    press.onfinish = () => ripple.remove();
  }
  return { done: true };
}

function pageViewport(_input: null) {
  return {
    x: window.scrollX,
    y: window.scrollY,
    width: window.innerWidth,
    height: window.innerHeight,
    page: document.documentElement.scrollHeight,
  };
}

function pageHasText(text: string) {
  const wanted = text.toLowerCase();
  const search = (doc: Document, depth: number): boolean => {
    if ((doc.body?.innerText ?? "").toLowerCase().includes(wanted)) return true;
    if (depth >= 4) return false;
    for (const frame of doc.querySelectorAll("iframe, frame")) {
      try {
        const inner =
          frame instanceof HTMLIFrameElement || frame instanceof HTMLFrameElement ? frame.contentDocument : null;
        if (inner && search(inner, depth + 1)) return true;
      } catch {}
    }
    return false;
  };
  return { found: search(document, 0) };
}

function pageLocate(input: { target: ClientBrowserTarget; focus: boolean; interactive: string }) {
  const { target } = input;
  const documents: Document[] = [];
  const hidden = new Set<string>();
  const collect = (doc: Document, depth: number) => {
    documents.push(doc);
    if (depth >= 4) return;
    for (const frame of doc.querySelectorAll("iframe, frame")) {
      let inner: Document | null = null;
      try {
        inner = frame instanceof HTMLIFrameElement || frame instanceof HTMLFrameElement ? frame.contentDocument : null;
      } catch {}
      if (inner) collect(inner, depth + 1);
      else {
        // A frame of another site: the snapshot says that it is there, and that it cannot be read.
        const src = frame.getAttribute("src") ?? "";
        const origin = URL.canParse(src, doc.baseURI) ? new URL(src, doc.baseURI).origin : "";
        if (/^https?:/u.test(origin) && origin !== doc.location.origin && hidden.size < 10) hidden.add(origin);
      }
    }
  };
  collect(document, 0);
  const viewOf = (node: Node) => node.ownerDocument?.defaultView ?? window;
  const visible = (element: Element) => {
    const box = element.getBoundingClientRect();
    const style = viewOf(element).getComputedStyle(element);
    return box.width >= 1 && box.height >= 1 && style.visibility !== "hidden" && style.display !== "none";
  };
  const nameOf = (element: Element) =>
    (
      element.getAttribute("aria-label") ||
      (element instanceof viewOf(element).HTMLElement ? element.innerText : "") ||
      (element instanceof viewOf(element).HTMLInputElement ? element.value || element.placeholder : "") ||
      element.getAttribute("title") ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim();
  // The position of the frame of a document in the top page, so that the click lands in the right place.
  const frameOffset = (doc: Document) => {
    let x = 0;
    let y = 0;
    let view: Window | null = doc.defaultView;
    while (view && view !== window && view.frameElement) {
      const frame = view.frameElement.getBoundingClientRect();
      x += frame.left + view.frameElement.clientLeft;
      y += frame.top + view.frameElement.clientTop;
      view = view.parent;
    }
    return { x, y };
  };
  let element: Element | null = null;
  if ("ref" in target) {
    const found = globalThis.codebotRefs?.get(target.ref)?.deref();
    element = found?.isConnected ? found : null;
  } else if ("css" in target) {
    try {
      for (const doc of documents) {
        element = doc.querySelector(target.css);
        if (element) break;
      }
    } catch {
      return { found: false, reason: "The CSS selector is not valid." };
    }
  } else if ("text" in target) {
    const wanted = target.text.replace(/\s+/g, " ").trim().toLowerCase();
    let loose: Element | null = null;
    for (const doc of documents) {
      for (const candidate of doc.querySelectorAll(input.interactive)) {
        if (!visible(candidate)) continue;
        const name = nameOf(candidate).toLowerCase();
        if (name === wanted) {
          element = candidate;
          break;
        }
        if (!loose && name.includes(wanted)) loose = candidate;
      }
      if (element) break;
    }
    element ??= loose;
    for (const doc of documents) {
      if (element || !doc.body) continue;
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (parent && visible(parent) && (node.textContent ?? "").toLowerCase().includes(wanted)) {
          element = parent.closest(input.interactive) ?? parent;
          break;
        }
      }
    }
  } else {
    let doc: Document = document;
    let x = target.x;
    let y = target.y;
    element = doc.elementFromPoint(x, y);
    for (let depth = 0; depth < 4; depth += 1) {
      while (element?.shadowRoot) {
        const inner = element.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === element) break;
        element = inner;
      }
      const inner =
        element instanceof HTMLIFrameElement || element instanceof HTMLFrameElement ? element.contentDocument : null;
      if (!element || !inner) break;
      const frame = element.getBoundingClientRect();
      x -= frame.left + element.clientLeft;
      y -= frame.top + element.clientTop;
      doc = inner;
      element = doc.elementFromPoint(x, y) ?? element;
      if (element === inner.documentElement || element === inner.body) break;
    }
  }
  if (!element) return { found: false };
  const fields = "input, textarea, select, [contenteditable=''], [contenteditable=true]";
  let field = element.matches(fields) ? element : (element.querySelector(fields) ?? element.closest(fields) ?? element);
  while (!field.matches(fields) && field.shadowRoot) {
    const inner = field.shadowRoot.querySelector(fields);
    if (!inner) break;
    field = inner;
  }
  const opaque = (node: Element) =>
    node.tagName === "IFRAME" ||
    node.tagName === "FRAME" ||
    node.tagName === "OBJECT" ||
    (!field.matches(fields) && node.tagName.includes("-") && !node.shadowRoot);
  const tokens = (field.getAttribute("autocomplete") ?? "").split(/\s+/);
  const found = element.closest("a[href]");
  const link = found && found instanceof viewOf(found).HTMLAnchorElement ? found : null;
  let x = 0;
  let y = 0;
  if ("x" in target) {
    x = target.x;
    y = target.y;
  } else {
    element.scrollIntoView({ block: "center", inline: "center" });
    const box = element.getBoundingClientRect();
    const offset = frameOffset(element.ownerDocument);
    x = offset.x + box.left + box.width / 2;
    y = offset.y + box.top + box.height / 2;
  }
  if (input.focus && field instanceof viewOf(field).HTMLElement) {
    field.focus();
    if (field instanceof viewOf(field).HTMLInputElement || field instanceof viewOf(field).HTMLTextAreaElement)
      field.select();
    else if (field.isContentEditable) {
      const range = field.ownerDocument.createRange();
      range.selectNodeContents(field);
      const selection = viewOf(field).getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }
  const role = element.getAttribute("role") ?? element.tagName.toLowerCase();
  const name = nameOf(element).slice(0, 80);
  return {
    found: true,
    x: Math.round(x),
    y: Math.round(y),
    label: name ? `${role} "${name}"` : role,
    href: link ? link.href : "",
    download: link ? link.hasAttribute("download") : false,
    password: field instanceof viewOf(field).HTMLInputElement && field.type === "password",
    payment: [element, field].some(opaque) || tokens.some((token) => token.startsWith("cc-")),
  };
}
