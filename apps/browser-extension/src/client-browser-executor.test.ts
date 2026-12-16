import type { ClientBrowserCommand } from "@codebot/contracts/team-protocol/client-browser-v1";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BrowserCommandError, type CommandContext, installExecutor, runCommand } from "./client-browser-executor";
import type { AskKind } from "./client-browser-messages";

// The executor talks to Chrome only through the `chrome` global. This fake keeps one tab and records each call.
const SITE_A = "http://a.test";
const SITE_B = "http://b.test";

interface FakeTab {
  id: number;
  url: string;
  title: string;
  active: boolean;
  status: string;
}

interface FakeChrome {
  tab: FakeTab;
  /** The address that the page itself reports (location.origin). */
  pageOrigin: string;
  calls: string[];
  detachListeners: ((source: { tabId?: number }, reason: string) => void)[];
  /** Runs before each Runtime.evaluate answer. */
  beforeEvaluate: () => void;
  onGoBack: () => void;
}

const fake: FakeChrome = {
  tab: { id: 1, url: `${SITE_A}/`, title: "A", active: true, status: "complete" },
  pageOrigin: SITE_A,
  calls: [],
  detachListeners: [],
  beforeEvaluate: () => undefined,
  onGoBack: () => undefined,
};

const NO_FRAMES: string[] = [];
const SNAPSHOT_VALUE = {
  pdf: false,
  title: "A",
  url: `${SITE_A}/`,
  elements: "",
  frames: NO_FRAMES,
  text: "page text",
  scrollY: 0,
  height: 100,
  viewport: 100,
};

const stored = new Map<string, chrome.storage.StoredValue>();
const SAVED_STOP = "codebot.client-browser.stopped.v1";
const sessionStorageFake = {
  get: async (key: string) => ({ [key]: stored.get(key) ?? null }),
  set: async (items: { [key: string]: chrome.storage.StoredValue }) => {
    for (const [key, value] of Object.entries(items)) stored.set(key, value);
  },
};

function evaluate(expression: string) {
  fake.beforeEvaluate();
  const guard = /^location\.origin === ("[^"]*") \?/u.exec(expression);
  if (guard && JSON.parse(guard[1] ?? '""') !== fake.pageOrigin) return { result: { value: { originChanged: true } } };
  if (expression.includes("codebotRefIds")) return { result: { value: SNAPSHOT_VALUE } };
  if (expression.includes("frameOffset"))
    return {
      result: {
        value: { found: true, x: 5, y: 5, label: "link", href: "", download: true, password: false, payment: false },
      },
    };
  return { result: { value: { done: true } } };
}

beforeAll(() => {
  vi.stubGlobal("chrome", {
    storage: { session: sessionStorageFake },
    tabs: {
      get: async () => ({ ...fake.tab }),
      goBack: async () => {
        fake.calls.push("goBack");
        fake.onGoBack();
      },
      onRemoved: { addListener: () => undefined },
    },
    debugger: {
      attach: async () => {
        fake.calls.push("attach");
      },
      detach: async () => {
        fake.calls.push("detach");
      },
      sendCommand: async (_target: { tabId: number }, method: string, params?: { expression?: string }) => {
        fake.calls.push(method);
        if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "frame" } } };
        if (method === "Page.createIsolatedWorld") return { executionContextId: 7 };
        if (method === "Runtime.evaluate") return evaluate(params?.expression ?? "");
        return {};
      },
      onDetach: {
        addListener: (listener: (source: { tabId?: number }, reason: string) => void) =>
          fake.detachListeners.push(listener),
      },
    },
  });
  installExecutor();
});

afterEach(() => {
  // Let go of the tab the way Chrome does, so that the next test starts with no attached tab.
  for (const listener of fake.detachListeners) listener({ tabId: fake.tab.id }, "target_closed");
  fake.tab = { id: fake.tab.id + 1, url: `${SITE_A}/`, title: "A", active: true, status: "complete" };
  fake.pageOrigin = SITE_A;
  fake.calls = [];
  fake.beforeEvaluate = () => undefined;
  fake.onGoBack = () => undefined;
});

function context(allow: (kind: AskKind, url: string) => Promise<void> = async () => undefined): CommandContext {
  return {
    groupId: null,
    allow: async (kind, url) => allow(kind, url),
    approved: async () => false,
    addToGroup: async () => undefined,
    watchDownloads: async (_url, _allowed, action) => {
      await action();
      return [];
    },
    workingLabel: "Agent works",
  };
}

const snapshot = (): ClientBrowserCommand => ({ kind: "snapshot", tabId: String(fake.tab.id) });

async function failure(work: Promise<unknown>): Promise<BrowserCommandError> {
  try {
    await work;
  } catch (error) {
    if (error instanceof BrowserCommandError) return error;
    throw error;
  }
  throw new Error("The command did not fail.");
}

