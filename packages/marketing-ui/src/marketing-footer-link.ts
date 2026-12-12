import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";

/**
 * The one footer link, in every product's footer: underlined on hover (the colour does not
 * change), and a 44px row on touch screens so each link is a full touch target (UX audit
 * CSW-38). Products draw links with their own `Link` and pass this class.
 */
export const MARKETING_FOOTER_LINK_CLASS = cn(
  "inline-flex items-center rounded-sm font-footer-links text-base font-medium leading-6 text-lax-footer-fg/90 underline-offset-4 hover:underline pointer-coarse:min-h-11",
  FOCUS_RING,
);

/**
 * A footer column's list. On touch screens the 44px rows stand on their own, so the gap goes and
 * the column keeps about the same height.
 */
export const MARKETING_FOOTER_LIST_CLASS = "flex flex-col items-start gap-3 pointer-coarse:gap-0";
