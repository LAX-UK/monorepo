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
 * Whether a saved choice grants Marketing. Marketing counts only while it is offered, so with the
 * build flag off a cookie saved with marketing on does not grant it.
 */
export function marketingGranted(
  choice: { analytics: boolean; marketing: boolean } | null | undefined,
): boolean {
  return isMarketingOffered() && choice?.marketing === true;
}

/**
 * Whether the tag container may be on the page. The two choices are independent, and each tag in
 * the container is gated by its own consent type, so the container loads when either is on.
 * Marketing counts only while it is offered, so turning the build flag off restores
 * analytics-only behaviour even for cookies saved with marketing on. Every place that decides
 * whether GTM is present goes through this one check.
 */
export function gtmAllowed(
  choice: { analytics: boolean; marketing: boolean } | null | undefined,
): boolean {
  return choice?.analytics === true || marketingGranted(choice);
}

/**
 * Whether advertising conversions (sign-up, login, wishlist, bid, checkout, purchase) may be
 * pushed. They are advertising events, so they need the container on the page and an explicit
 * Marketing choice. With the build flag off, Marketing is never granted, so none are pushed.
 */
export function conversionAllowed(
  choice: { analytics: boolean; marketing: boolean } | null | undefined,
): boolean {
  return gtmAllowed(choice) && marketingGranted(choice);
}

/**
 * Whether to show the banner again to someone who has already chosen: they allowed analytics,
 * declined Marketing, and made that choice when Marketing was not offered (the cookie has no
 * `marketingOffered` flag). Visitors who rejected everything are not asked again. Any choice
 * saved while Marketing is offered carries the flag and ends this, whenever the flag went live.
 */
export function shouldAskAboutMarketing(
  snapshot: { analytics: boolean; marketing: boolean; marketingOffered?: boolean } | null,
): boolean {
  if (!snapshot || !isMarketingOffered()) return false;
  if (!snapshot.analytics || snapshot.marketing) return false;
  return snapshot.marketingOffered !== true;
}
