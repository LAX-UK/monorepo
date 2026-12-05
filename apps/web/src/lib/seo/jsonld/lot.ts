import { coerceToIsoString } from "@/lib/data/http/parse";
import { lotChargeCurrency } from "@/lib/money/currency";
import { lotPath } from "@/lib/seo/url";
import { getSiteUrl } from "@/lib/site-url";
import { LEGAL_ENTITIES } from "@auction/branding";
import type { Lot, PublicLotView } from "@auction/types";

const AUCTION_HOUSE_NAME = LEGAL_ENTITIES["london-auction-xchange"].name;

export function lotProductJsonLd(
  auction: Lot | PublicLotView,
  opts: {
    artistName?: string;
    /**
     * The public lot page (CO-7): its HTML is built from cached reads and carries no live bid
     * state, so the offer quotes the opening price and says nothing about availability or the
     * close.
     */
    catalogueOnly?: boolean;
    /**
     * A lot run on ATG: LAX holds no live price for it, so the offer quotes the starting price
     * and the given availability, whatever the lot's own LAX status. `null` leaves the offer out
     * altogether (a closed lot: an offer with no price is not valid).
     */
    atgOffer?: { availability: string } | null;
  } = {},
): Record<string, unknown> {
  const base = getSiteUrl();
  const url = `${base}${lotPath(auction)}`;
  const catalogueOnly = opts.catalogueOnly === true;
  const atg = opts.atgOffer;
  const availability = atg
    ? atg.availability
    : catalogueOnly
      ? null
      : auction.status === "ended"
        ? "https://schema.org/SoldOut"
        : auction.status === "active"
          ? "https://schema.org/InStock"
          : "https://schema.org/PreOrder";
  const priceValidUntil = catalogueOnly || atg ? null : coerceToIsoString(auction.endTime);
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: auction.title,
    description: auction.description ?? undefined,
    image: auction.images.length ? auction.images : undefined,
    ...(opts.artistName ? { brand: { "@type": "Brand", name: opts.artistName } } : {}),
  };
  if (atg === null) return product;
  return {
    ...product,
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: lotChargeCurrency(auction),
      price: catalogueOnly || atg ? auction.startingPrice : auction.currentPrice,
      ...(availability ? { availability } : {}),
      ...(priceValidUntil ? { priceValidUntil } : {}),
      // The auction house makes the offer: a lot's consignor is never named.
      seller: { "@type": "Organization", name: AUCTION_HOUSE_NAME },
    },
  };
}
