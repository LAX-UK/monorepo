import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock("next/cache", () => cache);

import { POST } from "./route";

const SECRET = "s".repeat(32);
let caller = 0;

function call(body: unknown, headers: Record<string, string> = {}) {
  // A fresh address per request keeps the rate limiter out of the way of unrelated cases.
  caller += 1;
  return POST(
    new NextRequest("https://shop.example/api/revalidate", {
      method: "POST",
      headers: { "x-forwarded-for": `10.0.0.${caller}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/revalidate", () => {
  beforeEach(() => {
    cache.revalidateTag.mockReset();
    vi.stubEnv("SHOP_REVALIDATE_SECRET", SECRET);
  });

  it("is disabled when no secret is configured", async () => {
    vi.stubEnv("SHOP_REVALIDATE_SECRET", "");
    const response = await call({ tags: ["shop:categories"] }, { "x-revalidate-secret": SECRET });
    expect(response.status).toBe(404);
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });

  it("answers 500 for a secret that is too short, without touching the cache", async () => {
    vi.stubEnv("SHOP_REVALIDATE_SECRET", "short");
    const response = await call({ tags: ["shop:categories"] }, { "x-revalidate-secret": "short" });
    expect(response.status).toBe(500);
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });

  it("rejects a missing or wrong secret", async () => {
    expect((await call({ tags: ["shop:categories"] })).status).toBe(401);
    const wrong = await call(
      { tags: ["shop:categories"] },
      { "x-revalidate-secret": "x".repeat(32) },
    );
    expect(wrong.status).toBe(401);
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });

  it("rejects a tag outside the allowlist, so the whole catalogue cannot be flushed", async () => {
    const response = await call(
      { tags: ["shop:categories", "shop:catalogue"] },
      { "x-revalidate-secret": SECRET },
    );
    expect(response.status).toBe(400);
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });

  it("rejects an empty tag list and a body that is not JSON", async () => {
    expect((await call({ tags: [] }, { "x-revalidate-secret": SECRET })).status).toBe(400);
    expect((await call("not json", { "x-revalidate-secret": SECRET })).status).toBe(400);
  });

  it("purges the categories and artists reads the header menus use, and answers 204", async () => {
    const response = await call(
      { tags: ["shop:categories", "shop:artists"] },
      { "x-revalidate-secret": SECRET },
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(cache.revalidateTag.mock.calls).toEqual([
      ["shop:categories", { expire: 0 }],
      ["shop:artists", { expire: 0 }],
    ]);
  });

  it("answers 429 once a caller exceeds the limit", async () => {
    const send = () =>
      POST(
        new NextRequest("https://shop.example/api/revalidate", {
          method: "POST",
          headers: { "x-forwarded-for": "192.0.2.1", "x-revalidate-secret": "x".repeat(32) },
          body: JSON.stringify({ tags: ["shop:categories"] }),
        }),
      );
    for (let i = 0; i < 30; i++) expect((await send()).status).toBe(401);
    expect((await send()).status).toBe(429);
  });
});
