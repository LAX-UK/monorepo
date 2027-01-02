/**
 * Email + shared hex tokens. Values mirror `@theme` in `apps/web/src/app/globals.css`
 * (light theme). Kept in sync by `tests/tokens.test.ts`.
 *
 * Accessibility: gold `#d4af37` is low-contrast on white — use only for accents
 * (dots, rules), not body text. Links use midnight. Body text uses textPrimary.
 */

import {
  BRAND_COLORS,
  BRAND_FONTS,
  BRAND_SURFACES,
  type LaxBrandProduct,
  PRODUCT_ACCENTS,
  PRODUCT_ACCENTS_ON_DARK,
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

/**
 * The designed dark version of an email, for mail apps that let an email style it. Values are the
 * dark side of the shared LAX tokens (`public/lax-system.css`) and shared surfaces, so email and
 * app dark mode match. Kept in step by `tests/email.test.ts`.
 */
export const EMAIL_DARK = {
  /** `--lax-page` */
  page: "#121414",
  /** `--lax-surface` */
  surface: "#181a1a",
  /** `--lax-fg`: headings and body */
  fg: "#ededeb",
  /** `--lax-muted`: secondary text and fact labels */
  secondary: "#a4a7a7",
  /** `--lax-subtle`: footer and notes */
  muted: "#8c8f8f",
  /** `--lax-line` */
  line: "#2b2e2e",
  /** `--lax-line-subtle` */
  lineSoft: "#222525",
  /** The paper primary button, with ink text, as the apps' dark primary. */
  ctaBg: BRAND_SURFACES.paper,
  ctaOn: "#181a1a",
  /** Behind a lot's picture, and the edge around it. */
  coverPaper: BRAND_SURFACES.paperOnDark,
  coverEdge: BRAND_SURFACES.workMatEdgeOnDark,
  /** `--lax-danger`: the alert accent */
  alert: "#ef6a5e",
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
 * Accent for an email's eyebrow dot and heading rule: the sending product's accent (Bid navy,
 * Shop aubergine, Account teal), or ink for products without one (lax.art). Alerts keep the status
 * red.
 */
export function emailAccentColor(product: LaxBrandProduct, category: EmailCategory): string {
  if (category === "alert") return COLORS.red;
  return PRODUCT_ACCENTS[product] ?? COLORS.ink;
}

/** Links, and the accent of everything that is not an alert, on the dark email surface. */
export function emailLinkColorOnDark(product: LaxBrandProduct): string {
  return PRODUCT_ACCENTS_ON_DARK[product] ?? EMAIL_DARK.fg;
}

/**
 * `emailAccentColor` for the dark version. Staff mail is neutral there, as are products without an
 * accent.
 */
export function emailAccentColorOnDark(product: LaxBrandProduct, category: EmailCategory): string {
  if (category === "alert") return EMAIL_DARK.alert;
  if (category === "admin") return EMAIL_DARK.fg;
  return emailLinkColorOnDark(product);
}
