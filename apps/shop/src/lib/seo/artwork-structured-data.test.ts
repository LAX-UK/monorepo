import type { PublicArtworkDetail } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";
import { artworkProductJsonLd } from "./artwork-structured-data";

const SITE = new URL("https://shop.thelax.art/");

function detail(overrides: Partial<PublicArtworkDetail> = {}): PublicArtworkDetail {
  return {
    slug: "warm-basket",
    title: "Warm Basket",
    artistName: "Emmett King",
    artistSlug: "emmett-king",
    imageUrl: "/warm-basket.webp",
    saleState: "for_sale",
    dimensions: null,
    medium: null,
    yearCreated: null,
    salesChannel: "shop",
    eligibleForEditionAllocation: true,
    printPricePence: 12_000,
    availability: { totalEditions: 24, state: "available" },
    description: "A still life.",
    images: [],
    heightCm: null,
    widthCm: null,
    depthCm: null,
    hasCertificate: false,
    ...overrides,
  };
}

function prices(pence: number) {
  const [product] = artworkProductJsonLd(detail({ printPricePence: pence }), SITE);
  const offers = product?.offers as {
    price: string;
    priceSpecification: { price: string };
    shippingDetails: { shippingRate: { value: string } };
  };
  return [offers.price, offers.priceSpecification.price, offers.shippingDetails.shippingRate.value];
}

describe("product structured data, byte for byte", () => {
  it("writes the whole document exactly as it was before the kit formatter", () => {
    const document = JSON.stringify(artworkProductJsonLd(detail(), SITE));
    expect(document).toBe(EXPECTED_DOCUMENT);
  });

  it("writes every price as a plain two-place decimal string", () => {
    const cases: Array<[number, string]> = [
      [0, "0.00"],
      [1, "0.01"],
      [5, "0.05"],
      [99, "0.99"],
      [100, "1.00"],
      [1_050, "10.50"],
      [12_000, "120.00"],
      [12_050, "120.50"],
      [99_999, "999.99"],
      [123_456, "1234.56"],
      [1_234_567, "12345.67"],
      [100_000_000, "1000000.00"],
    ];
    for (const [pence, text] of cases) {
      expect(prices(pence)[0], `price for ${pence}p`).toBe(text);
      expect(prices(pence)[1], `specification price for ${pence}p`).toBe(text);
    }
    expect(prices(12_000)[2]).toBe("15.00");
  });

  it("leaves the offer out when there is no price", () => {
    const [product] = artworkProductJsonLd(detail({ printPricePence: null }), SITE);
    expect(product && "offers" in product).toBe(false);
  });
});

const EXPECTED_DOCUMENT =
  '[{"@context":"https://schema.org","@type":"Product","@id":"https://shop.thelax.art/artworks/warm-basket#product","name":"Warm Basket by Emmett King","sku":"warm-basket","url":"https://shop.thelax.art/artworks/warm-basket","image":["https://shop.thelax.art/warm-basket.webp"],"description":"A still life.","category":"Limited edition print","offers":{"@type":"Offer","url":"https://shop.thelax.art/artworks/warm-basket","price":"120.00","priceCurrency":"GBP","priceSpecification":{"@type":"UnitPriceSpecification","price":"120.00","priceCurrency":"GBP","valueAddedTaxIncluded":true},"availability":"https://schema.org/InStock","itemCondition":"https://schema.org/NewCondition","seller":{"@type":"Organization","name":"lax shop","alternateName":["LAX Shop"],"legalName":"London Art Exchange Ltd"},"shippingDetails":{"@type":"OfferShippingDetails","shippingRate":{"@type":"MonetaryAmount","value":"15.00","currency":"GBP"},"shippingDestination":{"@type":"DefinedRegion","addressCountry":"GB"}},"hasMerchantReturnPolicy":{"@type":"MerchantReturnPolicy","applicableCountry":"GB","returnPolicyCategory":"https://schema.org/MerchantReturnFiniteReturnWindow","merchantReturnDays":14}}},{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Shop","item":"https://shop.thelax.art/"},{"@type":"ListItem","position":2,"name":"Editions","item":"https://shop.thelax.art/artworks"},{"@type":"ListItem","position":3,"name":"Warm Basket","item":"https://shop.thelax.art/artworks/warm-basket"}]}]';
