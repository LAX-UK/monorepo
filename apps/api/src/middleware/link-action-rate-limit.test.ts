import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createLinkActionRateLimit } from "./link-action-rate-limit.js";

type Increment = (key: string, max: number, windowSec: number) => Promise<unknown>;

function build(increment: Increment) {
  const app = new Hono();
  app.use("/email/*", createLinkActionRateLimit({ increment } as never));
  app.all("/email/unsubscribe", (c) => c.json({ ok: true }));
  app.get("/email/unsubscribe/preview", (c) => c.json({ ok: true }));
  return app;
}

const allowed = async () => ({ allowed: true, remaining: 1 });

describe("link action rate limit", () => {
  it("counts a one-click POST per link, with a high ceiling per address", async () => {
    const increment = vi.fn(allowed);
    const res = await build(increment).request("/email/unsubscribe?t=abc.def&via=one_click", {
      method: "POST",
    });
    expect(res.status).toBe(200);
    const calls = increment.mock.calls as unknown as [string, number][];
    expect(calls).toHaveLength(2);
    expect(calls[0]?.[0]).toMatch(/^rl:link-action:token:/);
    expect(calls[0]?.[0]).not.toContain("abc.def");
    expect(calls[0]?.[1]).toBe(10);
    expect(calls[1]?.[1]).toBe(600);
  });

  it("counts an alert one-click stop, whose token is in the JSON body, per link", async () => {
    const increment = vi.fn(allowed);
    const res = await build(increment).request("/email/unsubscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "abc.def", scope: "all", via: "one_click" }),
    });
    expect(res.status).toBe(200);
    const calls = increment.mock.calls as unknown as [string, number][];
    expect(calls[0]?.[0]).toMatch(/^rl:link-action:token:/);
    expect(calls[0]?.[0]).not.toContain("abc.def");
    expect(calls[1]?.[1]).toBe(600);
  });

  it("counts an alert stop from a person per address, not per link", async () => {
    const increment = vi.fn(allowed);
    await build(increment).request("/email/unsubscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "abc.def", scope: "all" }),
    });
    const calls = increment.mock.calls as unknown as [string, number][];
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toBe(20);
  });

  it("counts page views per address and path", async () => {
    const increment = vi.fn(allowed);
    await build(increment).request("/email/unsubscribe/preview?t=abc.def");
    const calls = increment.mock.calls as unknown as [string, number][];
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toContain("/email/unsubscribe/preview");
    expect(calls[0]?.[1]).toBe(20);
  });

  it("answers 429 with Retry-After when one link is hammered", async () => {
    const increment = vi.fn(async () => ({ allowed: false, remaining: 0, retryAfterSec: 30 }));
    const res = await build(increment).request("/email/unsubscribe?t=abc.def&via=one_click", {
      method: "POST",
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("30");
  });

  it("lets the request through when the limiter store is down", async () => {
    const increment = vi.fn(async () => {
      throw new Error("redis down");
    });
    const res = await build(increment).request("/email/unsubscribe?t=abc.def");
    expect(res.status).toBe(200);
  });
});
