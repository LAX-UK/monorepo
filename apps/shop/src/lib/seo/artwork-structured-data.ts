import {
  type JsonLd,
  LAX_PRODUCT_FORMER_NAMES,
  LAX_PRODUCT_NAMES,
  breadcrumbJsonLd,
  legalEntityFor,
} from "@auction/branding";
import type { PublicArtworkDetail } from "@auction/shop-contracts";
import { FULFILMENT_SURCHARGE_PENCE } from "@auction/shop-domain";
import { toDecimalAmount } from "@auction/ui/lib/money-parse";

const SCHEMA = "https://schema.org";
const SHOP_NAME = LAX_PRODUCT_NAMES.shop;
/** How the shop was written before the family named itself in lower case; kept so searches for it still match. */
const SHOP_FORMER_NAMES = LAX_PRODUCT_FORMER_NAMES.shop;
/** The company that sells Shop editions. */
const SELLER_LEGAL_NAME = legalEntityFor("shop").name;

function absolute(siteUrl: URL, pathOrUrl: string): string {
  return new URL(pathOrUrl, siteUrl).toString();
}

function compact(record: Record<string, unknown>): JsonLd {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value != null));
}

function offer(artwork: PublicArtworkDetail, url: string): JsonLd | undefined {
  if (artwork.printPricePence === null) return undefined;
  const soldOut = artwork.saleState === "sold" || artwork.availability.state === "sold_out";
  const price = toDecimalAmount(artwork.printPricePence);
  return {
    "@type": "Offer",
    url,
    price,
    priceCurrency: "GBP",
    // UK prices include VAT.
    priceSpecification: {
      "@type": "UnitPriceSpecification",
      price,
      priceCurrency: "GBP",
      valueAddedTaxIncluded: true,
    },
    availability: `${SCHEMA}/${soldOut ? "SoldOut" : "InStock"}`,
    itemCondition: `${SCHEMA}/NewCondition`,
    seller: {
      "@type": "Organization",
      name: SHOP_NAME,
      alternateName: SHOP_FORMER_NAMES,
      legalName: SELLER_LEGAL_NAME,
    },
    shippingDetails: {
      "@type": "OfferShippingDetails",
      shippingRate: {
        "@type": "MonetaryAmount",
        value: toDecimalAmount(FULFILMENT_SURCHARGE_PENCE.uk_insured_delivery),
        currency: "GBP",
      },
      shippingDestination: { "@type": "DefinedRegion", addressCountry: "GB" },
    },
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "GB",
      returnPolicyCategory: `${SCHEMA}/MerchantReturnFiniteReturnWindow`,
      merchantReturnDays: 14,
    },
  };
}

/** Product (with its Offer: VAT-inclusive GBP price and availability) and its breadcrumb trail. */
export function artworkProductJsonLd(artwork: PublicArtworkDetail, siteUrl: URL): JsonLd[] {
  const path = `/artworks/${encodeURIComponent(artwork.slug)}`;
  const url = absolute(siteUrl, path);
  const images = [
    ...new Set(
      [...(artwork.images ?? []).map((image) => image.url), artwork.imageUrl]
        .filter((image): image is string => Boolean(image))
        .map((image) => absolute(siteUrl, image)),
    ),
  ];
  return [
    compact({
      "@context": SCHEMA,
      "@type": "Product",
      "@id": `${url}#product`,
      name: `${artwork.title} by ${artwork.artistName}`,
      sku: artwork.slug,
      url,
      image: images.length > 0 ? images : undefined,
      description: artwork.description ?? undefined,
      category: "Limited edition print",
      offers: offer(artwork, url),
    }),
    breadcrumbJsonLd(siteUrl.origin, [
      { name: "Shop", path: "/" },
      { name: "Editions", path: "/artworks" },
      { name: artwork.title, path },
    ]),
  ];
}
