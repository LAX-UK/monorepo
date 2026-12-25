import { describe, expect, it } from "vitest";
import { buildCatalogueArtistCards } from "./catalogue-artist-card.vm.js";
import { toCatalogueArtworkCardVm } from "./catalogue-artwork-card.vm.js";
import { buildCatalogueCategoryCards } from "./catalogue-category-card.vm.js";

describe("catalogue card view models", () => {
  it("maps artwork media and sold-out state for home and catalogue surfaces", () => {
    expect(
      toCatalogueArtworkCardVm({
        slug: "work",
        title: "Work",
        artistName: "Artist",
        artistSlug: "artist",
        imageUrl: "/work.webp",
        saleState: "for_sale",
        dimensions: "40 × 50 cm",
        yearCreated: 2026,
        medium: null,
        salesChannel: "shop",
        eligibleForEditionAllocation: true,
        printPricePence: null,
        availability: { totalEditions: 24, state: "sold_out" },
      }),
    ).toMatchObject({
      href: "/artworks/work",
      status: { label: "Sold out", tone: "neutral", shape: "check" },
      dimensions: "40 × 50 cm",
      metaLine: "Limited edition of 24 · Sold out",
      editionLine: "Limited edition of 24",
      priceLine: "Sold out",
      soldOut: true,
    });
  });

  it("hands the card the stored preview and colour, and nothing from an older shop-api", () => {
    const item = {
      slug: "work",
      title: "Work",
      artistName: "Artist",
      artistSlug: "artist",
      imageUrl: "/work.webp",
      saleState: "for_sale" as const,
      dimensions: null,
      yearCreated: null,
      medium: null,
      salesChannel: "shop" as const,
      eligibleForEditionAllocation: true,
      printPricePence: null,
      availability: { totalEditions: 24, state: "available" as const },
    };
    expect(
      toCatalogueArtworkCardVm({
        ...item,
        imageBlurDataUrl: "data:image/jpeg;base64,AA",
        imagePlate: "#112233",
      }),
    ).toMatchObject({ imageBlurDataUrl: "data:image/jpeg;base64,AA", imagePlate: "#112233" });
    expect("imageBlurDataUrl" in toCatalogueArtworkCardVm(item)).toBe(false);
  });

  it("shows listed price on cards when the work is for sale", () => {
    expect(
      toCatalogueArtworkCardVm({
        slug: "harbor-print",
        title: "Harbor Print",
        artistName: "Flora Powers",
        artistSlug: "flora-powers",
        imageUrl: null,
        saleState: "for_sale",
        dimensions: null,
        yearCreated: null,
        medium: null,
        salesChannel: "shop",
        eligibleForEditionAllocation: true,
        printPricePence: 85000,
        availability: { totalEditions: 12, state: "available" },
      }).metaLine,
    ).toMatch(/^£850/);
  });

  it("puts the price on its own line and leaves the edition size to the line above", () => {
    const card = toCatalogueArtworkCardVm({
      slug: "harbor-print",
      title: "Harbor Print",
      artistName: "Flora Powers",
      artistSlug: "flora-powers",
      imageUrl: null,
      saleState: "for_sale",
      dimensions: null,
      yearCreated: null,
      medium: null,
      salesChannel: "shop",
      eligibleForEditionAllocation: true,
      printPricePence: 85000,
      availability: { totalEditions: 12, state: "available" },
    });
    expect(card.editionLine).toBe("Limited edition of 12");
    expect(card.priceLine).toMatch(/^£850/);
    expect(card.soldOut).toBe(false);
  });

  it("maps artist and category media through shared catalogue view models", () => {
    expect(
      buildCatalogueArtistCards([
        {
          slug: "artist",
          name: "Juno Ray Frost",
          discipline: null,
          portraitUrl: null,
          artworkCount: 2,
        },
      ])[0],
    ).toMatchObject({
      href: "/artists/artist",
      discipline: null,
      initials: "JF",
      editionsLabel: "2 editions",
      imageAlt: "Portrait of Juno Ray Frost",
    });
    expect(
      buildCatalogueArtistCards([
        { slug: "one", name: "Mononym", discipline: "Painter", portraitUrl: null, artworkCount: 1 },
      ])[0],
    ).toMatchObject({ initials: "M", editionsLabel: "1 edition" });
    expect(
      buildCatalogueCategoryCards([
        {
          slug: "prints",
          label: "Prints",
          imageUrl: "/prints.webp",
          artworkCount: 3,
        },
      ])[0],
    ).toMatchObject({ href: "/categories/prints", image: "/prints.webp" });
  });
});
