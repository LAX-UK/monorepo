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
