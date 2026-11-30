import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { behindIngress, testClientIpMiddleware } from "../testing/client-ip-test-app.js";
import { createClientIpMiddleware } from "./client-ip.js";
import { createRateLimitMiddleware } from "./rate-limit.js";

describe("general API rate limit", () => {
  it("skips rate limiting for authenticated session reads", async () => {
    const increment = vi.fn(async () => ({ allowed: true, remaining: 599 }));
    const app = new Hono();
    app.use("*", createRateLimitMiddleware({ increment }));
    app.get("/users/me", (c) => c.json({ ok: true }));

    const response = await app.request("/users/me", {
      headers: { "cf-connecting-ip": "203.0.113.10" },
    });

    expect(response.status).toBe(200);
    expect(increment).not.toHaveBeenCalled();
  });

  it("counts the accounts read per session, with its own budget, not per shared IP", async () => {
    const increment = vi.fn(async () => ({ allowed: true, remaining: 599 }));
    const app = new Hono();
    app.use("*", createRateLimitMiddleware({ increment }));
    app.get("/legal-entities/me", (c) => c.json({ data: [] }));

    await app.request("/legal-entities/me", {
      headers: { authorization: "Bearer session-a", "cf-connecting-ip": "203.0.113.10" },
    });
    await app.request("/legal-entities/me", {
      headers: { authorization: "Bearer session-b", "cf-connecting-ip": "203.0.113.10" },
    });

    const [first, second] = increment.mock.calls as unknown as [string, number, number][];
    expect(first?.[0]).toMatch(/^rl:session:[\w-]{32}:\/legal-entities\/me$/);
    expect(first?.[0]).not.toContain("session-a");
    expect(first?.[1]).toBe(600);
    expect(second?.[0]).not.toBe(first?.[0]);
  });

  it("answers 429 with Retry-After once a session's accounts budget is spent", async () => {
    const increment = vi.fn(async () => ({ allowed: false, remaining: 0, retryAfterSec: 12 }));
    const app = new Hono();
    app.use("*", createRateLimitMiddleware({ increment }));
    app.get("/legal-entities/me", (c) => c.json({ data: [] }));

    const res = await app.request("/legal-entities/me", {
      headers: { authorization: "Bearer session-a" },
    });

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("12");
  });

  it("keeps the per-IP default for the accounts read without a session token", async () => {
    const increment = vi.fn(async () => ({ allowed: true, remaining: 119 }));
    const app = new Hono();
    app.use("*", createRateLimitMiddleware({ increment }));
    app.get("/legal-entities/me", (c) => c.json({ data: [] }));

    await app.request("/legal-entities/me");

    expect(increment).toHaveBeenCalledWith("rl:unknown:/legal-entities/me", 120, 60);
  });

  it("keeps the default limit for other routes", async () => {
    const increment = vi.fn(async () => ({ allowed: true, remaining: 119 }));
    const app = new Hono();
    app.use("*", createRateLimitMiddleware({ increment }));
    app.get("/health", (c) => c.json({ ok: true }));

    await app.request("/health");

    expect(increment).toHaveBeenCalledWith("rl:unknown:/health", 120, 60);
  });

  it("allows the request when Redis is unavailable", async () => {
    const increment = vi.fn(async () => {
      throw new Error("Stream isn't writeable and enableOfflineQueue options is false");
    });
    const app = new Hono();
    app.use("*", createRateLimitMiddleware({ increment }));
    app.get("/artists/public", (c) => c.json({ ok: true }));

    const response = await app.request("/artists/public");

    expect(response.status).toBe(200);
  });
});

describe("a route group with its own budget", () => {
  it("counts per address and path against the lower limit", async () => {
    const increment = vi.fn(async () => ({ allowed: true, remaining: 9 }));
    const app = new Hono();
    app.use("*", testClientIpMiddleware);
    app.use("*", createRateLimitMiddleware({ increment }, { maxRequests: 10 }));
    app.post("/sale-alerts/subscribe", (c) => c.json({ ok: true }));

    await app.request(
      "/sale-alerts/subscribe",
      { method: "POST", headers: { "x-forwarded-for": "198.51.100.1, 203.0.113.10" } },
      behindIngress,
    );

    expect(increment).toHaveBeenCalledWith("rl:203.0.113.10:/sale-alerts/subscribe", 10, 60);
  });
});

