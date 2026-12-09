/**
 * Shared marketing interaction tokens (Tailwind class strings).
 * Bid imports the same constants from apps/web/src/lib/marketing/chrome.ts;
 * Shop and other apps should import from @auction/branding.
 */

/** Single focus ring for marketing chrome + link-cards. */
export const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Focus-within ring for card-as-link shells. */
export const FOCUS_WITHIN_RING =
  "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring";

/**
 * Card frame: the shared card hover of the kit (packages/ui/src/lax/hover-press.css, MO9). With a
 * mouse the frame lifts 1px, `MARKETING_CARD_MEDIA_HOVER` images inside it zoom to 1.02 and a
 * `lax-card-title` is underlined; the hover ring is a colour change, not motion.
 */
export const MARKETING_CARD_LIFT =
  "lax-card lax-card-lift motion-safe:hover:ring-1 motion-safe:hover:ring-primary/20";

/** An image (or picture layer) inside a `MARKETING_CARD_LIFT` frame that zooms to 1.02 on hover. */
export const MARKETING_CARD_MEDIA_HOVER = "lax-card-zoom";

/** Inline text link inside prose / legal / content pages. Always underlined: WCAG 1.4.1 forbids colour-only links in text. */
export const MARKETING_PROSE_LINK = `rounded-sm text-link underline decoration-1 underline-offset-4 hover:decoration-2 ${FOCUS_RING}`;

/** Standard inline link — admin, dashboard, auth (midnight). */
export const INLINE_LINK = `text-link underline-offset-4 hover:underline ${FOCUS_RING}`;

/** Uppercase label-style action link (midnight secondary brand). */
export const LABEL_LINK = "font-label text-xs text-secondary hover:underline";

/** Horizontal padding rhythm shared by all LAX shells: 16 / 24 / 40px (lax.art Figma). */
export const MARKETING_PAGE_GUTTER_X = "px-4 md:px-6 lg:px-10";

/** Centered full-width column with standard horizontal gutters. */
export const MARKETING_PAGE_GUTTER = `mx-auto w-full ${MARKETING_PAGE_GUTTER_X}`;

/** Widest the marketing column grows. */
export const MARKETING_PAGE_MAX_WIDTH = "max-w-[var(--container-max,1440px)]";

/** Outer marketing column. */
export const MARKETING_PAGE_SHELL = `${MARKETING_PAGE_GUTTER} ${MARKETING_PAGE_MAX_WIDTH}`;

/** Inner reading / catalogue column. */
export const MARKETING_PAGE_INNER = `${MARKETING_PAGE_GUTTER} max-w-[var(--container-inner,1376px)]`;

/** Catalogue toolbar / rail horizontal rhythm (matches page inner). */
export const MARKETING_CATALOG_GUTTER = MARKETING_PAGE_GUTTER;

/** Negative margin to bleed sticky list toolbars to the shell edge (pairs with MARKETING_CATALOG_GUTTER). */
export const MARKETING_LIST_TOOLBAR_BLEED = "-mx-4 md:-mx-6 lg:-mx-10";

/**
 * Where the visible header ends. Sticky bars and banners that sit under the fixed header use this
 * as their `top`, so they follow the header as its LAX top bar slides away. Content that must
 * clear the whole header at the top of the page keeps `--header-height`.
 */
export const STICKY_UNDER_HEADER_TOP = "top-[var(--header-offset,var(--header-height,4rem))]";

/** Top padding for catalogue hubs with sticky toolbars (aligns with site header). */
export const MARKETING_CATALOG_PT = "pt-[var(--header-height)]";

/** Shared list-view band shell (search, archive, catalogue list). */
export const MARKETING_CATALOG_LIST_SHELL =
  "mx-auto max-w-[var(--container-inner,1376px)] border-y border-border-hairline bg-surface-container-lowest sm:rounded-xl sm:border sm:border-border-hairline";

/** Two-column catalogue hub: filter rail (16–18rem) + flexible main. */
export const MARKETING_CATALOG_FILTER_GRID =
  "grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10";

/** First grid column: filter rail slot (hidden below `lg`). */
export const MARKETING_CATALOG_FILTER_RAIL_SLOT = "hidden lg:block";

/** Second grid column: catalogue results (grid, list, calendar). */
export const MARKETING_CATALOG_MAIN_COLUMN = "min-w-0";
