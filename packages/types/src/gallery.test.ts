import { describe, expect, it } from "vitest";
import { toGalleryImages } from "./gallery.js";

describe("toGalleryImages", () => {
  it("pairs each picture with its alt text and measured size", () => {
    const images = toGalleryImages(
      ["/a.jpg", "/b.jpg"],
      ["First", "Second"],
      [{ src: "/a.jpg", width: 800, height: 600, blurDataURL: "data:blur" }, { src: "/b.jpg" }],
    );
    expect(images).toEqual([
      { src: "/a.jpg", alt: "First", width: 800, height: 600, blurDataURL: "data:blur" },
      { src: "/b.jpg", alt: "Second" },
    ]);
  });

  it("refuses alt texts that do not line up with the pictures", () => {
    expect(() => toGalleryImages(["/a.jpg", "/b.jpg"], ["Only one"])).toThrow(/2 pictures/);
  });
});
