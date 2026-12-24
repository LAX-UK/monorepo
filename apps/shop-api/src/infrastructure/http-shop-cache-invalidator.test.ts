import { describe, expect, it, vi } from "vitest";
import { createHttpShopCacheInvalidator } from "./http-shop-cache-invalidator.js";

const config = { url: "https://shop.example/api/revalidate", secret: "s".repeat(32) };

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
});
