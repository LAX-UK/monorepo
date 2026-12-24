import { describe, expect, it } from "vitest";
import {
  type ArtworkCatalogueRow,
  toPublicArtworkDetail,
  toPublicArtworkSummary,
} from "./map-public-artwork.js";

const PREFIX = "data:image/jpeg;base64,";
const small = `${PREFIX}${"A".repeat(400)}`;
const large = `${PREFIX}${"A".repeat(3000)}`;

function row(overrides: Partial<ArtworkCatalogueRow> = {}): ArtworkCatalogueRow {
  return {
    slug: "work",
    title: "Work",
    description: null,
    primaryImageUrl: "https://cdn.test/primary.webp",
    images: [],
    artistName: "Artist",
    artistSlug: "artist",
    saleState: "for_sale",
    dimensions: null,
    heightCm: null,
    widthCm: null,
    depthCm: null,
    medium: null,
    yearCreated: null,
    objectType: null,
    rarity: null,
    hasCertificate: false,
    provenance: null,
    exhibitionHistory: null,
    seoTitle: null,
    seoDescription: null,
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    listedAt: new Date("2026-01-01T00:00:00Z"),
    salesChannel: "shop",
    eligibleForEditionAllocation: true,
    printPricePence: 12000,
    totalEditionCount: 10,
    availableEditionCount: 5,
    ...overrides,
  };
}

describe("toPublicArtworkSummary picture preview", () => {
  it("fills the preview and colour from the primary picture's asset row", () => {
    const summary = toPublicArtworkSummary(
      row({ primaryImageAsset: { blurDataUrl: small, dominantHex: "#aabbcc" } }),
    );
    expect(summary.imageBlurDataUrl).toBe(small);
    expect(summary.imagePlate).toBe("#aabbcc");
  });

  it("fills them from the cover for a work with no primary picture, as it does imageUrl", () => {
    const summary = toPublicArtworkSummary(
      row({
        primaryImageUrl: null,
        images: [
          {
            url: "https://cdn.test/cover.webp",
            alt: null,
            caption: null,
            blurDataUrl: small,
            dominantHex: "#112233",
          },
        ],
      }),
    );
    expect(summary.imageUrl).toBe("https://cdn.test/cover.webp");
    expect(summary.imageBlurDataUrl).toBe(small);
    expect(summary.imagePlate).toBe("#112233");
  });

  it("drops a preview of 1 KB or more and keeps the colour", () => {
    const summary = toPublicArtworkSummary(
      row({ primaryImageAsset: { blurDataUrl: large, dominantHex: "#aabbcc" } }),
    );
    expect(summary.imageBlurDataUrl).toBeNull();
    expect(summary.imagePlate).toBe("#aabbcc");
  });

  it("is null for both when the picture has no asset row", () => {
    const summary = toPublicArtworkSummary(row());
    expect(summary.imageBlurDataUrl).toBeNull();
    expect(summary.imagePlate).toBeNull();
  });
});

describe("toPublicArtworkDetail", () => {
  it("leaves the card's pair off when images carry each picture's own preview", () => {
    const detail = toPublicArtworkDetail(
      row({
        primaryImageAsset: { blurDataUrl: small, dominantHex: "#aabbcc" },
        images: [
          {
            url: "https://cdn.test/a.webp",
            alt: null,
            caption: null,
            blurDataUrl: small,
            dominantHex: "#112233",
          },
        ],
      }),
    );
    expect("imageBlurDataUrl" in detail).toBe(false);
    expect("imagePlate" in detail).toBe(false);
  });

  it("keeps the card's pair for an older work with no gallery rows", () => {
    const detail = toPublicArtworkDetail(
      row({ primaryImageAsset: { blurDataUrl: small, dominantHex: "#aabbcc" } }),
    );
    expect(detail.imageBlurDataUrl).toBe(small);
    expect(detail.imagePlate).toBe("#aabbcc");
  });
});
