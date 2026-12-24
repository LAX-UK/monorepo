import { describe, expect, it } from "vitest";
import { artworkCardPreview } from "./artwork-card-preview.js";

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
