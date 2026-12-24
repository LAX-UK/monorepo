import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttpShopCacheInvalidator } from "./http-shop-cache-invalidator.js";

const config = {
  url: "https://shop.example/api/revalidate",
  secret: "s".repeat(32),
  debounceMs: 0,
};

afterEach(() => vi.useRealTimers());

const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);

describe("createHttpShopCacheInvalidator", () => {
  it("posts the categories and artists tags with the shared secret", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    await createHttpShopCacheInvalidator({ ...config, fetchImpl }).invalidateCatalogue();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(config.url);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["x-revalidate-secret"]).toBe(config.secret);
    expect(JSON.parse(init.body as string)).toEqual({ tags: ["shop:categories", "shop:artists"] });
  });

  it("retries once after a failure and then succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await createHttpShopCacheInvalidator({
      ...config,
      fetchImpl,
      retryDelayMs: 0,
    }).invalidateCatalogue();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("rejects after the retry is exhausted", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 401 }));
    await expect(
      createHttpShopCacheInvalidator({
        ...config,
        fetchImpl,
        retryDelayMs: 0,
      }).invalidateCatalogue(),
    ).rejects.toThrow("401");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  describe("a burst of purges", () => {
    it("sends one request for calls inside the debounce window", async () => {
      vi.useFakeTimers();
      const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
      const invalidator = createHttpShopCacheInvalidator({
        ...config,
        debounceMs: 1000,
        fetchImpl,
      });
      const calls = [1, 2, 3, 4, 5].map(() => invalidator.invalidateCatalogue());
      await vi.advanceTimersByTimeAsync(999);
      expect(fetchImpl).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await Promise.all(calls);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("keeps one request in flight and one trailing, carrying the union of the tags", async () => {
      vi.useFakeTimers();
      const releases: (() => void)[] = [];
      const fetchImpl = vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            releases.push(() => resolve(new Response(null, { status: 204 })));
          }),
      );
      const invalidator = createHttpShopCacheInvalidator({
        ...config,
        debounceMs: 1000,
        fetchImpl,
      });

      const first = invalidator.invalidateCatalogue(["shop:categories"]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchImpl).toHaveBeenCalledTimes(1);

      // Edits keep arriving while the first request is out, across several debounce windows.
      const later = [
        invalidator.invalidateCatalogue(["shop:categories"]),
        invalidator.invalidateCatalogue(["shop:artists"]),
      ];
      await vi.advanceTimersByTimeAsync(5000);
      const more = invalidator.invalidateCatalogue(["shop:artists"]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(fetchImpl).toHaveBeenCalledTimes(1);

      releases[0]?.();
      await first;
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(bodyOf(fetchImpl.mock.calls[1] as unknown[]).tags.sort()).toEqual([
        "shop:artists",
        "shop:categories",
      ]);
      releases[1]?.();
      await Promise.all([...later, more]);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it("rejects every caller the failed request covered, and the next burst still sends", async () => {
      vi.useFakeTimers();
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 401 }))
        .mockResolvedValueOnce(new Response(null, { status: 401 }))
        .mockResolvedValue(new Response(null, { status: 204 }));
      const invalidator = createHttpShopCacheInvalidator({
        ...config,
        debounceMs: 1000,
        retryDelayMs: 0,
        fetchImpl,
      });
      const failed = [invalidator.invalidateCatalogue(), invalidator.invalidateCatalogue()].map(
        (call) => expect(call).rejects.toThrow("401"),
      );
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(10);
      await Promise.all(failed);

      const next = invalidator.invalidateCatalogue();
      await vi.advanceTimersByTimeAsync(1010);
      await next;
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    });
  });
});
