import type { LaxBrandProduct } from "./brand-identity.js";
import {
  EMAIL_LOCKUP_DENSITIES,
  emailLockupFileName,
  emailLockupSize,
} from "./lockup/email-lockup.js";
import { LAX_PRODUCT_NAMES } from "./product-names.js";

/** Last resort for local scripts/tests — never production (avoids wrong logos in staging/test). */
const DEV_FALLBACK_EMAIL_SITE_URL = "http://localhost:3000";

function resolveEmailSiteUrl(): string {
  const fromEnv =
    typeof process !== "undefined" && process.env
      ? (process.env.EMAIL_ASSETS_BASE_URL ??
        process.env.NEXT_PUBLIC_SITE_URL ??
        process.env.WEB_ORIGIN)
      : undefined;
  const trimmed = typeof fromEnv === "string" ? fromEnv.trim() : "";
  if (!trimmed) return DEV_FALLBACK_EMAIL_SITE_URL;
  return trimmed.replace(/\/$/, "");
}

/** Public web origin used for hosted email assets and primary CTAs (logo, dashboard link). */
export const EMAIL_SITE_URL = resolveEmailSiteUrl();

export type EmailProductLogo = {
  readonly url: string;
  readonly url2x: string;
  /** The same lockup drawn for a dark surface, at the same size. */
  readonly darkUrl: string;
  readonly darkUrl2x: string;
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly alt: string;
};

/** A product's lockup PNGs in `apps/web/public/email/`, generated from the lockup vectors. */
function productLogo(product: LaxBrandProduct): EmailProductLogo {
  const { width, height } = emailLockupSize(product);
  return {
    url: `${EMAIL_SITE_URL}/email/${emailLockupFileName(product, "light", "1x")}`,
    url2x: `${EMAIL_SITE_URL}/email/${emailLockupFileName(product, "light", "2x")}`,
    darkUrl: `${EMAIL_SITE_URL}/email/${emailLockupFileName(product, "dark", "1x")}`,
    darkUrl2x: `${EMAIL_SITE_URL}/email/${emailLockupFileName(product, "dark", "2x")}`,
    displayWidth: width,
    displayHeight: height,
    alt: LAX_PRODUCT_NAMES[product],
  };
}

/** The lockup at the top of each product's email; mail from one product never shows another's. */
export const EMAIL_PRODUCT_LOGOS: Readonly<Record<LaxBrandProduct, EmailProductLogo>> = {
  bid: productLogo("bid"),
  shop: productLogo("shop"),
  art: productLogo("art"),
  account: productLogo("account"),
};

export const EMAIL_LOGO_URL = EMAIL_PRODUCT_LOGOS.bid.url;
/** Retina asset, used in `srcSet` where supported. */
export const EMAIL_LOGO_URL_2X = EMAIL_PRODUCT_LOGOS.bid.url2x;
/** Display width in email HTML (height scales) */
export const EMAIL_LOGO_DISPLAY_WIDTH = EMAIL_PRODUCT_LOGOS.bid.displayWidth;
/** Pixel size of the file at `EMAIL_LOGO_URL`. */
export const EMAIL_LOGO_SRC_WIDTH = EMAIL_LOGO_DISPLAY_WIDTH * EMAIL_LOCKUP_DENSITIES["1x"];
export const EMAIL_LOGO_SRC_HEIGHT =
  EMAIL_PRODUCT_LOGOS.bid.displayHeight * EMAIL_LOCKUP_DENSITIES["1x"];
export const EMAIL_LOGO_ALT = EMAIL_PRODUCT_LOGOS.bid.alt;

export const EMAIL_ACCOUNT_LOCKUP_URL = EMAIL_PRODUCT_LOGOS.account.url;
export const EMAIL_ACCOUNT_LOCKUP_URL_2X = EMAIL_PRODUCT_LOGOS.account.url2x;
export const EMAIL_ACCOUNT_LOCKUP_DISPLAY_WIDTH = EMAIL_PRODUCT_LOGOS.account.displayWidth;
export const EMAIL_ACCOUNT_LOCKUP_DISPLAY_HEIGHT = EMAIL_PRODUCT_LOGOS.account.displayHeight;
export const EMAIL_ACCOUNT_LOCKUP_ALT = EMAIL_PRODUCT_LOGOS.account.alt;

/** Primary post-welcome / transactional CTA to the signed-in app. */
export const EMAIL_DASHBOARD_URL = `${EMAIL_SITE_URL}/home`;
