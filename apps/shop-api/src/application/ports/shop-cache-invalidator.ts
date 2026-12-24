/**
 * Tells lax shop that published catalogue content changed so it can drop its cached reads (the
 * header menus' categories and artists among them). Implementations reject when the notification
 * could not be delivered; callers decide whether that matters (for staff writes it never does,
 * lax shop's own five-minute expiry is the fallback).
 */
export interface ShopCacheInvalidator {
  invalidateCatalogue(): Promise<void>;
}
