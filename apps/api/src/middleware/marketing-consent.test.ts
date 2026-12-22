import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  type MarketingConsentVars,
  createMarketingConsentMiddleware,
} from "./marketing-consent.js";

async function read(headers: Record<string, string>, now = new Date("2026-12-01T10:00:00.000Z")) {
  const app = new Hono<{ Variables: MarketingConsentVars }>();
  app.use("*", createMarketingConsentMiddleware({ now: () => now }));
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
    meta: { version: number; chosenAt?: string; marketingOffered: boolean } | null;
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

  it("sets chosenAt from the cookie timestamp", async () => {
    const r = await read({ ...on, "x-lax-consent-meta": META });
    expect(r.meta?.chosenAt).toBe("2026-12-01T10:00:00.000Z");
  });

  it("drops chosenAt but keeps the rest when the timestamp is more than 5 minutes ahead", async () => {
    const r = await read(
      { ...on, "x-lax-consent-meta": META, "x-lax-meta-click-ids": IDS },
      new Date("2026-12-01T09:50:00.000Z"),
    );
    expect(r.meta).toEqual({ version: 1, marketingOffered: true });
    expect(r.clickIds).not.toBeNull();
  });

  it("drops malformed consent details, and with them the click ids", async () => {
    const r = await read({ ...on, "x-lax-consent-meta": "nope", "x-lax-meta-click-ids": IDS });
    expect(r.meta).toBeNull();
    expect(r.clickIds).toBeNull();
    expect(r.marketing).toBe(true);
  });

  it("sets no click ids when the consent details are absent", async () => {
    const r = await read({ ...on, "x-lax-meta-click-ids": IDS });
    expect(r.meta).toBeNull();
    expect(r.clickIds).toBeNull();
  });

  it("drops malformed click ids but keeps the consent details", async () => {
    const r = await read({
      ...on,
      "x-lax-consent-meta": META,
      "x-lax-meta-click-ids": JSON.stringify({ fbp: "nope" }),
    });
    expect(r.clickIds).toBeNull();
    expect(r.meta).not.toBeNull();
  });

  it("accepts a single click id next to the consent details", async () => {
    const r = await read({
      ...on,
      "x-lax-consent-meta": META,
      "x-lax-meta-click-ids": JSON.stringify({ fbp: "fb.1.1700000000000.123" }),
    });
    expect(r.clickIds).toEqual({ fbp: "fb.1.1700000000000.123" });
  });
});
