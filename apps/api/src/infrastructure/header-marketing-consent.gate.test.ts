import type { MarketingEvent } from "@auction/types";
import { describe, expect, it } from "vitest";
import { EventMarketingConsentGate } from "./header-marketing-consent.gate.js";

const base: MarketingEvent = {
  name: "AddToWishlist",
  eventId: "e1",
  eventTime: 1,
  actionSource: "website",
  userIdOrAnon: { kind: "user", userId: "u1" },
  consent: { marketing: false, analytics: false, basis: "consent" },
  customData: { lotId: "l1" },
};

describe("EventMarketingConsentGate", () => {
  const gate = new EventMarketingConsentGate();

  it("denies when marketing consent is false", () => {
    expect(gate.isAllowed(base)).toBe(false);
  });

  it("allows when marketing consent is granted", () => {
    expect(
      gate.isAllowed({
        ...base,
        consent: { marketing: true, analytics: true, basis: "consent" },
      }),
    ).toBe(true);
  });

  it.each([
    ["Purchase", { lotId: "l1", valueMinor: 100, currencyCode: "GBP" }],
    ["CompleteRegistration", { kycStatus: "approved" }],
  ] as const)("denies %s without marketing consent", (name, customData) => {
    expect(
      gate.isAllowed({
        ...base,
        name,
        actionSource: "system_generated",
        consent: { marketing: false, analytics: true, basis: "consent" },
        customData,
      } as MarketingEvent),
    ).toBe(false);
  });

  it.each([
    ["Purchase", { lotId: "l1", valueMinor: 100, currencyCode: "GBP" }],
    ["CompleteRegistration", { kycStatus: "approved" }],
  ] as const)("allows %s with marketing consent", (name, customData) => {
    expect(
      gate.isAllowed({
        ...base,
        name,
        consent: { marketing: true, analytics: false, basis: "consent" },
        customData,
      } as MarketingEvent),
    ).toBe(true);
  });
});
