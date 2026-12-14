import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { presentLotsImages, presentSalesWithLotsImages } from "./media-presenters.js";

function lot(id: string, images: string[]): Lot {
  return {
    id,
    title: `Lot ${id}`,
    images,
  } as Lot;
}

describe("presentLotsImages batching", () => {
  it("resolves N lots with one lookup and one resolveMany call", async () => {
    const resolveManyUnique = vi.fn(async (keys: string[]) => {
      const map = new Map<string, string>();
      for (const key of keys) map.set(key, `https://cdn.test/${key}`);
      return map;
    });
    const lookupByKeys = vi.fn(async (keys: string[]) => {
      const map = new Map<string, { width: number; height: number; blurDataURL: string }>();
      for (const key of keys) map.set(key, { width: 1, height: 1, blurDataURL: "data:" });
      return map;
    });
    const buildGalleryImagesWithLookup = vi.fn(async () => []);

    const resolver = { resolveManyUnique };
    const enricher = { lookupByKeys, buildGalleryImagesWithLookup };

    await presentLotsImages(
      resolver as never,
      [lot("a", ["k1"]), lot("b", ["k2", "k1"]), lot("c", ["k3"])],
      enricher as never,
    );

    expect(resolveManyUnique).toHaveBeenCalledTimes(1);
    expect(resolveManyUnique.mock.calls[0]?.[0]?.sort()).toEqual(["k1", "k2", "k3"]);
    expect(lookupByKeys).toHaveBeenCalledTimes(1);
    expect(lookupByKeys.mock.calls[0]?.[0]?.sort()).toEqual(["k1", "k2", "k3"]);
  });

  it("looks assets up once even when the batch finds none", async () => {
    const resolveManyUnique = vi.fn(async (keys: string[]) => new Map(keys.map((k) => [k, k])));
    const lookupByKeys = vi.fn(async () => new Map());
    const buildGalleryImages = vi.fn(async () => undefined);
    const buildGalleryImagesWithLookup = vi.fn(() => undefined);
    const enricher = { lookupByKeys, buildGalleryImages, buildGalleryImagesWithLookup };

    const out = await presentLotsImages(
      { resolveManyUnique } as never,
      [lot("a", ["k1"]), lot("b", ["k2"]), lot("c", ["k3"])],
      enricher as never,
    );

    expect(out).toHaveLength(3);
    expect(lookupByKeys).toHaveBeenCalledTimes(1);
    expect(buildGalleryImages).not.toHaveBeenCalled();
  });

  it("looks sales, previews and extras up once when the batch finds no assets", async () => {
    const resolveManyUnique = vi.fn(async (keys: string[]) => new Map(keys.map((k) => [k, k])));
    const lookupByKeys = vi.fn(async () => new Map());
    const buildGalleryImages = vi.fn(async () => undefined);
    const enricher = {
      lookupByKeys,
      buildGalleryImages,
      buildGalleryImagesWithLookup: vi.fn(() => undefined),
      buildCoverSlotAssets: vi.fn(async () => new Map()),
    };
    const sales = ["s1", "s2"].map((id) => ({ id, coverImages: [`c-${id}`] }) as unknown as Sale);

    const out = await presentSalesWithLotsImages(
      { resolveManyUnique } as never,
      sales.map((sale) => ({
        sale,
        lots: [lot(`l-${sale.id}`, [`p-${sale.id}`])],
        extras: [{ images: [`t-${sale.id}`] }],
      })),
      enricher as never,
    );

    expect(out[1]?.extras).toEqual([{ images: ["t-s2"] }]);
    expect(lookupByKeys).toHaveBeenCalledTimes(1);
    expect(buildGalleryImages).not.toHaveBeenCalled();
  });
});
