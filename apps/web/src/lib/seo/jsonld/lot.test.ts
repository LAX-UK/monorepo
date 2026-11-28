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

describe("lotProductJsonLd for a lot run on ATG", () => {
  it("quotes the starting price only, with the availability it is given", () => {
    const o = offer({ catalogueOnly: true, atgAvailability: "https://schema.org/InStock" });
    expect(o).toMatchObject({ price: "4500.00", availability: "https://schema.org/InStock" });
    expect(o).not.toHaveProperty("priceValidUntil");
  });

  it("marks the result after the auction closes", () => {
    expect(
      offer({ catalogueOnly: true, atgAvailability: "https://schema.org/SoldOut" }).availability,
    ).toBe("https://schema.org/SoldOut");
    expect(
      offer({ catalogueOnly: true, atgAvailability: "https://schema.org/Discontinued" })
        .availability,
    ).toBe("https://schema.org/Discontinued");
  });

  it("says nothing about availability while the lot is closed with no result", () => {
    expect(offer({ catalogueOnly: true, atgAvailability: null })).not.toHaveProperty(
      "availability",
    );
  });

  it("never quotes a LAX current price or close, even outside the catalogue-only page", () => {
    const o = offer({ atgAvailability: "https://schema.org/InStock" });
    expect(o.price).toBe("4500.00");
    expect(o).not.toHaveProperty("priceValidUntil");
  });

  it("leaves a lot LAX runs itself as it was", () => {
    expect(offer({ catalogueOnly: true })).not.toHaveProperty("availability");
  });
});
