import {
  buildConsentSnapshot,
  parseConsentCookie,
  serializeConsent,
} from "@/lib/analytics/consent/cookie";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseConsentCookie", () => {
  it("returns null for missing or invalid input", () => {
    expect(parseConsentCookie(undefined)).toBeNull();
    expect(parseConsentCookie("")).toBeNull();
    expect(parseConsentCookie("{}")).toBeNull();
    expect(parseConsentCookie("not-json")).toBeNull();
  });

  it("round-trips a v1 snapshot", () => {
    const snap = buildConsentSnapshot({ analytics: true, marketing: false });
    const raw = serializeConsent(snap);
    expect(parseConsentCookie(raw)).toEqual(snap);
  });

  it("parses URL-encoded cookie values", () => {
    const snap = buildConsentSnapshot({ analytics: false, marketing: false });
    const encoded = encodeURIComponent(JSON.stringify(snap));
    expect(parseConsentCookie(encoded)).toEqual(snap);
  });

  it("records that Marketing was offered only when the flag is on", () => {
    expect(buildConsentSnapshot({ analytics: true, marketing: false })).not.toHaveProperty(
      "marketingOffered",
    );
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const snap = buildConsentSnapshot({ analytics: true, marketing: false });
    expect(snap.marketingOffered).toBe(true);
    expect(parseConsentCookie(serializeConsent(snap))).toEqual(snap);
  });

  it("parses an old cookie without the field as not offered", () => {
    const old = {
      v: 1,
      ts: "2026-11-13T12:00:00.000Z",
      necessary: true,
      analytics: true,
      marketing: false,
    };
    const parsed = parseConsentCookie(JSON.stringify(old));
    expect(parsed).toEqual(old);
    expect(parsed).not.toHaveProperty("marketingOffered");
  });

  it("rejects a malformed marketingOffered", () => {
    const bad = {
      v: 1,
      ts: "2026-11-13T12:00:00.000Z",
      necessary: true,
      analytics: true,
      marketing: false,
      marketingOffered: "yes",
    };
    expect(parseConsentCookie(JSON.stringify(bad))).toBeNull();
  });
});
