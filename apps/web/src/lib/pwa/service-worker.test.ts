import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { OFFLINE_PAGE_PATH } from "./offline-page";

const SOURCE = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");

type Listener = (event: Record<string, unknown>) => void;

/** Runs public/sw.js against a fake worker scope and returns its listeners and fakes. */
function loadWorker({ fetchImpl }: { fetchImpl: (request: unknown) => Promise<Response> }) {
  const listeners = new Map<string, Listener>();
  const offline = new Response("<h1>You’re offline</h1>", {
    headers: { "content-type": "text/html" },
  });
  const cache = {
    add: vi.fn(async (_request: unknown) => undefined),
    match: vi.fn(async (url: string) => (url === OFFLINE_PAGE_PATH ? offline.clone() : undefined)),
  };
  const caches = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => ["lax-bid-offline-v0", "lax-bid-offline-v1", "other-cache"]),
    delete: vi.fn(async () => true),
  };
  const enable = vi.fn(async () => undefined);
  const self = {
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    registration: { navigationPreload: { enable } },
    location: { origin: "https://lax.bid" },
  };
  // In a worker, a relative Request resolves against the worker's origin.
  class WorkerRequest {
    readonly url: string;
    readonly cache: string | undefined;
    constructor(url: string, init?: { cache?: string }) {
      this.url = new URL(url, self.location.origin).href;
      this.cache = init?.cache;
    }
  }
  runInNewContext(SOURCE, {
    self,
    caches,
    fetch: fetchImpl,
    Request: WorkerRequest,
    Response,
    console,
  });
  return { listeners, cache, caches, enable };
}

/** Dispatches a fetch event and resolves with what the worker answered, or undefined if it passed. */
async function dispatchFetch(listener: Listener, mode: string, preloadResponse?: Response) {
  let answered: Promise<Response> | undefined;
  listener({
    request: { mode, url: "https://lax.bid/lots/1" },
    preloadResponse: Promise.resolve(preloadResponse),
    respondWith: (response: Promise<Response>) => {
      answered = response;
    },
  });
  return answered ? await answered : undefined;
}

describe("Bid service worker offline fallback", () => {
  it("keeps the offline page when it installs, fresh from the network", async () => {
    const { listeners, cache } = loadWorker({ fetchImpl: vi.fn() });
    const waits: Promise<unknown>[] = [];
    listeners.get("install")?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    const request = cache.add.mock.calls[0]?.[0] as unknown as { url: string; cache: string };
    expect(request.url).toBe(`https://lax.bid${OFFLINE_PAGE_PATH}`);
    expect(request.cache).toBe("reload");
  });

  it("drops older offline caches and turns on navigation preload when it activates", async () => {
    const { listeners, caches, enable } = loadWorker({ fetchImpl: vi.fn() });
    const waits: Promise<unknown>[] = [];
    listeners.get("activate")?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    expect(caches.delete).toHaveBeenCalledTimes(1);
    expect(caches.delete).toHaveBeenCalledWith("lax-bid-offline-v0");
    expect(enable).toHaveBeenCalled();
  });

  it("shows the page from the network when online", async () => {
    const page = new Response("lot page");
    const { listeners } = loadWorker({ fetchImpl: vi.fn(async () => page) });
    const answer = await dispatchFetch(listeners.get("fetch") as Listener, "navigate");
    expect(await answer?.text()).toBe("lot page");
  });

  it("uses the preloaded page when there is one", async () => {
    const fetchImpl = vi.fn();
    const { listeners } = loadWorker({ fetchImpl });
    const answer = await dispatchFetch(
      listeners.get("fetch") as Listener,
      "navigate",
      new Response("preloaded"),
    );
    expect(await answer?.text()).toBe("preloaded");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("shows the offline page when a page cannot be fetched", async () => {
    const { listeners } = loadWorker({
      fetchImpl: vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    });
    const answer = await dispatchFetch(listeners.get("fetch") as Listener, "navigate");
    expect(await answer?.text()).toContain("You’re offline");
  });

  it("leaves every request that is not a page to the network", async () => {
    const fetchImpl = vi.fn();
    const { listeners } = loadWorker({ fetchImpl });
    for (const mode of ["cors", "no-cors", "same-origin"]) {
      expect(await dispatchFetch(listeners.get("fetch") as Listener, mode)).toBeUndefined();
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