describe("the person allowed one site (EX3)", () => {
  it("reads the page of the site that was allowed", async () => {
    const result = await runCommand(snapshot(), context());
    expect(result.text).toContain("page text");
  });

  it("does nothing when the tab moved to another site while the ask waited", async () => {
    const moved = context(async () => {
      fake.tab = { ...fake.tab, url: `${SITE_B}/other.html` };
    });
    const error = await failure(runCommand(snapshot(), moved));
    expect(error.message).toContain("moved to another site");
    expect(fake.calls).not.toContain("attach");
    expect(fake.calls).not.toContain("Runtime.evaluate");
  });

  it("does not run a page script on a page that is on another site than the tab says", async () => {
    // The tab address has not changed yet, but the page that answers is on another site.
    fake.pageOrigin = SITE_B;
    const error = await failure(runCommand(snapshot(), context()));
    expect(error.message).toContain("moved to another site");
  });

  it("does not click after a later question when the tab moved", async () => {
    const asked: AskKind[] = [];
    const error = await failure(
      runCommand(
        { kind: "click", tabId: String(fake.tab.id), target: { css: "#get" } },
        context(async (kind) => {
          asked.push(kind);
          if (kind === "download") fake.tab = { ...fake.tab, url: `${SITE_B}/` };
        }),
      ),
    );
    expect(asked).toEqual(["site", "download"]);
    expect(error.message).toContain("moved to another site");
    expect(fake.calls).not.toContain("Input.dispatchMouseEvent");
  });

  it("gives no title or address of a site that nobody allowed after back", async () => {
    fake.onGoBack = () => {
      fake.tab = { ...fake.tab, url: `${SITE_B}/secret`, title: "Secret" };
    };
    const result = await runCommand({ kind: "navigate", tabId: String(fake.tab.id), direction: "back" }, context());
    expect(result.tab).toBeNull();
    expect(result.text).not.toContain("Secret");
    expect(result.text).toContain("moved to another site");
  });
});

describe("the person pressed Cancel on the Chrome bar (EX5)", () => {
  function cancel(tabId: number): void {
    for (const listener of fake.detachListeners) listener({ tabId }, "canceled_by_user");
  }

  it("asks again before the next attach", async () => {
    await runCommand(snapshot(), context());
    expect(fake.calls.filter((call) => call === "attach")).toHaveLength(1);
    cancel(fake.tab.id);
    const asked: AskKind[] = [];
    await runCommand(
      snapshot(),
      context(async (kind) => {
        asked.push(kind);
        // The question comes before Chrome attaches again.
        expect(fake.calls.filter((call) => call === "attach")).toHaveLength(1);
      }),
    );
    expect(asked).toEqual(["site", "resume"]);
    expect(fake.calls.filter((call) => call === "attach")).toHaveLength(2);
  });

  it("does not attach again when the person says no", async () => {
    await runCommand(snapshot(), context());
    cancel(fake.tab.id);
    const error = await failure(
      runCommand(
        snapshot(),
        context(async (kind) => {
          if (kind === "resume") throw new BrowserCommandError("denied", "The person denied it.");
        }),
      ),
    );
    expect(error.code).toBe("denied");
    expect(fake.calls.filter((call) => call === "attach")).toHaveLength(1);
  });

  it("fails the command that runs at that moment with denied", async () => {
    fake.beforeEvaluate = () => {
      cancel(fake.tab.id);
      throw new Error("Detached while handling command.");
    };
    const error = await failure(runCommand(snapshot(), context()));
    expect(error.code).toBe("denied");
  });
});

describe("the stop survives a restart of the background worker (EX5)", () => {
  it("does not ask to resume for a command that was running when the person pressed Cancel", async () => {
    const asked: AskKind[] = [];
    const error = await failure(
      runCommand(
        snapshot(),
        context(async (kind) => {
          asked.push(kind);
          for (const listener of fake.detachListeners) listener({ tabId: fake.tab.id }, "canceled_by_user");
        }),
      ),
    );
    expect(error.code).toBe("denied");
    expect(asked).toEqual(["site"]);
    expect(fake.calls).not.toContain("attach");
  });
  it("still asks to resume after the module loads again, and stops the running command", async () => {
    await runCommand(snapshot(), context());
    const tabId = fake.tab.id;
    for (const listener of fake.detachListeners) listener({ tabId }, "canceled_by_user");
    expect(stored.get(SAVED_STOP)).toContain(tabId);
    vi.resetModules();
    fake.detachListeners = [];
    const fresh = await import("./client-browser-executor");
    fresh.installExecutor();
    const asked: AskKind[] = [];
    await fresh.runCommand(
      { kind: "snapshot", tabId: String(tabId) },
      context(async (kind) => {
        asked.push(kind);
      }),
    );
    expect(asked).toEqual(["site", "resume"]);
    expect(stored.get(SAVED_STOP)).not.toContain(tabId);
  });
});

describe("a frame from another site (EX7)", () => {
  it("says in the snapshot that the frame is there and cannot be read", async () => {
    const before = SNAPSHOT_VALUE.frames;
    SNAPSHOT_VALUE.frames = ["https://pay.example"];
    try {
      const result = await runCommand(snapshot(), context());
      expect(result.text).toContain("a frame from another site (https://pay.example)");
      expect(result.text).toContain("cannot read");
    } finally {
      SNAPSHOT_VALUE.frames = before;
    }
  });
});

describe("a key that Chrome does not know (EX16)", () => {
  it("fails before any question to the person", async () => {
    const asked: AskKind[] = [];
    const error = await failure(
      runCommand(
        { kind: "press", tabId: String(fake.tab.id), key: "Hyper+Q" },
        context(async (kind) => {
          asked.push(kind);
        }),
      ),
    );
    expect(error.message).toContain("Unknown modifier");
    expect(asked).toEqual([]);
  });
});
