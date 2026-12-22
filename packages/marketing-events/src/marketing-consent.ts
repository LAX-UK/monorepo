import type { MarketingEvent } from "@auction/types";

/** Outcome reason recorded when an event is skipped because marketing consent was not granted. */
export const MARKETING_CONSENT_NOT_GRANTED_REASON = "marketing_consent_not_granted";

/** Longest time, in seconds, that carried consent stays valid after it was captured (30 days). */
export const CARRIED_CONSENT_MAX_AGE = 30 * 24 * 60 * 60;

/** Tolerated clock skew, in seconds, between the capture time and the checking clock. */
export const CLOCK_SKEW_SECONDS = 300;

/**
 * A marketing event may reach Meta / server GTM only when marketing consent was granted.
 * Keyed on `consent.marketing`; the consent basis never grants permission. Carried consent
 * must also have a capture time (unix seconds) no older than `CARRIED_CONSENT_MAX_AGE` and no
 * further in the future than `CLOCK_SKEW_SECONDS`.
 * Shared by the API gate and the worker so stored rows are held to the same rule.
 *
 * @param now current time in milliseconds (injectable for tests).
 */
export function isMarketingConsentGranted(
  event: Pick<MarketingEvent, "consent">,
  now: number = Date.now(),
): boolean {
  const consent = event.consent;
  if (consent?.marketing !== true) return false;
  if (consent.source !== "carried") return true;

  const capturedAt = consent.capturedAt;
  if (typeof capturedAt !== "number" || !Number.isFinite(capturedAt)) return false;
  const age = Math.floor(now / 1000) - capturedAt;
  return age >= -CLOCK_SKEW_SECONDS && age <= CARRIED_CONSENT_MAX_AGE;
}
