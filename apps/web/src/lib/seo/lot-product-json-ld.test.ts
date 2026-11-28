import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { lotProductJsonLd } from "./structured-data";

const lot = {
  id: "l1",
  title: "Untitled",
  images: [],
  status: "draft",
  currentPrice: "123.00",
  startingPrice: "4000.00",
  endTime: new Date("2026-12-13T19:00:00Z"),
  marketingDetails: {},
} as unknown as Lot;

const offer = (ld: Record<string, unknown>) => ld.offers as Record<string, unknown>;

describe("lotProductJsonLd", () => {
  it("prices a lot LAX runs at its current price", () => {
    expect(offer(lotProductJsonLd(lot)).price).toBe("123.00");
  });

  it("offers an ATG-run lot at its starting price while it can be bid on", () => {
    const ld = lotProductJsonLd(lot, {
      atgOffer: { availability: "https://schema.org/InStock", quotePrice: true },
    });
    expect(offer(ld)).toMatchObject({
      price: "4000.00",
      availability: "https://schema.org/InStock",
    });
    expect(offer(ld)).not.toHaveProperty("priceValidUntil");
  });

  it("leaves the price out once the lot is closed, sold or not sold, and keeps availability", () => {
    const ld = lotProductJsonLd(lot, {
      atgOffer: { availability: "https://schema.org/SoldOut", quotePrice: false },
    });
    expect(offer(ld)).not.toHaveProperty("price");
    expect(offer(ld).availability).toBe("https://schema.org/SoldOut");
  });

  it("says nothing about availability while an ATG lot is closed with no result", () => {
    const ld = lotProductJsonLd(lot, { atgOffer: { availability: null, quotePrice: false } });
    expect(offer(ld)).not.toHaveProperty("availability");
  });
});
