import { parseAtgSaleLink } from "@auction/types";

/**
 * Where a visitor lands on LAX Auctions for a sale: the sale's own page when staff have set it,
 * otherwise the site's home. The address is checked again here, so one that is stored wrongly, or
 * for another host after the site moves, can never become a link.
 */
export function atgSaleDeepLink(saleLink: string | undefined, site: URL): URL {
  const parsed = saleLink ? parseAtgSaleLink(saleLink, site.href) : null;
  return parsed?.ok ? new URL(parsed.url) : site;
}
