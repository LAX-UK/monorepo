import type { MarketingEventConsent } from "@auction/types";

// Type-only checks. This file is not a `.test.ts`, so `tsc` includes it.

export const carriedConsent: MarketingEventConsent = {
  marketing: true,
  analytics: false,
  basis: "consent",
  source: "carried",
  capturedAt: 1_700_000_000,
};

export const requestConsent: MarketingEventConsent = {
  marketing: true,
  analytics: false,
  basis: "consent",
};

// @ts-expect-error carried consent must say when it was captured
export const carriedWithoutCapturedAt: MarketingEventConsent = {
  marketing: true,
  analytics: false,
  basis: "consent",
  source: "carried",
};
