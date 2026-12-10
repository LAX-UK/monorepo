import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { OFFLINE_PAGE_PATH } from "./offline-page";

const SOURCE = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");

type Listener = (event: Record<string, unknown>) => void;

/** Runs public/sw.js against a fake worker scope and returns its listeners and fakes. */
function loadWorker({
  fetchImpl,
  cached = true,
  addFails = false,
}: {
  fetchImpl: (request: unknown) => Promise<Response>;
  /** Whether the offline page is already in the cache. */
  cached?: boolean;
  /** Whether fetching the offline page into the cache fails (a deploy race, a CDN error). */
  addFails?: boolean;
}) {
  const listeners = new Map<string, Listener>();
  const offline = new Response("<h1>You’re offline</h1>", {
    headers: { "content-type": "text/html" },
  });
  const stored = new Map<string, Response>(cached ? [[OFFLINE_PAGE_PATH, offline]] : []);
  const cache = {
    add: vi.fn(async (request: { url: string }) => {
      if (addFails) throw new TypeError("Failed to fetch");
      stored.set(new URL(request.url).pathname, offline);
    }),
    match: vi.fn(async (url: string) => stored.get(url)?.clone()),
  };
  const caches = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => [
      "lax-bid-offline-v0",
      "lax-bid-offline-v1",
      "lax-bid-offline-v2",
      "other-cache",
    ]),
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
  const waits: Promise<unknown>[] = [];
  listener({
    request: { mode, url: "https://lax.bid/lots/1" },
    preloadResponse: Promise.resolve(preloadResponse),
    respondWith: (response: Promise<Response>) => {
      answered = response;
    },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  });
  const response = answered ? await answered : undefined;
  await Promise.all(waits);
  return response;
}

/** Dispatches an install or activate event and resolves once its work settles, or rejects. */
async function dispatchLifecycle(listener: Listener | undefined) {
  const waits: Promise<unknown>[] = [];
  listener?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);
}

describe("Bid service worker offline fallback", () => {
  it("keeps the offline page when it installs, fresh from the network", async () => {
    const { listeners, cache } = loadWorker({ fetchImpl: vi.fn(), cached: false });
    const waits: Promise<unknown>[] = [];
    listeners.get("install")?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    const request = cache.add.mock.calls[0]?.[0] as unknown as { url: string; cache: string };
    expect(request.url).toBe(`https://lax.bid${OFFLINE_PAGE_PATH}`);
    expect(request.cache).toBe("reload");
  });

  it("still installs when the offline page cannot be fetched, so push keeps working", async () => {
    const { listeners, cache } = loadWorker({ fetchImpl: vi.fn(), cached: false, addFails: true });
    await expect(dispatchLifecycle(listeners.get("install"))).resolves.toBeUndefined();
    expect(cache.add).toHaveBeenCalledTimes(1);
  });

  it("tries again for a missing offline page when it activates", async () => {
    const { listeners, cache } = loadWorker({ fetchImpl: vi.fn(), cached: false });
    await dispatchLifecycle(listeners.get("activate"));
    expect(cache.add).toHaveBeenCalledTimes(1);
    expect(await cache.match(OFFLINE_PAGE_PATH)).toBeDefined();
  });

  it("still activates when that retry fails too", async () => {
    const { listeners, enable } = loadWorker({
      fetchImpl: vi.fn(),
      cached: false,
      addFails: true,
    });
    await expect(dispatchLifecycle(listeners.get("activate"))).resolves.toBeUndefined();
    expect(enable).toHaveBeenCalled();
  });

  it("fills in a missing offline page after a page loads online", async () => {
    const { listeners, cache } = loadWorker({
      fetchImpl: vi.fn(async () => new Response("lot page")),
      cached: false,
    });
    const answer = await dispatchFetch(listeners.get("fetch") as Listener, "navigate");
    expect(await answer?.text()).toBe("lot page");
    expect(cache.add).toHaveBeenCalledTimes(1);
  });

  it("does not fetch the offline page again once it is kept", async () => {
    const { listeners, cache } = loadWorker({
      fetchImpl: vi.fn(async () => new Response("lot page")),
    });
    await dispatchLifecycle(listeners.get("install"));
    await dispatchFetch(listeners.get("fetch") as Listener, "navigate");
    expect(cache.add).not.toHaveBeenCalled();
  });

  it("drops older offline caches and turns on navigation preload when it activates", async () => {
    const { listeners, caches, enable } = loadWorker({ fetchImpl: vi.fn() });
    const waits: Promise<unknown>[] = [];
    listeners.get("activate")?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    expect(caches.delete).toHaveBeenCalledTimes(2);
    expect(caches.delete).toHaveBeenCalledWith("lax-bid-offline-v0");
    expect(caches.delete).toHaveBeenCalledWith("lax-bid-offline-v1");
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
