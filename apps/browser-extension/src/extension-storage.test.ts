import { beforeEach, describe, expect, it } from "vitest";
import { SITES_KEY } from "./client-browser-messages";
import {
  clearSession,
  type ExtensionSession,
  hostKeys,
  readSession,
  saveSession,
  useStorageArea,
} from "./extension-storage";
import { OUTBOX_KEY } from "./x-outbox";

const items = new Map<string, chrome.storage.StoredValue>();

useStorageArea({
  get: async (keys) => {
    const names = keys === null ? [...items.keys()] : typeof keys === "string" ? [keys] : keys;
    return Object.fromEntries(names.flatMap((name) => (items.has(name) ? [[name, items.get(name) ?? null]] : [])));
  },
  set: async (next) => {
    for (const [key, value] of Object.entries(next)) items.set(key, value);
  },
  remove: async (keys) => {
    for (const key of typeof keys === "string" ? [keys] : keys) items.delete(key);
  },
});

const session = (id: string): ExtensionSession => ({
  token: `token-${id}`,
  user: { id, email: `${id}@example.com`, name: null, avatarUrl: null, analyticsEnabled: null, chatColor: null },
});

beforeEach(() => items.clear());

async function seed(): Promise<void> {
  await saveSession(session("one"));
  await hostKeys("one").set("host", "key-1");
  items.set(SITES_KEY, { "http://a.test": "always" });
  items.set(OUTBOX_KEY, []);
}

describe("sign out", () => {
  it("removes the host keys when the session ended, so that a new key can be trusted (EX6)", async () => {
    await seed();
    await clearSession("ended");
    expect(await readSession()).toBeNull();
    expect(await hostKeys("one").get("host")).toBeNull();
    expect(items.has(SITES_KEY)).toBe(true);
  });

  it("removes the allowed sites and the queued X posts when the person signs out (EX15)", async () => {
    await seed();
    await clearSession("user");
    expect(items.has(SITES_KEY)).toBe(false);
    expect(items.has(OUTBOX_KEY)).toBe(false);
    expect(await hostKeys("one").get("host")).toBeNull();
  });

  it("does not give the data of one account to another account (EX15)", async () => {
    await seed();
    await clearSession("ended");
    await saveSession(session("two"));
    expect(items.has(SITES_KEY)).toBe(false);
    expect(items.has(OUTBOX_KEY)).toBe(false);
  });

  it("keeps the data for the same account that signs in again", async () => {
    await seed();
    await clearSession("ended");
    await saveSession(session("one"));
    expect(items.has(SITES_KEY)).toBe(true);
  });
});
