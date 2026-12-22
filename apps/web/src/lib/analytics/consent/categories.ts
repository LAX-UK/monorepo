/** Non-optional site operation cookies — always on; not toggled in UI. */
export const CONSENT_CATEGORY_NECESSARY = "necessary" as const;

/** Measurement (e.g. GA4 via GTM). */
export const CONSENT_CATEGORY_ANALYTICS = "analytics" as const;

/** Ads / remarketing tags inside GTM. */
export const CONSENT_CATEGORY_MARKETING = "marketing" as const;

export type ConsentCategory =
  | typeof CONSENT_CATEGORY_NECESSARY
  | typeof CONSENT_CATEGORY_ANALYTICS
  | typeof CONSENT_CATEGORY_MARKETING;

/**
 * Whether anything on the site sets marketing cookies. Marketing is offered in the consent UI,
 * and granted by "Accept all", only when a marketing tag is configured.
 */
export function isMarketingOffered(): boolean {
  return process.env.NEXT_PUBLIC_MARKETING_TAGS === "true";
}

/** What "Accept all" grants: every category the site actually offers. */
export function acceptAllPrefs(): { analytics: boolean; marketing: boolean } {
  return { analytics: true, marketing: isMarketingOffered() };
}

/**
 * Whether the tag container may be on the page. The two choices are independent, and each tag in
 * the container is gated by its own consent type, so the container loads when either is on.
 * Every place that decides whether GTM is present goes through this one check.
 */
export function gtmAllowed(
  choice: { analytics: boolean; marketing: boolean } | null | undefined,
): boolean {
  return choice?.analytics === true || choice?.marketing === true;
}

/**
 * When the Marketing choice first shipped. A visitor who allowed analytics before this moment
 * was never offered advertising cookies, so they are asked once more. Set it to the release date
 * of the change that turns the switch on.
 */
export const MARKETING_CHOICE_LAUNCH = "2026-12-23T00:00:00.000Z";

/**
 * Whether to show the banner again to someone who has already chosen: they allowed analytics
 * but have no advertising choice (saved before the switch existed). Visitors who rejected
 * everything are not asked again. Any new choice carries a later timestamp and ends this.
 */
export function shouldAskAboutMarketing(
  snapshot: { analytics: boolean; marketing: boolean; ts: string } | null,
): boolean {
  if (!snapshot || !isMarketingOffered()) return false;
  if (!snapshot.analytics || snapshot.marketing) return false;
  const chosenAt = Date.parse(snapshot.ts);
  return Number.isFinite(chosenAt) && chosenAt < Date.parse(MARKETING_CHOICE_LAUNCH);
}
