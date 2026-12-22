import { isMarketingConsentGranted } from "@auction/marketing-events";
import type { MarketingEvent } from "@auction/types";
import type { IMarketingConsentGate } from "../services/interfaces/marketing-consent-gate.js";

/**
 * Evaluates consent carried on the event payload (set by routes from cookies/headers).
 * Every marketing event, Purchase and CompleteRegistration included, needs marketing consent.
 */
export class EventMarketingConsentGate implements IMarketingConsentGate {
  isAllowed(event: MarketingEvent): boolean {
    return isMarketingConsentGranted(event);
  }
}

export function marketingConsentFromHeaders(
  marketingHeader: string | undefined,
  analyticsHeader: string | undefined,
): MarketingEvent["consent"] {
  const marketing = marketingHeader === "1";
  const analytics = analyticsHeader === "1";
  return { marketing, analytics, basis: "consent" };
}
