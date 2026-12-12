import type { PublicArtworkDetail } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";
import { presentArtworkAvailability } from "./artwork-availability.presenter.js";

const artwork = (overrides: Partial<PublicArtworkDetail> = {}): PublicArtworkDetail => ({
  slug: "warm-basket",
  title: "Warm Basket",
  artistName: "Flora Powers",
  artistSlug: "flora-powers",
  description: null,
  imageUrl: null,
  saleState: "for_sale",
  dimensions: null,
  yearCreated: null,
  medium: null,
  salesChannel: "art",
  eligibleForEditionAllocation: true,
  printPricePence: 12000,
  availability: { totalEditions: 24, state: "available" },
  ...overrides,
});

describe("presentArtworkAvailability", () => {
  it("presents an available edition with its size and allocation guidance", () => {
    expect(presentArtworkAvailability(artwork())).toEqual({
      status: { label: "Available", tone: "success", shape: "dot" },
      headline: "Limited edition of 24",
      detail: "Edition numbers are assigned when your purchase is confirmed.",
      isEdition: true,
    });
  });

  it("shows a sold-out edition", () => {
    expect(
      presentArtworkAvailability(
        artwork({ availability: { totalEditions: 24, state: "sold_out" } }),
      ),
    ).toEqual({
      status: { label: "Sold out", tone: "neutral", shape: "check" },
      headline: "Limited edition of 24",
      detail: null,
      isEdition: true,
    });
  });

  it("never shows a remaining count, a low-stock warning or a meter", () => {
    const view = presentArtworkAvailability(artwork());
    expect(view).not.toHaveProperty("meter");
    expect(JSON.stringify(view)).not.toMatch(/\d+ of \d+|only a few|claimed|remain/i);
  });

  it("reports sold works as unavailable regardless of edition data", () => {
    expect(
      presentArtworkAvailability(
        artwork({
          saleState: "sold",
          eligibleForEditionAllocation: false,
          availability: { totalEditions: 0, state: "sold_out" },
        }),
      ),
    ).toEqual({
      status: { label: "Sold out", tone: "neutral", shape: "check" },
      headline: "This work is no longer available",
      detail: null,
      isEdition: false,
    });
  });

  it("describes an original without edition programme language", () => {
    expect(
      presentArtworkAvailability(
        artwork({
          eligibleForEditionAllocation: false,
          availability: { totalEditions: 0, state: "sold_out" },
        }),
      ),
    ).toEqual({
      status: { label: "Original", tone: "neutral" },
      headline: "Original work — one of one",
      detail: "A unique piece, not part of an edition series.",
      isEdition: false,
    });
  });

  it("does not call an editioned original one of one", () => {
    const view = presentArtworkAvailability(
      artwork({
        eligibleForEditionAllocation: false,
        rarity: "limited_edition",
        availability: { totalEditions: 0, state: "sold_out" },
      }),
    );
    expect(view.headline).toBe("Original work from a limited edition");
    expect(view.detail).not.toMatch(/unique/i);
  });
});
