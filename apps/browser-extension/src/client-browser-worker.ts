import { isDynamicRecord, isNumber, isString } from "@codebot/contracts/runtime-values";
import {
  CLIENT_BROWSER_COMMAND_TIMEOUT_MS,
  CLIENT_BROWSER_LIMITS,
  type ClientBrowserAnswer,
  type ClientBrowserCommandEvent,
  type ClientBrowserPresence,
  type ClientTab,
} from "@codebot/contracts/team-protocol/client-browser-v1";
import { track } from "./analytics";
import { BrowserCommandError, clientTab, installExecutor, isWebUrl, runCommand } from "./client-browser-executor";
import {
  ASKS_KEY,
  type AskChoice,
  type AskKind,
  type AskLabels,
  BROWSER_ANSWER_MESSAGE,
  BROWSER_CHANGED_MESSAGE,
  BROWSER_HOLD_MESSAGE,
  BROWSER_PRESENCE_MESSAGE,
  BROWSER_RUN_MESSAGE,
  type BrowserAsk,
  CODEBOT_GROUP_TITLE,
  decodeAnswer,
  decodeAsks,
  decodeRunRequest,
  decodeShareTabs,
  decodeSites,
  SHARE_TABS_KEY,
  SHARING_KEY,
  SITES_KEY,
} from "./client-browser-messages";

const ASK_WAIT_MS = 100_000;
const DEADLINE_MARGIN_MS = 10_000;
const LATE = "The command took too long, and the agent was told that it did not run.";
const NOT_VALID =
  "The extension did not accept the command. A URL must start with http or https, wait_for takes at most 30000 ms, and a target has one of the keys ref, css, text or x and y.";
const IDLE_GRACE_MS = 5_000;

function lateAnswer(id: string): ClientBrowserAnswer {
  return { id, ok: false, code: "timeout", error: LATE };
}
const KEEP_ALIVE_MS = 20_000;
const GROUP_COLOR = "pink";
const CHANGE_DELAY_MS = 400;
const ASK_NOTIFICATION = "codebot-browser-ask-";
const DOWNLOAD_GUARD_MS = 30_000;
const DOWNLOAD_START_MS = 500;
const DOWNLOAD_LINK_START_MS = 3_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface DownloadGuard {
  event: ClientBrowserCommandEvent;
  labels: AskLabels;
  until: number;
  allowed: number;
  outcomes: Promise<string>[] | null;
}

function siteOf(url: string): string | null {
  return isWebUrl(url) && URL.canParse(url) ? new URL(url).origin : null;
}

interface Options {
  panelOpen: () => boolean;
  hasSession: () => Promise<boolean>;
  ensureOffscreen: () => Promise<void>;
}

export interface ClientBrowserWorker {
  panelClosed: () => void;
  /** True while a command from an agent runs or waits for the person. */
  busy: () => boolean;
  /** Resolves when no command runs, and the answer of the last one has had time to leave. */
  idle: () => Promise<void>;
}

function fromExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  return Boolean(sender.url?.startsWith(chrome.runtime.getURL("")));
}

async function savedGroupId(): Promise<number | null> {
  const value = (await chrome.storage.local.get(SHARING_KEY))[SHARING_KEY];
  return isDynamicRecord(value) && isNumber(value.groupId) ? value.groupId : null;
}

async function findGroup(saved: number | null): Promise<number | null> {
  if (saved !== null) {
    const group = await chrome.tabGroups.get(saved).catch(() => null);
    if (group) return group.id;
  }
  return (await chrome.tabGroups.query({ title: CODEBOT_GROUP_TITLE }))[0]?.id ?? null;
}

async function sharedGroupId(): Promise<number | null> {
  const saved = await savedGroupId();
  const groupId = await findGroup(saved);
  if (groupId !== saved) await chrome.storage.local.set({ [SHARING_KEY]: { groupId } });
  return groupId;
}

/**
 * The tab list that the host gets. The person can switch it on or off. When the person did not choose, the list goes
 * only to a computer of the person, never to the computer of someone else.
 */
