import { describe, expect, it } from "vitest";
import { isMarketingConsentGranted } from "./marketing-consent.js";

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
});
