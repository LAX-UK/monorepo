import "server-only";

import { atgSsoLink } from "@/lib/auth/atg-sso-link";
import { auctionsSignInIssuer } from "@/lib/auth/auctions-sign-in.server";
import { atgSaleDeepLink } from "@/lib/catalog/atg-sale-link";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";

/** Signing in through LAX first stays off until LAX Auctions accepts our sign-in token. */
function ssoLinksEnabled(): boolean {
  return process.env.ATG_SSO_LINKS_ENABLED?.trim().toLowerCase() === "true";
}

/** The sign-in service's settings, or null when they are incomplete (the plain link is used). */
function ssoConfig(): { issuer: string; tenantId: string } | null {
  const tenantId = process.env.ATG_SSO_TENANT_ID?.trim();
  if (!tenantId) return null;
  try {
    return { issuer: auctionsSignInIssuer(), tenantId };
  } catch {
    return null;
  }
}

/**
 * Where the buttons to bid on LAX Auctions go: the sale's page there, through LAX sign-in when
 * that is switched on and set up, and the plain page otherwise.
 */
export function atgSaleHref(saleLink: string | undefined): string {
  const deepLink = atgSaleDeepLink(saleLink, atgWhiteLabelUrl());
  const config = ssoLinksEnabled() ? ssoConfig() : null;
  return config ? atgSsoLink(deepLink, config) : deepLink.href;
}
