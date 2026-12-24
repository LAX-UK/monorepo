import { describe, expect, it } from "vitest";
import { artworkCardPreview, artworkImagePreview } from "./artwork-card-preview.js";

describe("artworkCardPreview", () => {
  it("passes both through", () => {
    expect(
      artworkCardPreview({ imageBlurDataUrl: "data:image/jpeg;base64,AA", imagePlate: "#aabbcc" }),
    ).toEqual({ imageBlurDataUrl: "data:image/jpeg;base64,AA", imagePlate: "#aabbcc" });
  });

  it("keeps the colour alone when the preview was left off", () => {
    expect(artworkCardPreview({ imageBlurDataUrl: null, imagePlate: "#aabbcc" })).toEqual({
      imagePlate: "#aabbcc",
    });
  });

  it("is empty for a summary from an older shop-api", () => {
    expect(artworkCardPreview({})).toEqual({});
  });
});

describe("artworkImagePreview", () => {
  it("renames the stored fields for the stage", () => {
    expect(
      artworkImagePreview({ blurDataUrl: "data:image/jpeg;base64,AA", dominantHex: "#aabbcc" }),
    ).toEqual({ blurDataUrl: "data:image/jpeg;base64,AA", plate: "#aabbcc" });
  });

  it("leaves out what is null, undefined or empty", () => {
    expect(artworkImagePreview({ blurDataUrl: null, dominantHex: "#aabbcc" })).toEqual({
      plate: "#aabbcc",
    });
    expect(artworkImagePreview({ blurDataUrl: "", dominantHex: undefined })).toEqual({});
  });
});
