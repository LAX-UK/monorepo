/*
 * Its own module so that apps' client bundles, which take other tokens from `tokens.ts`, drop it.
 */
import { BRAND_SURFACES, type LaxBrandProduct, PRODUCT_ACCENTS_ON_DARK } from "./brand-identity.js";
import type { EmailCategory } from "./tokens.js";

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
