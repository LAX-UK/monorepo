import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { marketingConsentHeaderValues } from "./consent-headers";
import { CONSENT_COOKIE_NAME, serializeConsent } from "./consent/cookie";

const TS = "2026-12-01T10:00:00.000Z";

function setCookies(consent: { marketing: boolean; marketingOffered?: true } | null, extra = "") {
  const consentPart = consent
    ? `${CONSENT_COOKIE_NAME}=${serializeConsent({
        v: 1,
        ts: TS,
        necessary: true,
        analytics: true,
        marketing: consent.marketing,
        ...(consent.marketingOffered ? { marketingOffered: true as const } : {}),
      })}`
    : "";
  const jar = [consentPart, extra].filter(Boolean).join("; ");
  vi.spyOn(document, "cookie", "get").mockReturnValue(jar);
}

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true"));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("marketingConsentHeaderValues", () => {
  it("adds the consent details and Meta cookies with Marketing on", () => {
    setCookies(
      { marketing: true, marketingOffered: true },
      "_fbp=fb.1.1700000000000.123; _fbc=fb.1.1700000000000.456",
    );
    const h = marketingConsentHeaderValues();
    expect(h["x-lax-consent-marketing"]).toBe("1");
    expect(JSON.parse(h["x-lax-consent-meta"] ?? "")).toEqual({ v: 1, ts: TS, offered: true });
    expect(JSON.parse(h["x-lax-meta-click-ids"] ?? "")).toEqual({
      fbp: "fb.1.1700000000000.123",
      fbc: "fb.1.1700000000000.456",
    });
  });

  it("sends the consent details alone when the Meta cookies are missing", () => {
    setCookies({ marketing: true });
    const h = marketingConsentHeaderValues();
    expect(h["x-lax-consent-meta"]).toBeDefined();
    expect(h["x-lax-meta-click-ids"]).toBeUndefined();
  });

  it("adds neither header with Marketing off", () => {
    setCookies({ marketing: false }, "_fbp=fb.1.1700000000000.123");
    const h = marketingConsentHeaderValues();
    expect(h["x-lax-consent-marketing"]).toBe("0");
    expect(h["x-lax-consent-meta"]).toBeUndefined();
    expect(h["x-lax-meta-click-ids"]).toBeUndefined();
  });

  it("adds neither header while Marketing is not offered", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "false");
    setCookies({ marketing: true }, "_fbp=fb.1.1700000000000.123");
    const h = marketingConsentHeaderValues();
    expect(h["x-lax-consent-marketing"]).toBe("0");
    expect(h["x-lax-consent-meta"]).toBeUndefined();
    expect(h["x-lax-meta-click-ids"]).toBeUndefined();
  });

  it("sends nothing without a consent cookie", () => {
    setCookies(null, "_fbp=fb.1.1700000000000.123");
    expect(marketingConsentHeaderValues()).toEqual({});
  });
});
