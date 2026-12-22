import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  type MarketingConsentVars,
  createMarketingConsentMiddleware,
} from "./marketing-consent.js";

async function read(headers: Record<string, string>) {
  const app = new Hono<{ Variables: MarketingConsentVars }>();
  app.use("*", createMarketingConsentMiddleware());
  app.get("/", (c) =>
    c.json({
      marketing: c.get("marketingConsentMarketing") ?? null,
      analytics: c.get("marketingConsentAnalytics") ?? null,
      meta: c.get("marketingConsentMeta") ?? null,
      clickIds: c.get("marketingMetaClickIds") ?? null,
    }),
  );
  const res = await app.request("/", { headers });
  return (await res.json()) as {
    marketing: boolean | null;
    analytics: boolean | null;
    meta: { version: number; chosenAt: string; marketingOffered: boolean } | null;
    clickIds: { fbp?: string; fbc?: string } | null;
  };
}

const META = JSON.stringify({ v: 1, ts: "2026-12-01T10:00:00.000Z", offered: true });
const IDS = JSON.stringify({
  fbp: "fb.1.1700000000000.123456789",
  fbc: "fb.1.1700000000000.AbC-_d",
});
const on = { "x-lax-consent-marketing": "1" };

describe("marketing consent middleware: consent details", () => {
  it("parses consent details and Meta cookies when marketing is granted", async () => {
    const r = await read({ ...on, "x-lax-consent-meta": META, "x-lax-meta-click-ids": IDS });
    expect(r.meta).toEqual({
      version: 1,
      chosenAt: "2026-12-01T10:00:00.000Z",
      marketingOffered: true,
    });
    expect(r.clickIds).toEqual({
      fbp: "fb.1.1700000000000.123456789",
      fbc: "fb.1.1700000000000.AbC-_d",
    });
  });

  it("accepts a single click id", async () => {
    const r = await read({ ...on, "x-lax-meta-click-ids": JSON.stringify({ fbp: "fb.1.2.3" }) });
    expect(r.clickIds).toEqual({ fbp: "fb.1.2.3" });
  });

  it.each(["0", "", "true"])("ignores both headers when marketing is %j", async (m) => {
    const r = await read({
      "x-lax-consent-marketing": m,
      "x-lax-consent-meta": META,
      "x-lax-meta-click-ids": IDS,
    });
    expect(r.meta).toBeNull();
    expect(r.clickIds).toBeNull();
  });

  it("ignores both headers when the marketing header is missing", async () => {
    const r = await read({ "x-lax-consent-meta": META, "x-lax-meta-click-ids": IDS });
    expect(r.marketing).toBeNull();
    expect(r.meta).toBeNull();
    expect(r.clickIds).toBeNull();
  });

  it("leaves the details unset when the headers are absent", async () => {
    const r = await read(on);
    expect(r.marketing).toBe(true);
    expect(r.meta).toBeNull();
    expect(r.clickIds).toBeNull();
  });

  it.each([
    ["not json", "nope"],
    ["an array", "[1]"],
    ["a string", '"x"'],
    ["a missing field", JSON.stringify({ v: 1, ts: "2026-12-01T10:00:00Z" })],
    ["a wrong type", JSON.stringify({ v: "1", ts: "2026-12-01T10:00:00Z", offered: true })],
    ["version zero", JSON.stringify({ v: 0, ts: "2026-12-01T10:00:00Z", offered: true })],
    ["a fractional version", JSON.stringify({ v: 1.5, ts: "2026-12-01T10:00:00Z", offered: true })],
    ["a non-ISO timestamp", JSON.stringify({ v: 1, ts: "yesterday", offered: true })],
    ["an impossible date", JSON.stringify({ v: 1, ts: "2026-13-45T10:00:00Z", offered: true })],
    ["an extra key", JSON.stringify({ v: 1, ts: "2026-12-01T10:00:00Z", offered: true, x: 1 })],
    [
      "an oversized value",
      JSON.stringify({ v: 1, ts: "2026-12-01T10:00:00Z", offered: true, pad: "a".repeat(600) }),
    ],
  ])("drops consent details with %s", async (_label, value) => {
    const r = await read({ ...on, "x-lax-consent-meta": value, "x-lax-meta-click-ids": IDS });
    expect(r.meta).toBeNull();
    // The other header is parsed on its own.
    expect(r.clickIds).not.toBeNull();
    expect(r.marketing).toBe(true);
  });

  it.each([
    ["not json", "{fbp"],
    ["an empty object", "{}"],
    ["an empty value", JSON.stringify({ fbp: "" })],
    ["a non-string", JSON.stringify({ fbp: 5 })],
    ["unexpected characters", JSON.stringify({ fbp: "fb.1.2 3;x" })],
    ["an over-long value", JSON.stringify({ fbc: "a".repeat(257) })],
    ["an extra key", JSON.stringify({ fbp: "fb.1.2.3", email: "a@b.c" })],
    ["a null value", JSON.stringify({ fbp: null })],
  ])("drops Meta cookies with %s", async (_label, value) => {
    const r = await read({ ...on, "x-lax-consent-meta": META, "x-lax-meta-click-ids": value });
    expect(r.clickIds).toBeNull();
    expect(r.meta).not.toBeNull();
  });

  it("keeps a click id at the length cap", async () => {
    const fbc = "a".repeat(256);
    const r = await read({ ...on, "x-lax-meta-click-ids": JSON.stringify({ fbc }) });
    expect(r.clickIds).toEqual({ fbc });
  });
});
