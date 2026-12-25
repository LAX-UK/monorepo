import { describe, expect, it, vi } from "vitest";
import { MediaAssetEnricher } from "./media-asset-enricher.js";

describe("MediaAssetEnricher", () => {
  it("normalizes storage keys from public URLs", async () => {
    const storage = {
      extractKey: (value: string) =>
        value.startsWith("https://cdn.example.com/")
          ? value.slice("https://cdn.example.com/".length)
          : null,
    };
    const enricher = new MediaAssetEnricher({ lookupByKeys: vi.fn() } as never, storage as never);
    const key = (enricher as unknown as { normalizeKey: (v: string) => string }).normalizeKey(
      "https://cdn.example.com/uploads/pending/lots/u/abc.jpg",
    );
    expect(key).toBe("uploads/pending/lots/u/abc.jpg");
  });

  it("degrades to no metadata when the media_asset table is missing (42P01)", async () => {
    const mediaAssetReader = {
      lookupByKeys: vi.fn().mockResolvedValue(new Map()),
    };
    const enricher = new MediaAssetEnricher(mediaAssetReader as never);

    await expect(enricher.lookupByKeys(["uploads/a.jpg"])).resolves.toEqual(new Map());
    await expect(
      enricher.buildGalleryImages(["uploads/a.jpg"], ["https://cdn/a.jpg"]),
    ).resolves.toBeUndefined();
  });

  it("rethrows non-schema database errors", async () => {
    const connectionError = Object.assign(new Error("connection refused"), { code: "08006" });
    const mediaAssetReader = {
      lookupByKeys: vi.fn().mockRejectedValue(connectionError),
    };
    const enricher = new MediaAssetEnricher(mediaAssetReader as never);

    await expect(enricher.lookupByKeys(["uploads/a.jpg"])).rejects.toThrow("connection refused");
  });

  it("carries each picture's main colour, and leaves out one that is not #rrggbb", async () => {
    const record = (dominantHex: string | null) => ({
      key: "k",
      width: 10,
      height: 20,
      blurDataURL: "data:image/jpeg;base64,AA",
      dominantHex,
    });
    const lookup = new Map([
      ["a", record("#A1B2C3")],
      ["b", record("not-a-colour")],
      ["c", record(null)],
    ]);
    const enricher = new MediaAssetEnricher({ lookupByKeys: vi.fn() } as never);

    const out = enricher.buildGalleryImagesWithLookup(
      ["a", "b", "c", "d"],
      ["u/a", "u/b", "u/c", "u/d"],
      lookup,
    );

    expect(out?.map((image) => image.dominantHex)).toEqual([
      "#a1b2c3",
      undefined,
      undefined,
      undefined,
    ]);
  });
});
