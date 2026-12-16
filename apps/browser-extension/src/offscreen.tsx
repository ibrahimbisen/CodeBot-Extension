import type { XReplyPayload } from "@codebot/contracts/browser-extension-x";
import { isDynamicRecord } from "@codebot/contracts/runtime-values";
import { formatLocale, resolveLocale } from "@codebot/i18n";
import { currentText, TextProvider } from "@codebot/ui/text";
import { render } from "@solidjs/web";
import { type ClientBrowserLink, createClientBrowserLink } from "./client-browser-link";
import { BROWSER_HOLD_MESSAGE } from "./client-browser-messages";
import { clearSession, readServerId, readSession, useStorageArea } from "./extension-storage";
import { createHostConnection, type HostConnection } from "./host-connection";
import { xSend, xStatus } from "./x-agent";
import {
  decodeXRequest,
  isStoredItems,
  STORAGE_MESSAGE,
  X_OFFSCREEN_MESSAGE,
  type XSendResult,
  type XStatusAnswer,
} from "./x-messages";

useStorageArea({
  get: async (keys) => {
    const answer = await chrome.runtime.sendMessage({ kind: STORAGE_MESSAGE, op: "get", keys });
    const items = isDynamicRecord(answer) ? answer.items : null;
    if (!isStoredItems(items)) throw new Error(currentText().t("extension.connection.requestFailed"));
    return items;
  },
  set: async (items) => {
    await chrome.runtime.sendMessage({ kind: STORAGE_MESSAGE, op: "set", items });
  },
  remove: async (keys) => {
    await chrome.runtime.sendMessage({ kind: STORAGE_MESSAGE, op: "remove", keys });
  },
});

const locale = resolveLocale("system", navigator.language);
const started = Promise.resolve().then(() => {
  const root = document.getElementById("root");
  if (root)
    render(() => <TextProvider locale={locale} formatLocale={formatLocale("system", navigator.language)} />, root);
});

interface Target {
  token: string;
  hostId: string;
  connection: HostConnection;
  capabilities: string[];
  link: ClientBrowserLink;
}

// A failed connection is not tried again at once. Each x.com tab asks about the server, and each try would make a new
// connection to it.
const FAILURE_HOLD_MS = 30_000;
let failure: { token: string; at: number; error: unknown } | null = null;
let target: Target | null = null;
let queue: Promise<unknown> = Promise.resolve();

function drop() {
  target?.link.dispose();
  void target?.connection.dispose();
  target = null;
}

async function currentTarget(): Promise<Target | null> {
  const session = await readSession();
  if (!session) {
    drop();
    return null;
  }
  const saved = await readServerId();
  if (target && target.token === session.token && (!saved || saved === target.hostId)) return target;
  drop();
  if (failure && failure.token === session.token && Date.now() - failure.at < FAILURE_HOLD_MS) throw failure.error;
  failure = null;
  let link: ClientBrowserLink | null = null;
  const connection = await createHostConnection(session, {
    event: (event) => link?.handleEvent(event),
    state: (update) => {
      if (update.state === "online") link?.refresh();
    },
    sessionEnded: () => {
      // The server refused the session: end it, or this page would try the dead token again and again.
      drop();
      void clearSession("ended").catch(() => undefined);
    },
  });
  try {
    const hosts = await connection.listHosts();
    const host = hosts.find((entry) => entry.hostId === saved) ?? hosts[0];
    if (!host) throw new Error(currentText().t("extension.connection.noServers"));
    const capabilities = await connection.connect(host);
    link = createClientBrowserLink({ request: connection.request, capabilities, ownComputer: host.role === "owner" });
    target = { token: session.token, hostId: host.hostId, connection, capabilities, link };
    return target;
  } catch (error) {
    failure = { token: session.token, at: Date.now(), error };
    await connection.dispose();
    throw error;
  }
}

async function status(): Promise<XStatusAnswer> {
  try {
    const current = await currentTarget();
    if (!current) return { ready: false, reason: "signed-out" };
    return await xStatus({
      hostId: current.hostId,
      request: current.connection.request,
      capabilities: current.capabilities,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, 160) : "";
    return { ready: false, reason: detail ? `server-failed (${detail})` : "server-failed" };
  }
}

async function send(payload: XReplyPayload, clientMessageId: string): Promise<XSendResult> {
  const { t } = currentText();
  try {
    const current = await currentTarget();
    if (!current) return { ok: false, error: t("extension.x.signedOut"), reached: false };
    return await xSend(
      { hostId: current.hostId, request: current.connection.request, capabilities: current.capabilities },
      payload,
      clientMessageId,
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : t("extension.chat.sendFailed"),
      reached: false,
    };
  }
}

function holdShared() {
  const work = queue
    .then(() => started)
    .then(async () => {
      if (!target) await currentTarget();
    });
  queue = work.catch(() => undefined);
}
window.setInterval(holdShared, 30_000);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (isDynamicRecord(message) && message.kind === BROWSER_HOLD_MESSAGE && !sender.tab) {
    holdShared();
    return undefined;
  }
  const request = decodeXRequest(message, X_OFFSCREEN_MESSAGE);
  if (!request || sender.tab || request.action === "rules") return undefined;
  const next = (): Promise<XStatusAnswer | XSendResult> =>
    request.action === "status" ? status() : send(request.payload, request.clientMessageId ?? crypto.randomUUID());
  const work = queue.then(() => started).then(next);
  queue = work.catch(() => undefined);
  void work.then(sendResponse, () => sendResponse({}));
  return true;
});
