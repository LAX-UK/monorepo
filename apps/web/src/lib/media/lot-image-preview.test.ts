import { describe, expect, it } from "vitest";
import { lotImagePreview } from "./lot-image-preview";

describe("lotImagePreview", () => {
  it("reads the preview and colour of the first picture", () => {
    expect(
      lotImagePreview({
        imageAssets: [
          { src: "a.jpg", blurDataURL: "data:image/jpeg;base64,AA", dominantHex: "#112233" },
          { src: "b.jpg", blurDataURL: "data:image/jpeg;base64,BB" },
        ],
      }),
    ).toEqual({ imageBlurDataURL: "data:image/jpeg;base64,AA", imagePlate: "#112233" });
  });

  it("keeps the colour when the list left the preview off", () => {
    expect(lotImagePreview({ imageAssets: [{ src: "a.jpg", dominantHex: "#112233" }] })).toEqual({
      imagePlate: "#112233",
    });
  });

  it("is empty for a lot with no enriched pictures", () => {
    expect(lotImagePreview({})).toEqual({});
    expect(lotImagePreview({ imageAssets: [] })).toEqual({});
    expect(lotImagePreview({ imageAssets: [{ src: "a.jpg" }] })).toEqual({});
  });
});
