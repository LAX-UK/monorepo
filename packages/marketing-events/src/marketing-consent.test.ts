import { describe, expect, it } from "vitest";
import {
  CARRIED_CONSENT_MAX_AGE,
  CLOCK_SKEW_SECONDS,
  isMarketingConsentGranted,
} from "./marketing-consent.js";

describe("isMarketingConsentGranted", () => {
  it("is true only when marketing is true", () => {
    expect(
      isMarketingConsentGranted({
        consent: { marketing: true, analytics: false, basis: "consent" },
      }),
    ).toBe(true);
    expect(
      isMarketingConsentGranted({
        consent: { marketing: false, analytics: true, basis: "consent" },
      }),
    ).toBe(false);
  });

  it("ignores the basis and treats legacy or missing consent as not granted", () => {
    const legacy = { marketing: false, analytics: false, basis: "legitimate_interest" };
    expect(isMarketingConsentGranted({ consent: legacy } as never)).toBe(false);
    expect(isMarketingConsentGranted({} as never)).toBe(false);
  });

  describe("carried consent", () => {
    const capturedAt = 1_700_000_000;
    const carried = (at?: number) =>
      ({
        consent: {
          marketing: true,
          analytics: false,
          basis: "consent",
          source: "carried",
          capturedAt: at,
        },
      }) as never;
    const nowAt = (secondsAfter: number) => (capturedAt + secondsAfter) * 1000;

    it("exports a 30 day maximum age in seconds", () => {
      expect(CARRIED_CONSENT_MAX_AGE).toBe(30 * 24 * 60 * 60);
    });

    it("leaves request consent unchanged, whatever the clock says", () => {
      const request = {
        consent: { marketing: true, analytics: false, basis: "consent", source: "request" },
      } as never;
      expect(isMarketingConsentGranted(request, 0)).toBe(true);
      expect(isMarketingConsentGranted(request, Number.MAX_SAFE_INTEGER)).toBe(true);
    });

    it("grants carried consent captured just now", () => {
      expect(isMarketingConsentGranted(carried(capturedAt), nowAt(0))).toBe(true);
    });

    it("grants carried consent at exactly 30 days", () => {
      expect(isMarketingConsentGranted(carried(capturedAt), nowAt(CARRIED_CONSENT_MAX_AGE))).toBe(
        true,
      );
    });

    it("refuses carried consent 1 second past 30 days", () => {
      expect(
        isMarketingConsentGranted(carried(capturedAt), nowAt(CARRIED_CONSENT_MAX_AGE + 1)),
      ).toBe(false);
    });

    it("refuses carried consent without capturedAt", () => {
      expect(isMarketingConsentGranted(carried(undefined), nowAt(0))).toBe(false);
    });

    it("refuses carried consent when marketing is false", () => {
      const event = {
        consent: {
          marketing: false,
          analytics: false,
          basis: "consent",
          source: "carried",
          capturedAt,
        },
      } as never;
      expect(isMarketingConsentGranted(event, nowAt(0))).toBe(false);
    });

    it("refuses legacy legitimate_interest rows even when carried and fresh", () => {
      const legacy = {
        consent: {
          marketing: false,
          analytics: false,
          basis: "legitimate_interest",
          source: "carried",
          capturedAt,
        },
      } as never;
      expect(isMarketingConsentGranted(legacy, nowAt(0))).toBe(false);
    });

    it("refuses a capturedAt given in milliseconds", () => {
      expect(isMarketingConsentGranted(carried(capturedAt * 1000), nowAt(0))).toBe(false);
    });

    it("refuses a capturedAt 1 hour in the future", () => {
      expect(isMarketingConsentGranted(carried(capturedAt + 3600), nowAt(0))).toBe(false);
    });

    it("allows a capturedAt 4 minutes in the future", () => {
      expect(isMarketingConsentGranted(carried(capturedAt + 240), nowAt(0))).toBe(true);
    });

    it("allows exactly the clock skew and refuses one second beyond", () => {
      expect(CLOCK_SKEW_SECONDS).toBe(300);
      expect(isMarketingConsentGranted(carried(capturedAt + 300), nowAt(0))).toBe(true);
      expect(isMarketingConsentGranted(carried(capturedAt + 301), nowAt(0))).toBe(false);
    });

    it("defaults now to the current time", () => {
      const nowSeconds = Math.floor(Date.now() / 1000);
      expect(isMarketingConsentGranted(carried(nowSeconds))).toBe(true);
      expect(isMarketingConsentGranted(carried(nowSeconds - CARRIED_CONSENT_MAX_AGE - 60))).toBe(
        false,
      );
    });
  });
});