async function presence(ownComputer: boolean): Promise<ClientBrowserPresence> {
  const chosen = decodeShareTabs((await chrome.storage.local.get(SHARE_TABS_KEY))[SHARE_TABS_KEY]);
  if (!(chosen ?? ownComputer)) return { sharing: false, tabs: [] };
  const [current] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const rank = (tab: chrome.tabs.Tab) => (tab.id === current?.id ? Number.MAX_SAFE_INTEGER : (tab.lastAccessed ?? 0));
  const tabs = (await chrome.tabs.query({})).filter((tab) => isWebUrl(tab.url));
  return {
    sharing: true,
    tabs: tabs
      .sort((left, right) => rank(right) - rank(left))
      .flatMap((tab) => clientTab(tab) ?? [])
      .slice(0, CLIENT_BROWSER_LIMITS.tabs),
  };
}

async function addToGroup(tabId: number): Promise<number | null> {
  const tab = await chrome.tabs.get(tabId);
  if (tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE) return null;
  const [inWindow] = await chrome.tabGroups.query({ title: CODEBOT_GROUP_TITLE, windowId: tab.windowId });
  const next = inWindow
    ? await chrome.tabs.group({ tabIds: [tabId], groupId: inWindow.id })
    : await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId: tab.windowId } });
  await chrome.tabGroups.update(next, { title: CODEBOT_GROUP_TITLE, color: GROUP_COLOR });
  await chrome.storage.local.set({ [SHARING_KEY]: { groupId: next } });
  return next;
}

async function approvedSites(): Promise<string[]> {
  return decodeSites((await chrome.storage.local.get(SITES_KEY))[SITES_KEY]);
}

async function readAsks(): Promise<BrowserAsk[]> {
  return decodeAsks((await chrome.storage.local.get(ASKS_KEY))[ASKS_KEY]);
}

async function writeAsks(asks: BrowserAsk[]): Promise<void> {
  if (asks.length) await chrome.storage.local.set({ [ASKS_KEY]: asks.map((ask) => ({ ...ask })) });
  else await chrome.storage.local.remove(ASKS_KEY);
}

// Asks of different tabs run at the same time. One change at a time keeps them from overwriting each other.
let asksChange: Promise<unknown> = Promise.resolve();

function changeAsks(change: (asks: BrowserAsk[]) => BrowserAsk[]): Promise<void> {
  const next = asksChange.then(async () => writeAsks(change(await readAsks())));
  asksChange = next.catch(() => undefined);
  return next;
}

