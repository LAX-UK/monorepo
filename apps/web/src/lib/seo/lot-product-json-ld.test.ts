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

  it("offers an ATG-run lot at its starting price, never the LAX bid", () => {
    const ld = lotProductJsonLd(lot, {
      atgOffer: { availability: "https://schema.org/InStock", price: "4000.00" },
    });
    expect(offer(ld)).toMatchObject({
      price: "4000.00",
      availability: "https://schema.org/InStock",
    });
  });

  it("gives an ATG-run lot with a result no price", () => {
    const ld = lotProductJsonLd(lot, {
      atgOffer: { availability: "https://schema.org/SoldOut", price: null },
    });
    expect(offer(ld)).not.toHaveProperty("price");
    expect(offer(ld).availability).toBe("https://schema.org/SoldOut");
  });
});