describe("requests the web servers make for their visitors (the Bid BFF)", () => {
  const TOKEN = "s".repeat(32);
  /** The web server's own address on the platform network. */
  const fromWebServer = { incoming: { socket: { remoteAddress: "10.0.0.7" } } };

  /** A real counter per key, so a spent bucket answers 429 like Redis would. */
  function countingStore(limitOverride?: number) {
    const counts = new Map<string, number>();
    const increment = vi.fn(async (key: string, limit: number) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      const max = limitOverride ?? limit;
      return { allowed: count <= max, remaining: Math.max(0, max - count) };
    });
    return { increment };
  }

  function bidApp(store: ReturnType<typeof countingStore>, serverClientIpToken = TOKEN) {
    const app = new Hono();
    app.use(
      "*",
      createClientIpMiddleware({
        trustedProxyCidrs: ["10.0.0.0/8"],
        trustedCloudflareProxyCidrs: ["173.245.48.0/20"],
        serverClientIpToken,
      }),
    );
    app.use("/bids/*", createRateLimitMiddleware(store));
    app.post("/bids", (c) => c.json({ ok: true }, 201));
    return app;
  }

  const bid = (app: Hono, headers: Record<string, string>) =>
    app.request("/bids", { method: "POST", headers }, fromWebServer);
  const asVisitor = (ip: string) => ({
    "x-lax-client-ip": ip,
    "x-lax-client-ip-token": TOKEN,
  });

  it("keys each visitor's bids on that visitor, not on the web server", async () => {
    const store = countingStore();
    const app = bidApp(store);

    await bid(app, asVisitor("203.0.113.7"));
    await bid(app, asVisitor("198.51.100.9"));

    const keys = store.increment.mock.calls.map(([key]) => key);
    expect(keys).toEqual(["rl:203.0.113.7:/bids", "rl:198.51.100.9:/bids"]);
  });

  it("limits bids per visitor: one visitor's spent budget does not stop another", async () => {
    const app = bidApp(countingStore(2));

    expect((await bid(app, asVisitor("203.0.113.7"))).status).toBe(201);
    expect((await bid(app, asVisitor("203.0.113.7"))).status).toBe(201);
    expect((await bid(app, asVisitor("203.0.113.7"))).status).toBe(429);
    expect((await bid(app, asVisitor("198.51.100.9"))).status).toBe(201);
  });

  it.each([
    ["no token", { "x-lax-client-ip": "203.0.113.7" }],
    [
      "a wrong token",
      { "x-lax-client-ip": "203.0.113.7", "x-lax-client-ip-token": "x".repeat(32) },
    ],
  ])("ignores a visitor address sent with %s", async (_name, headers) => {
    const store = countingStore();
    await bid(bidApp(store), headers);
    expect(store.increment.mock.calls[0]?.[0]).toBe("rl:10.0.0.7:/bids");
  });

  it("ignores the token from a peer outside the trusted network", async () => {
    const store = countingStore();
    await bidApp(store).request(
      "/bids",
      { method: "POST", headers: asVisitor("203.0.113.7") },
      { incoming: { socket: { remoteAddress: "198.51.100.200" } } },
    );
    expect(store.increment.mock.calls[0]?.[0]).toBe("rl:198.51.100.200:/bids");
  });

  it("ignores the header when the API has no token configured", async () => {
    const store = countingStore();
    await bid(bidApp(store, ""), asVisitor("203.0.113.7"));
    expect(store.increment.mock.calls[0]?.[0]).toBe("rl:10.0.0.7:/bids");
  });
});

describe("bid writes by signed-in bidders sharing one address (a saleroom's Wi-Fi)", () => {
  const venue = { "do-connecting-ip": "203.0.113.50" };
  const asSession = (name: string) => ({ ...venue, authorization: `Bearer ${name}` });

  /** A real counter per key, so a spent bucket answers 429 like Redis would. */
  function countingStore() {
    const counts = new Map<string, number>();
    const increment = vi.fn(async (key: string, limit: number) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
    });
    return { increment };
  }

  function bidApp(store: ReturnType<typeof countingStore>) {
    const app = new Hono();
    app.use("*", testClientIpMiddleware);
    app.use("*", createRateLimitMiddleware(store));
    app.post("/bids", (c) => c.json({ ok: true }, 201));
    app.put("/lots/:id/auto-bid", (c) => c.json({ ok: true }));
    app.delete("/lots/:id/auto-bid", (c) => c.json({ ok: true }));
    app.get("/lots/:id/auto-bid", (c) => c.json({ ok: true }));
    return app;
  }

  const post = (app: Hono, headers: Record<string, string>) =>
    app.request("/bids", { method: "POST", headers }, behindIngress);

  it("does not stop bidders who each stay within their own budget", async () => {
    const app = bidApp(countingStore());
    const statuses = new Set<number>();
    for (let bidder = 0; bidder < 130; bidder += 1) {
      statuses.add((await post(app, asSession(`bidder-${bidder}`))).status);
    }
    expect([...statuses]).toEqual([201]);
  });

  it("limits one session without limiting the others at that address", async () => {
    const app = bidApp(countingStore());
    for (let n = 0; n < 120; n += 1) await post(app, asSession("busy"));

    expect((await post(app, asSession("busy"))).status).toBe(429);
    expect((await post(app, asSession("quiet"))).status).toBe(201);
  });

  it("counts auto-bid writes per session, not per address", async () => {
    const store = countingStore();
    const app = bidApp(store);
    for (const method of ["PUT", "DELETE"]) {
      await app.request("/lots/lot-1/auto-bid", { method, headers: asSession("a") }, behindIngress);
    }

    const keys = store.increment.mock.calls.map(([key]) => key);
    expect(keys.filter((key) => key.startsWith("rl:session:"))).toHaveLength(2);
    expect(keys.join()).not.toContain("Bearer");
    expect(keys.join()).not.toContain("busy");
  });

  it("still counts an auto-bid read against the address", async () => {
    const store = countingStore();
    await bidApp(store).request("/lots/lot-1/auto-bid", { headers: asSession("a") }, behindIngress);
    expect(store.increment.mock.calls.map(([key]) => key)).toEqual([
      "rl:203.0.113.50:/lots/lot-1/auto-bid",
    ]);
  });

  it("keeps the per-address budget for callers without a session", async () => {
    const app = bidApp(countingStore());
    for (let n = 0; n < 120; n += 1) await post(app, venue);
    expect((await post(app, venue)).status).toBe(429);
  });

  it("still stops one address that makes up a new session on every request", async () => {
    const app = bidApp(countingStore());
    let stopped = 0;
    for (let n = 0; n < 1300; n += 1) {
      if ((await post(app, asSession(`made-up-${n}`))).status === 429) stopped += 1;
    }
    expect(stopped).toBe(100);
  });
});
