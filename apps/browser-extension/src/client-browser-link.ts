import { isDynamicRecord } from "@codebot/contracts/runtime-values";
import {
  CLIENT_BROWSER_CAPABILITY,
  CLIENT_BROWSER_EVENT,
  CLIENT_BROWSER_ROUTES,
  type ClientBrowserAnswer,
  type ClientBrowserCommandEvent,
  type ClientBrowserPresence,
  decodeClientBrowserAnswer,
  decodeClientBrowserPresence,
} from "@codebot/contracts/team-protocol/client-browser-v1";
import type { RemoteTeamEvent } from "@codebot/team-client/remote-peer";
import type { TeamApiRequest } from "@codebot/team-client/team-api-requests";
import { currentText } from "@codebot/ui/text";
import { BROWSER_CHANGED_MESSAGE, BROWSER_PRESENCE_MESSAGE, BROWSER_RUN_MESSAGE } from "./client-browser-messages";
import { savePresenceAck } from "./extension-storage";

const HEARTBEAT_MS = 30_000;
const PRESENCE_GAP_MS = 5_000;
const REPEAT_PRESENCE_MS = 25_000;

export interface ClientBrowserLink {
  handleEvent: (event: RemoteTeamEvent) => void;
  refresh: () => void;
  dispose: () => void;
}

export function createClientBrowserLink(options: {
  request: TeamApiRequest;
  capabilities: readonly string[];
  /** True when the person is the owner of the computer. Only then does the tab list go out without a choice. */
  ownComputer: boolean;
  onPresence?: (presence: ClientBrowserPresence) => void;
  /**
   * Only one page of the extension (the offscreen document) tells the host about this Chrome and runs its commands.
   * A passive link only reads the presence, for the screen. With two active links the host would list one Chrome twice,
   * and a command could go to a page that has closed.
   */
  passive?: boolean;
}): ClientBrowserLink {
  const supported = options.capabilities.includes(CLIENT_BROWSER_CAPABILITY);
  let disposed = false;
  let shared = false;
  let lastPosted = "";
  let lastPostedAt = 0;
  let trailing: ReturnType<typeof setTimeout> | undefined;
  let sending: Promise<void> = Promise.resolve();

  async function syncNow(): Promise<void> {
    const presence = decodeClientBrowserPresence(
      await chrome.runtime.sendMessage({ kind: BROWSER_PRESENCE_MESSAGE, ownComputer: options.ownComputer }),
    );
    if (disposed) return;
    options.onPresence?.(presence);
    if (options.passive || !supported || (!presence.sharing && !shared)) return;
    const body = { sharing: presence.sharing, tabs: presence.tabs.map((tab) => ({ ...tab })) };
    const text = JSON.stringify(body);
    const since = Date.now() - lastPostedAt;
    if (text === lastPosted && since < REPEAT_PRESENCE_MS) return;
    if (since < PRESENCE_GAP_MS && presence.sharing === shared) {
      clearTimeout(trailing);
      trailing = setTimeout(sync, PRESENCE_GAP_MS - since);
      return;
    }
    await options.request("POST", CLIENT_BROWSER_ROUTES.presence, () => undefined, body);
    lastPosted = text;
    lastPostedAt = Date.now();
    shared = presence.sharing;
    await savePresenceAck({ sharing: presence.sharing, tabs: presence.tabs.length, at: Date.now() });
  }

  function sync(): void {
    sending = sending.then(syncNow).catch(() => undefined);
  }

  async function run(event: ClientBrowserCommandEvent): Promise<void> {
    const { t } = currentText();
    let answer: ClientBrowserAnswer;
    try {
      answer = decodeClientBrowserAnswer(
        await chrome.runtime.sendMessage({
          kind: BROWSER_RUN_MESSAGE,
          event,
          labels: {
            title: t("extension.browser.notification.title", { agent: event.agentName }),
            body: t("extension.browser.notification.body"),
            working: t("extension.browser.overlay.working", { agent: event.agentName }),
          },
        }),
      );
      if (answer.id !== event.id) throw new Error("Another command.");
    } catch {
      answer = { id: event.id, ok: false, code: "failed", error: "The extension could not run the command." };
    }
    await options.request("POST", CLIENT_BROWSER_ROUTES.result, () => undefined, answer).catch(() => undefined);
  }

  const changed = (message: unknown) => {
    if (isDynamicRecord(message) && message.kind === BROWSER_CHANGED_MESSAGE) sync();
    return undefined;
  };
  chrome.runtime.onMessage.addListener(changed);
  const heartbeat = setInterval(sync, HEARTBEAT_MS);
  sync();

  return {
    handleEvent(event) {
      if (options.passive || !supported || disposed || event.type !== CLIENT_BROWSER_EVENT) return;
      void run(event);
    },
    refresh() {
      lastPosted = "";
      lastPostedAt = 0;
      sync();
    },
    dispose() {
      disposed = true;
      // The host would keep this Chrome listed for up to 75 s, and send commands to it.
      if (shared && !options.passive)
        void options
          .request("POST", CLIENT_BROWSER_ROUTES.presence, () => undefined, { sharing: false, tabs: [] })
          .catch(() => undefined);
      clearInterval(heartbeat);
      clearTimeout(trailing);
      chrome.runtime.onMessage.removeListener(changed);
    },
  };
}
