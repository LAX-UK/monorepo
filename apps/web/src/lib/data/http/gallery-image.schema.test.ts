import { describe, expect, it } from "vitest";
import { parseGalleryImages } from "./gallery-image.schema";

describe("parseGalleryImages", () => {
  it("reads the preview and the main colour of each picture", () => {
    expect(
      parseGalleryImages([
        { src: "a.jpg", blurDataURL: "data:image/jpeg;base64,AA", dominantHex: "#A1B2C3" },
      ]),
    ).toEqual([{ src: "a.jpg", blurDataURL: "data:image/jpeg;base64,AA", dominantHex: "#a1b2c3" }]);
  });

  it("ignores a colour that is not #rrggbb", () => {
    expect(parseGalleryImages([{ src: "a.jpg", dominantHex: "red" }])).toEqual([{ src: "a.jpg" }]);
    expect(parseGalleryImages([{ src: "a.jpg", dominantHex: 12 }])).toEqual([{ src: "a.jpg" }]);
  });

  it("reads a payload from before the colour as it always did", () => {
    expect(parseGalleryImages([{ src: "a.jpg", width: 1, height: 2 }])).toEqual([
      { src: "a.jpg", width: 1, height: 2 },
    ]);
  });
});
