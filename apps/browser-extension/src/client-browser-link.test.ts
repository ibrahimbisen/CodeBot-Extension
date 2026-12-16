import type { ClientBrowserCommandEvent } from "@codebot/contracts/team-protocol/client-browser-v1";
import type { TeamApiRequest } from "@codebot/team-client/team-api-requests";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClientBrowserLink } from "./client-browser-link";

const TAB = { id: "1", url: "https://a.test/", title: "A", active: true };
const COMMAND: ClientBrowserCommandEvent = {
  type: "client-browser-command",
  id: "c1",
  agentId: "a",
  agentName: "Ada",
  command: { kind: "snapshot", tabId: "1" },
};

const sent: { kind: string }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: async (message: { kind: string }) => {
        sent.push(message);
        return { sharing: true, tabs: [TAB] };
      },
      onMessage: { addListener: () => undefined, removeListener: () => undefined },
    },
    storage: { local: { set: async () => undefined, get: async () => ({}) } },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function make(passive: boolean) {
  const posts: { path: string; body: unknown }[] = [];
  const request: TeamApiRequest = async (_method, path, decode, body) => {
    posts.push({ path, body });
    return decode({});
  };
  const link = createClientBrowserLink({ request, capabilities: ["client-browser-v1"], ownComputer: true, passive });
  return { posts, link };
}

describe("one Chrome, one presence (NEW1)", () => {
  it("a passive link (the side panel) never posts the presence or runs a command", async () => {
    const { posts, link } = make(true);
    await vi.advanceTimersByTimeAsync(100);
    link.handleEvent(COMMAND);
    link.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(posts).toEqual([]);
    expect(sent.some((message) => message.kind === "codebot-browser-run")).toBe(false);
  });

  it("the active link posts the presence, and takes it back at once when it ends", async () => {
    const { posts, link } = make(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(posts[0]).toMatchObject({ path: "/v1/client-browser/presence", body: { sharing: true } });
    link.dispose();
    expect(posts.at(-1)).toEqual({ path: "/v1/client-browser/presence", body: { sharing: false, tabs: [] } });
  });
});