export function startClientBrowser(options: Options): ClientBrowserWorker {
  installExecutor();
  const waiting = new Map<string, (choice: AskChoice | "timeout") => void>();
  // One queue for each tab (and for the open commands of each agent), so that a question on one tab does not block
  // the other tabs.
  const queues = new Map<string, Promise<unknown>>();
  let running = 0;
  let idleWaiters: (() => void)[] = [];
  let changeTimer: ReturnType<typeof setTimeout> | undefined;
  const downloadGuards = new Map<string, DownloadGuard>();
  const deadlines = new Map<string, number>();

  function guardSite(site: string, event: ClientBrowserCommandEvent, labels: AskLabels): DownloadGuard {
    const guard = downloadGuards.get(site) ?? { event, labels, until: 0, allowed: 0, outcomes: null };
    guard.event = event;
    guard.labels = labels;
    guard.until = Date.now() + DOWNLOAD_GUARD_MS;
    downloadGuards.set(site, guard);
    return guard;
  }

  async function hold(): Promise<void> {
    if (options.panelOpen() || !(await options.hasSession())) return;
    await options.ensureOffscreen();
    await chrome.runtime.sendMessage({ kind: BROWSER_HOLD_MESSAGE }).catch(() => undefined);
  }

  function changed(): void {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => {
      void (async () => {
        await chrome.runtime.sendMessage({ kind: BROWSER_CHANGED_MESSAGE }).catch(() => undefined);
        await hold();
      })();
    }, CHANGE_DELAY_MS);
  }

  async function notify(ask: BrowserAsk, labels: AskLabels): Promise<void> {
    await chrome.notifications
      .create(`${ASK_NOTIFICATION}${ask.id}`, {
        type: "basic",
        iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
        title: labels.title,
        message: `${labels.body}\n${ask.site}`,
      })
      .catch(() => undefined);
  }

  function ask(entry: BrowserAsk, labels: AskLabels, waitMs: number): Promise<AskChoice | "timeout"> {
    return new Promise((resolve) => {
      const keepAlive = setInterval(
        () => void chrome.storage.local.get(ASKS_KEY).catch(() => undefined),
        KEEP_ALIVE_MS,
      );
      const timer = setTimeout(() => finish("timeout"), waitMs);
      function finish(choice: AskChoice | "timeout") {
        if (!waiting.delete(entry.id)) return;
        clearInterval(keepAlive);
        clearTimeout(timer);
        void chrome.notifications.clear(`${ASK_NOTIFICATION}${entry.id}`).catch(() => undefined);
        void changeAsks((asks) => asks.filter((item) => item.id !== entry.id))
          .catch(() => undefined)
          .finally(() => resolve(choice));
      }
      waiting.set(entry.id, finish);
      void changeAsks((asks) => [...asks, entry])
        .then(() => (options.panelOpen() ? undefined : notify(entry, labels)))
        .catch(() => finish("timeout"));
    });
  }

  async function allow(
    event: ClientBrowserCommandEvent,
    labels: AskLabels,
    kind: AskKind,
    url: string,
    detail: string,
  ): Promise<void> {
    if (!isWebUrl(url) || !URL.canParse(url))
      throw new BrowserCommandError("failed", "Agents can use only web pages (http and https).");
    const site = new URL(url).origin;
    guardSite(site, event, labels);
    if (kind === "site" && (await approvedSites()).includes(site)) return;
    const deadline = deadlines.get(event.id) ?? Number.POSITIVE_INFINITY;
    if (Date.now() >= deadline) throw new BrowserCommandError("timeout", LATE);
    const choice = await ask(
      {
        id: crypto.randomUUID(),
        agentName: event.agentName,
        site,
        kind,
        action: event.command.kind,
        detail: detail.slice(0, 300),
      },
      labels,
      Math.min(ASK_WAIT_MS, deadline - Date.now()),
    );
    void track("browser_sharing_ask", { kind, choice });
    if ((choice === "once" || choice === "always") && Date.now() >= deadline)
      throw new BrowserCommandError("timeout", LATE);
    if (choice === "timeout")
      throw new BrowserCommandError("timeout", "The person did not answer in time. Ask the person in the chat first.");
    if (choice === "deny") throw new BrowserCommandError("denied", "The person denied it.");
    if (choice === "always" && kind === "site") {
      const stored = (await chrome.storage.local.get(SITES_KEY))[SITES_KEY];
      const sites = isDynamicRecord(stored) ? stored : {};
      await chrome.storage.local.set({ [SITES_KEY]: { ...sites, [site]: "always" } });
    }
  }

  async function watchDownloads(
    event: ClientBrowserCommandEvent,
    labels: AskLabels,
    url: string,
    allowed: boolean,
    action: () => Promise<void>,
  ): Promise<string[]> {
    const site = siteOf(url);
    if (!site) {
      await action();
      return [];
    }
    const guard = guardSite(site, event, labels);
    const outcomes: Promise<string>[] = [];
    guard.allowed = allowed ? 1 : 0;
    guard.outcomes = outcomes;
    try {
      await action();
      const deadline = Date.now() + (allowed ? DOWNLOAD_LINK_START_MS : DOWNLOAD_START_MS);
      while (!outcomes.length && Date.now() < deadline) await sleep(100);
      return await Promise.all(outcomes);
    } finally {
      if (guard.outcomes === outcomes) guard.outcomes = null;
      guard.allowed = 0;
    }
  }

  function guardOf(item: chrome.downloads.DownloadItem): DownloadGuard | null {
    for (const url of [item.referrer, item.finalUrl, item.url]) {
      const site = siteOf(url);
      const guard = site ? downloadGuards.get(site) : undefined;
      if (guard && guard.until > Date.now()) return guard;
    }
    return null;
  }

  async function execute(event: ClientBrowserCommandEvent, labels: AskLabels): Promise<ClientBrowserAnswer> {
    const fail = (code: BrowserCommandError["code"], error: string): ClientBrowserAnswer => ({
      id: event.id,
      ok: false,
      code,
      error: error.slice(0, CLIENT_BROWSER_LIMITS.error),
    });
    try {
      const result = await runCommand(event.command, {
        groupId: await sharedGroupId(),
        allow: (kind, url, detail) => allow(event, labels, kind, url, detail),
        approved: async (url) => {
          const site = siteOf(url);
          return site !== null && (await approvedSites()).includes(site);
        },
        addToGroup: async (tabId) => {
          await addToGroup(tabId);
        },
        watchDownloads: (url, allowed, action) => watchDownloads(event, labels, url, allowed, action),
        workingLabel: labels.working,
      });
      return { id: event.id, ok: true, result };
    } catch (error) {
      if (error instanceof BrowserCommandError) return fail(error.code, error.message);
      return fail("failed", error instanceof Error ? error.message : "");
    }
  }

  function run(event: ClientBrowserCommandEvent, labels: AskLabels): Promise<ClientBrowserAnswer> {
    const deadline = Date.now() + CLIENT_BROWSER_COMMAND_TIMEOUT_MS - DEADLINE_MARGIN_MS;
    deadlines.set(event.id, deadline);
    const key = event.command.kind === "open" ? `agent:${event.agentId}` : `tab:${event.command.tabId}`;
    running += 1;
    const work = (queues.get(key) ?? Promise.resolve())
      .then(() => (Date.now() >= deadline ? lateAnswer(event.id) : execute(event, labels)))
      .finally(() => {
        deadlines.delete(event.id);
        running -= 1;
        if (running === 0) {
          const waiters = idleWaiters;
          idleWaiters = [];
          for (const wake of waiters) wake();
        }
      });
    const tail = work.catch(() => undefined);
    queues.set(key, tail);
    void tail.then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    return work;
  }

  async function idle(): Promise<void> {
    while (running > 0) await new Promise<void>((resolve) => idleWaiters.push(resolve));
    await sleep(IDLE_GRACE_MS);
    if (running > 0) await idle();
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isDynamicRecord(message) || !fromExtensionPage(sender)) return undefined;
    if (message.kind === BROWSER_RUN_MESSAGE) {
      const request = decodeRunRequest(message);
      if (!request) {
        const id = isDynamicRecord(message.event) ? message.event.id : null;
        if (!isString(id) || id.length < 1 || id.length > CLIENT_BROWSER_LIMITS.commandId) return undefined;
        const answer: ClientBrowserAnswer = { id, ok: false, code: "failed", error: NOT_VALID };
        sendResponse(answer);
        return undefined;
      }
      void run(request.event, request.labels).then(sendResponse, () => sendResponse({}));
      return true;
    }
    if (message.kind === BROWSER_PRESENCE_MESSAGE) {
      void presence(message.ownComputer === true).then(
        (value) => sendResponse({ sharing: value.sharing, tabs: value.tabs.map((tab: ClientTab) => ({ ...tab })) }),
        () => sendResponse({ sharing: false, tabs: [] }),
      );
      return true;
    }
    const answer = message.kind === BROWSER_ANSWER_MESSAGE ? decodeAnswer(message) : null;
    if (answer) waiting.get(answer.id)?.(answer.choice);
    return undefined;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && SHARE_TABS_KEY in changes) changed();
  });
  chrome.tabs.onUpdated.addListener((_tabId, change) => {
    if (change.groupId !== undefined || change.url || change.title) changed();
  });
  chrome.tabs.onRemoved.addListener(() => changed());
  chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
    const guard = guardOf(item);
    if (!guard) {
      suggest();
      return undefined;
    }
    const name = item.filename.split(/[\\/]/u).pop() || item.finalUrl || item.url;
    const page = isWebUrl(item.referrer) ? item.referrer : item.finalUrl || item.url;
    let decision: Promise<void>;
    if (guard.allowed > 0) {
      guard.allowed -= 1;
      decision = Promise.resolve();
    } else decision = allow(guard.event, guard.labels, "download", page, name);
    const outcome = decision.then(
      () => {
        suggest();
        return `The person allowed the download of ${name}.`;
      },
      async (error: unknown) => {
        await chrome.downloads.cancel(item.id).catch(() => undefined);
        suggest();
        const code = error instanceof BrowserCommandError ? error.code : "failed";
        return `The download of ${name} did not start: ${code === "denied" ? "the person denied it" : code === "timeout" ? "the person did not answer" : "it failed"}.`;
      },
    );
    guard.outcomes?.push(outcome);
    return true;
  });
  chrome.tabs.onActivated.addListener(() => changed());
  chrome.notifications.onClicked.addListener((id) => {
    if (id.startsWith(ASK_NOTIFICATION))
      void chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT }).catch(() => undefined);
  });

  void chrome.storage.local.remove(ASKS_KEY).catch(() => undefined);
  setTimeout(() => void hold().catch(() => undefined), 2_000);

  return {
    panelClosed: () => {
      setTimeout(() => void hold().catch(() => undefined), 1_000);
    },
    busy: () => running > 0,
    idle,
  };
}
