import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { lotProductJsonLd } from "./lot";

const lot = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Screenprint in colours",
  images: [],
  status: "draft",
  startingPrice: "4500.00",
  currentPrice: "4500.00",
  endTime: new Date("2026-12-13T19:00:00Z"),
  marketingDetails: {},
} as unknown as Lot;

const offer = (opts: Parameters<typeof lotProductJsonLd>[1]) =>
  lotProductJsonLd(lot, opts).offers as Record<string, unknown>;

const INSTOCK = "https://schema.org/InStock";

describe("lotProductJsonLd for a lot run on ATG", () => {
  it("quotes the starting price and availability while the lot is open or upcoming", () => {
    const o = offer({ catalogueOnly: true, atgOffer: { availability: INSTOCK } });
    expect(o).toMatchObject({ price: "4500.00", availability: INSTOCK });
    expect(o).not.toHaveProperty("priceValidUntil");
  });

  it("leaves the offer out entirely once the lot has closed: an offer with no price is invalid", () => {
    const ld = lotProductJsonLd(lot, { catalogueOnly: true, atgOffer: null });
    expect(ld).not.toHaveProperty("offers");
    expect(ld).toMatchObject({ "@type": "Product", name: "Screenprint in colours" });
  });

  it("never quotes a LAX current price or close, even outside the catalogue-only page", () => {
    const o = offer({ atgOffer: { availability: INSTOCK } });
    expect(o.price).toBe("4500.00");
    expect(o).not.toHaveProperty("priceValidUntil");
  });

  it("leaves a lot LAX runs itself as it was", () => {
    expect(offer({ catalogueOnly: true })).not.toHaveProperty("availability");
    expect(offer({ catalogueOnly: true })).toHaveProperty("price", "4500.00");
  });
});

describe("lotProductJsonLd seller", () => {
  it("names the auction house as the one making the offer, never a consignor", () => {
    expect(offer({ catalogueOnly: true }).seller).toEqual({
      "@type": "Organization",
      name: "London Auction Xchange LTD",
    });
    expect(JSON.stringify(lotProductJsonLd(lot))).not.toContain("Private seller");
  });
});
