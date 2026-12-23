import { META_CLICK_ID_MAX_LENGTH } from "@auction/http-headers";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConsentSnapshot } from "./consent/cookie";
import { metaConsentHeaders } from "./meta-consent-headers";

const TS = "2026-12-01T10:00:00.000Z";

function snapshot(over: Partial<ConsentSnapshot> = {}): ConsentSnapshot {
  return { v: 1, ts: TS, necessary: true, analytics: true, marketing: true, ...over };
}

afterEach(() => vi.unstubAllEnvs());

describe("metaConsentHeaders", () => {
  it("sends the consent details and Meta cookies when Marketing is granted", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const out = metaConsentHeaders(snapshot({ marketingOffered: true }), {
      fbp: "fb.1.1700000000000.123",
      fbc: "fb.1.1700000000000.AbC-_d",
    });
    expect(JSON.parse(out["x-lax-consent-meta"] ?? "")).toEqual({ v: 1, ts: TS, offered: true });
    expect(JSON.parse(out["x-lax-meta-click-ids"] ?? "")).toEqual({
      fbp: "fb.1.1700000000000.123",
      fbc: "fb.1.1700000000000.AbC-_d",
    });
  });

  it("reports offered false when the cookie has no offered flag", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const out = metaConsentHeaders(snapshot());
    expect(JSON.parse(out["x-lax-consent-meta"] ?? "").offered).toBe(false);
  });

  it("sends nothing when Marketing is declined", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(
      metaConsentHeaders(snapshot({ marketing: false }), { fbp: "fb.1.1700000000000.123" }),
    ).toEqual({});
  });

  it("sends nothing when Marketing is not offered, even for a cookie that grants it", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "false");
    expect(metaConsentHeaders(snapshot(), { fbp: "fb.1.1700000000000.123" })).toEqual({});
  });

  it("sends nothing without a cookie", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(metaConsentHeaders(null, { fbp: "fb.1.1700000000000.123" })).toEqual({});
    expect(metaConsentHeaders(undefined)).toEqual({});
  });

  it("omits the click id header when neither cookie is present", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const out = metaConsentHeaders(snapshot(), { fbp: null, fbc: undefined });
    expect(out["x-lax-consent-meta"]).toBeDefined();
    expect(out["x-lax-meta-click-ids"]).toBeUndefined();
  });

  it("sends only the cookie that is present", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const out = metaConsentHeaders(snapshot(), { fbc: "fb.1.1700000000000.123" });
    expect(JSON.parse(out["x-lax-meta-click-ids"] ?? "")).toEqual({
      fbc: "fb.1.1700000000000.123",
    });
  });

  it("keeps a value at the cap and drops one over it", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const prefix = "fb.1.1700000000000.";
    const atCap = prefix + "a".repeat(META_CLICK_ID_MAX_LENGTH - prefix.length);
    const over = prefix + "b".repeat(META_CLICK_ID_MAX_LENGTH + 1 - prefix.length);
    const out = metaConsentHeaders(snapshot(), { fbp: over, fbc: atCap });
    expect(JSON.parse(out["x-lax-meta-click-ids"] ?? "")).toEqual({ fbc: atCap });
    expect(metaConsentHeaders(snapshot(), { fbp: over })["x-lax-meta-click-ids"]).toBeUndefined();
  });

  it("drops values with characters outside the cookie format", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const out = metaConsentHeaders(snapshot(), { fbp: "fb 1;2", fbc: "é" });
    expect(out["x-lax-meta-click-ids"]).toBeUndefined();
  });

  it("sends neither header when the timestamp is not a plain timestamp", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const out = metaConsentHeaders(snapshot({ ts: "x".repeat(60) }), {
      fbp: "fb.1.1700000000000.123",
    });
    expect(out).toEqual({});
  });

  it.each([
    ["a value not starting with fb.", "xx.1.1700000000000.123"],
    ["a missing part", "fb.1.1700000000000"],
    ["a short creation time", "fb.1.12345.123"],
  ])("drops %s", (_label, value) => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(metaConsentHeaders(snapshot(), { fbp: value })["x-lax-meta-click-ids"]).toBeUndefined();
  });

  it("keeps a valid fbp, a valid fbc and an fbc with a Parameter Builder suffix", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const fbc = "fb.1.1700000000000.AbC-_d.AQYBAQIA";
    const out = metaConsentHeaders(snapshot(), { fbp: "fb.1.1700000000000.123456789", fbc });
    expect(JSON.parse(out["x-lax-meta-click-ids"] ?? "")).toEqual({
      fbp: "fb.1.1700000000000.123456789",
      fbc,
    });
  });
});
