import type { MarketingEvent } from "@auction/types";

/**
 * A marketing event may reach Meta / server GTM only when marketing consent was granted.
 * Keyed on `consent.marketing` alone; the consent basis never grants permission.
 * Shared by the API gate and the worker so stored rows are held to the same rule.
 */
export function isMarketingConsentGranted(event: Pick<MarketingEvent, "consent">): boolean {
  return event.consent?.marketing === true;
}
