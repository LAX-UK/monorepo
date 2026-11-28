import { coerceToIsoString } from "@/lib/data/http/parse";
import { lotChargeCurrency } from "@/lib/money/currency";
import { lotPath } from "@/lib/seo/url";
import { getSiteUrl } from "@/lib/site-url";
import type { Lot, PublicLotView } from "@auction/types";

export function lotProductJsonLd(
  auction: Lot | PublicLotView,
  opts: {
    artistName?: string;
    sellerName?: string;
    /**
     * The public lot page (CO-7): its HTML is built from cached reads and carries no live bid
     * state, so the offer quotes the opening price and says nothing about availability or the
     * close.
     */
    catalogueOnly?: boolean;
    /**
     * A lot run on ATG: LAX holds no live price for it, so the offer quotes the starting price
     * only while the lot is open or upcoming, and the given availability (null says nothing),
     * whatever the lot's own LAX status.
     */
    atgOffer?: { availability: string | null; startingPrice: boolean };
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
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: auction.title,
    description: auction.description ?? undefined,
    image: auction.images.length ? auction.images : undefined,
    ...(opts.artistName ? { brand: { "@type": "Brand", name: opts.artistName } } : {}),
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: lotChargeCurrency(auction),
      ...(atg && !atg.startingPrice
        ? {}
        : { price: catalogueOnly || atg ? auction.startingPrice : auction.currentPrice }),
      ...(availability ? { availability } : {}),
      ...(priceValidUntil ? { priceValidUntil } : {}),
      ...(opts.sellerName ? { seller: { "@type": "Organization", name: opts.sellerName } } : {}),
    },
  };
}
