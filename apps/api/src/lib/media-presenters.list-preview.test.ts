import type { GalleryImage, Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  presentLotsImages,
  presentSalesWithLotsImages,
  withListPreviews,
} from "./media-presenters.js";

const PREFIX = "data:image/jpeg;base64,";
const small = `${PREFIX}${"A".repeat(400)}`;
const large = `${PREFIX}${"A".repeat(3000)}`;

describe("withListPreviews", () => {
  it("keeps a small preview and the colour", () => {
    const assets: GalleryImage[] = [{ src: "a", blurDataURL: small, dominantHex: "#112233" }];
    expect(withListPreviews(assets)).toEqual(assets);
  });

  it("drops a preview of 1 KB or more but keeps the colour and the size", () => {
    const [out] = withListPreviews([
      { src: "a", width: 10, height: 20, blurDataURL: large, dominantHex: "#112233" },
    ]);
    expect(out).toEqual({ src: "a", width: 10, height: 20, dominantHex: "#112233" });
    expect(out && "blurDataURL" in out).toBe(false);
  });

  it("does not change its input", () => {
    const assets: GalleryImage[] = [{ src: "a", blurDataURL: large }];
    withListPreviews(assets);
    expect(assets[0]?.blurDataURL).toBe(large);
  });
});

function enricherReturning(assets: GalleryImage[]) {
  return {
    lookupByKeys: vi.fn(async () => new Map([["k1", {}]])),
    buildGalleryImagesWithLookup: vi.fn(() => assets),
    buildGalleryImages: vi.fn(async () => assets),
    buildCoverSlotAssets: vi.fn(async () => new Map()),
  };
}

describe("list presenters carry only small previews", () => {
  const assets: GalleryImage[] = [
    { src: "https://cdn.test/k1", blurDataURL: large, dominantHex: "#112233" },
    { src: "https://cdn.test/k2", blurDataURL: small },
  ];
  const resolver = {
    resolveManyUnique: vi.fn(async (keys: string[]) => new Map(keys.map((k) => [k, k]))),
  };

  it("presentLotsImages drops the large preview and keeps the small one", async () => {
    const [out] = await presentLotsImages(
      resolver as never,
      [{ id: "a", images: ["k1", "k2"] } as Lot],
      enricherReturning(assets) as never,
    );
    expect(out?.imageAssets?.[0]).toEqual({ src: "https://cdn.test/k1", dominantHex: "#112233" });
    expect(out?.imageAssets?.[1]?.blurDataURL).toBe(small);
  });

  it("presentSalesWithLotsImages does the same for preview lots", async () => {
    const [row] = await presentSalesWithLotsImages(
      resolver as never,
      [
        {
          sale: { id: "s", coverImages: [] } as unknown as Sale,
          lots: [{ id: "a", images: ["k1", "k2"] } as Lot],
        },
      ],
      enricherReturning(assets) as never,
    );
    expect(row?.lots[0]?.imageAssets?.[0]?.blurDataURL).toBeUndefined();
    expect(row?.lots[0]?.imageAssets?.[0]?.dominantHex).toBe("#112233");
    expect(row?.lots[0]?.imageAssets?.[1]?.blurDataURL).toBe(small);
  });
});
