import { describe, expect, it } from "vitest";
import { toViewerCaption, toViewerSlides } from "./artwork-viewer-slides";

describe("toViewerSlides", () => {
  it("keeps the page's order and carries the stored preview and plate", () => {
    const slides = toViewerSlides([
      {
        url: "/front.webp",
        alt: "Front",
        blurDataUrl: "data:image/webp;base64,AAA",
        plate: "#aabbcc",
      },
      { url: "/detail.webp", alt: "Detail" },
    ]);
    expect(slides).toEqual([
      {
        kind: "image",
        src: "/front.webp",
        alt: "Front",
        blurDataURL: "data:image/webp;base64,AAA",
        plate: "#aabbcc",
      },
      { kind: "image", src: "/detail.webp", alt: "Detail" },
    ]);
  });
});

describe("toViewerCaption", () => {
  it("leaves out what the work does not have", () => {
    expect(toViewerCaption({ title: "Warm Basket" })).toEqual({ title: "Warm Basket" });
    expect(
      toViewerCaption({
        title: "Warm Basket",
        artist: "Emmett King",
        year: 2021,
        material: "Giclée print on cotton rag",
        size: "60 × 45 cm",
      }),
    ).toEqual({
      title: "Warm Basket",
      artist: "Emmett King",
      year: "2021",
      medium: "Giclée print on cotton rag",
      size: "60 × 45 cm",
    });
  });
});
