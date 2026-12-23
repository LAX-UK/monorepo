import type { LaxBrandProduct } from "@auction/branding";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";

/**
 * The one wording for error, not-found and unavailable states in every client product (CSW-48).
 * Contractions with curly apostrophes, no "Please", and one ending: "Try again in a moment."
 * A product's own page may say more, but the title, the ending and the actions come from here.
 */

/** The single ending for a failure the person can retry. */
export const TRY_AGAIN_IN_A_MOMENT = "Try again in a moment.";

export const ERROR_STATE_COPY = {
  /** The retry action, on every error state. */
  retry: "Try again",
  /** A page, or the whole app, failed to render. */
  error: {
    title: "Something went wrong",
    description: `We couldn’t load this page. ${TRY_AGAIN_IN_A_MOMENT}`,
  },
  /** The address matches no page. */
  notFound: {
    title: "We can’t find that page",
    description: "The link may be mistyped, or the page may have moved.",
  },
  /** A service behind the page is down for now; the page itself is fine. */
  unavailable: {
    title: "This isn’t available right now",
    description: `Something on our side isn’t responding. ${TRY_AGAIN_IN_A_MOMENT}`,
  },
} as const;

/** The crash page's sentence, naming the product that failed: "We couldn’t load LAX Bid. …". */
export function errorPageDescription(product: LaxBrandProduct): string {
  return `We couldn’t load ${LAX_PRODUCT_NAMES[product]}. ${TRY_AGAIN_IN_A_MOMENT}`;
}

/**
 * The small line under a route error that support can match to a log: "Reference 3141592653".
 * The value is the digest Next gives the error.
 */
export function errorReferenceLine(digest: string): string {
  return `Reference ${digest}`;
}

/** The way out of an error page: "Go to the LAX Shop home page". */
export function homePageLinkLabel(product: LaxBrandProduct): string {
  return `Go to the ${LAX_PRODUCT_NAMES[product]} home page`;
}
