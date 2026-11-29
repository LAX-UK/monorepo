import "server-only";

import { auctionsSignInIssuer } from "@/lib/auth/auctions-sign-in.server";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { buildAuctionsSignInFirstUrl } from "@auction/identity-contracts/auctions-sign-in";
import type { Sale } from "@auction/types";
import { parseWhiteLabelSaleLink, whiteLabelReturnPath } from "@auction/validators";

/** What the link reads from a sale: the page staff entered for it on LAX Auctions, if any. */
type AtgLinkSale = Pick<Sale, "atgWhiteLabelUrl">;

/**
 * Whether Register and Bid buttons go through our sign-in first. Off by default: it stays off
 * until LAX Auctions accepts the sign-in tokens.
 */
export function atgSignInFirstEnabled(): boolean {
  return process.env.ATG_SSO_LINKS_ENABLED?.trim().toLowerCase() === "true";
}

/** The sale's own page on LAX Auctions, or null when none is set or it is not on the site's host. */
function saleLink(sale: AtgLinkSale | null | undefined): string | null {
  return parseWhiteLabelSaleLink(sale?.atgWhiteLabelUrl, atgWhiteLabelUrl().hostname);
}

/**
 * Where a Register or Bid button for an ATG-run sale or lot goes: the sale's page, or the
 * LAX Auctions home when none is known. With sign-in first on, the same page, reached through
 * our authorise address so a visitor arrives signed in.
 */
export function atgBidHref(sale?: AtgLinkSale | null): string {
  const home = atgWhiteLabelUrl();
  const link = saleLink(sale);
  if (!atgSignInFirstEnabled()) return link ?? home.href;
  return buildAuctionsSignInFirstUrl({
    authBaseUrl: auctionsSignInIssuer(),
    tenantId: home.hostname,
    returnPath: link ? whiteLabelReturnPath(link) : "/",
  });
}
