/**
 * Lot image page change: a search result's picture grows into the lot page's picture when the
 * visitor opens the lot. Both sides are a React `<ViewTransition>` with the same name and
 * `share="lax-morph"`; React pairs them for the one navigation and names nothing at rest.
 */

const SAFE_PREFIX = "lot-image-";

/** Stable, CSS-safe transition name for a lot's primary image. */
export function lotImageTransitionName(lotId: string): string {
  const safeId = lotId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${SAFE_PREFIX}${safeId}`;
}
