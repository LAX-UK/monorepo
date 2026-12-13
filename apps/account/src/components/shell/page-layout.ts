import { MARKETING_PAGE_GUTTER_X } from "@auction/branding";

/**
 * The page widths, defined once. `narrow` is the column for forms and settings (Personal details,
 * Security, Privacy, Help, email change, delete account); `wide` is for pages that lay out cards or
 * tables side by side (Home, Portfolio, Money). `centred` is the single column used when there is
 * no menu (the error page and a signed-out 404).
 */
export const PAGE_WIDTH = {
  narrow: "max-w-3xl",
  wide: "max-w-5xl",
  centred: "mx-auto max-w-2xl",
} as const;
export type PageWidth = "narrow" | "wide";

/** Widest the header and page may grow on a large screen. */
const CONTAINER_MAX = "max-w-[1440px]";
/** The frame's container: header, menu and page share it. */
export const ACCOUNT_CONTAINER = `mx-auto w-full ${CONTAINER_MAX} ${MARKETING_PAGE_GUTTER_X}`;

/** The gap between the menu and the page, 40px, and 56px from `lg`. */
export const ACCOUNT_BODY_GAP = "gap-10 lg:gap-14";
/** The space above and below the page, 32px, and 40px from `sm`. */
export const ACCOUNT_BODY_PADDING_Y = "py-8 sm:py-10";
/** The gap between the parts of a page, 32px. */
export const ACCOUNT_PAGE_GAP = "gap-8";
/** The header's row under the family bar: 64px, 72px from `lg`. */
export const ACCOUNT_HEADER_HEIGHT = "h-16 lg:h-[72px]";
/** The family bar above it: 36px, shown from `lg`. */
export const ACCOUNT_FAMILY_BAR = "hidden min-h-9 lg:block";
/** The width of the menu's column, 240px, which the loading screens keep free. */
export const ACCOUNT_MENU_WIDTH = "w-60";
