/** Single source of truth for LAX Bid's marketing / SEO branding (SRP). */

import { LEGAL_ENTITIES } from "./legal-entity.js";
import { LAX_PRODUCT_FORMER_NAMES, LAX_PRODUCT_NAMES } from "./product-names.js";

export const SITE_NAME = LAX_PRODUCT_NAMES.bid;
export const SITE_SHORT_NAME = LAX_PRODUCT_NAMES.bid;
/** The company behind LAX Bid, as named in Bid's copy and descriptions. */
export const SITE_COMPANY_NAME = LEGAL_ENTITIES["london-auction-xchange"].tradingName;
/**
 * The house name in LAX Bid's existing page copy (About, contact and shipping addresses, social
 * labels), kept as the business team wrote it. Descriptions and legal lines use the company above.
 */
export const SITE_HOUSE_NAME = "London Art Exchange";
export const SITE_SEO_NAME = `${SITE_NAME} by ${SITE_COMPANY_NAME}`;
/**
 * How Bid was written before the family named itself in lower case. Search engines keep matching
 * people who search the old way when these sit in schema.org `alternateName`.
 */
const SITE_FORMER_NAMES = [
  ...LAX_PRODUCT_FORMER_NAMES.bid,
  `LAX Bid by ${SITE_COMPANY_NAME}`,
] as const;
export const SITE_ALTERNATE_NAMES = [
  "LAX",
  SITE_COMPANY_NAME,
  SITE_SEO_NAME,
  ...SITE_FORMER_NAMES,
] as const;
export const SITE_TAGLINE = `The dedicated auction platform of ${SITE_COMPANY_NAME} for fine art, rare collectibles, and culturally significant assets.`;
export const SITE_TWITTER_HANDLE = "@lax_bid";
export const SITE_CONTACT_EMAIL = "info@lax.bid";
export const SITE_SUPPORT_EMAIL = "support@lax.bid";
export const SITE_PRESS_EMAIL = "pr@lax.bid";
export const SITE_CONSIGNMENT_EMAIL = "consignment@lax.bid";
export const SITE_COMPLAINTS_EMAIL = "complaints@lax.bid";
export const SITE_TELEPHONE_DISPLAY = "0800 208 4800";
export const SITE_TELEPHONE_HREF = "08002084800";
export const SITE_TELEPHONE_SCHEMA = "+44-800-208-4800";
export const SITE_BUSINESS_ADDRESS = {
  streetAddress: "156 New Cavendish Street",
  addressLocality: "London",
  addressRegion: "Marylebone",
  postalCode: "W1W 6YW",
  addressCountry: "GB",
} as const;
export const SITE_BUSINESS_ADDRESS_LINES = [
  SITE_HOUSE_NAME,
  "156 New Cavendish Street",
  "Marylebone",
  "London W1W 6YW",
  "United Kingdom",
] as const;
export const SITE_BUSINESS_ADDRESS_INLINE =
  "156 New Cavendish Street, Marylebone, London W1W 6YW, United Kingdom.";
export const SITE_BUSINESS_HOURS_LABEL = "Weekdays, 09:00 - 18:00 GMT (viewings by appointment).";
export const SITE_BUYERS_PREMIUM_STANDARD = "15%";
export const SITE_BUYERS_PREMIUM_THRESHOLD = "£500,000";
export const SITE_BUYERS_PREMIUM_ABOVE_THRESHOLD = "10%";
export const SITE_UK_VAT_RATE = "20%";
export const SITE_THEME_COLOR_LIGHT = "#ffffff";
export const SITE_THEME_COLOR_DARK = "#121414";

/** Static mark in `apps/web/public/` */
export const SITE_LOGO_PATH = "/logo.svg";
/** Compact mark for narrow chrome (e.g. collapsed dashboard sidebar). */
export const SITE_LOGO_SHORT_PATH = "/logo-short.svg";
/** Mark + LAX wordmark without full tagline (e.g. mobile marketing header). */
export const SITE_LOGO_TEXT_PATH = "/logo-text.svg";
/** Light-fill wordmark for dark surfaces (hero header, dark theme). */
export const SITE_LOGO_LIGHT_PATH = "/logo-light.svg";
/** Light-fill compact mark for dark surfaces. */
export const SITE_LOGO_TEXT_LIGHT_PATH = "/logo-text-light.svg";
/** Light-fill icon-only mark for collapsed dashboard sidebar on dark surfaces. */
export const SITE_LOGO_SHORT_LIGHT_PATH = "/logo-short-light.svg";

const LOGO_LIGHT_PATH_BY_SRC: Record<string, string> = {
  [SITE_LOGO_PATH]: SITE_LOGO_LIGHT_PATH,
  [SITE_LOGO_TEXT_PATH]: SITE_LOGO_TEXT_LIGHT_PATH,
  [SITE_LOGO_SHORT_PATH]: SITE_LOGO_SHORT_LIGHT_PATH,
};

/** Returns the light-on-dark variant for a logo src, if one exists. */
export function siteLogoLightPath(src: string): string | null {
  return LOGO_LIGHT_PATH_BY_SRC[src] ?? null;
}
