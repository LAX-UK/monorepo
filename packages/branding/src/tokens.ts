/**
 * Email + shared hex tokens. Values mirror `@theme` in `apps/web/src/app/globals.css`
 * (light theme). Kept in sync by `tests/tokens.test.ts`.
 *
 * Accessibility: gold `#d4af37` is low-contrast on white — use only for accents
 * (dots, rules), not body text. Links take the sending product's accent
 * (`emailLinkColor`). Body text uses textPrimary.
 */

import {
  BRAND_COLORS,
  BRAND_FONTS,
  type LaxBrandProduct,
  PRODUCT_ACCENTS,
} from "./brand-identity.js";

export const COLORS = {
  /** `--color-brand-900` / `--color-brand-obsidian` */
  ink: BRAND_COLORS.obsidian,
  /** `--color-page-bg` — neutral web shell (not brand cream) */
  pageBg: "#ffffff",
  /** `--color-paper-cream` — the brand cream, as paper for email */
  paper: BRAND_COLORS.lightCream,
  /** `--color-surface-container-lowest` */
  surface: "#ffffff",
  /** `--color-brand-500` */
  textPrimary: "#191919",
  /** `--color-brand-400` / `--color-on-surface-variant` */
  textSecondary: "#525252",
  /** `--color-brand-300` */
  textMuted: "#757575",
  /** `--color-nav-border` */
  border: "#e6e8eb",
  /** `--color-footer-soft` */
  borderSoft: "#ededef",
  /** `--color-link` / `--color-brand-midnight` */
  link: BRAND_COLORS.midnight,
  /** The dot in the email header only. No interface uses gold. */
  gold: "#d4af37",
  /** `--color-live-red` */
  red: "#e83030",
  /** Same as textSecondary — category accent for account/admin */
  graphite: "#525252",
  /** `--color-cta-bg` */
  ctaBg: BRAND_COLORS.obsidian,
  /** `--color-cta-on` */
  ctaOn: BRAND_COLORS.lightCream,
  /**
   * `--lax-subtle` (light). The 1px edge of the primary email button, so its shape survives a mail
   * app's forced dark mode.
   */
  ctaEdge: "#666969",
} as const;

/** Mirrors `--radius-lg` (0.25rem) */
export const EMAIL_RADIUS_PX = 4;

/**
 * Email-safe stacks: brand fonts with system fallbacks (clients rarely load webfonts).
 * Outfit for the interface and body, Montserrat for titles only.
 */
export const FONT_STACK_BODY =
  `"${BRAND_FONTS.secondary}", Helvetica, Arial, "Helvetica Neue", sans-serif` as const;
export const FONT_STACK_HEADING =
  `"${BRAND_FONTS.primary}", Helvetica, Arial, "Helvetica Neue", sans-serif` as const;
export const FONT_STACK_SUPPORTING = FONT_STACK_BODY;

export type EmailCategory = "account" | "auction" | "finance" | "alert" | "admin";

/**
 * A link in an email from `product`: its accent (Bid navy, Shop aubergine, Account teal), or ink
 * for products without one (lax art).
 */
export function emailLinkColor(product: LaxBrandProduct): string {
  return PRODUCT_ACCENTS[product] ?? COLORS.ink;
}

/** Accent for an email's eyebrow dot and heading rule: the link colour, but red on alerts. */
export function emailAccentColor(product: LaxBrandProduct, category: EmailCategory): string {
  return category === "alert" ? COLORS.red : emailLinkColor(product);
}
