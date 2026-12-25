import type { NamedGalleryImage } from "@auction/types";
import { describe, expect, it } from "vitest";
import { toImageSlide, toImageSlides } from "./image-slides";

describe("toImageSlide", () => {
  it("carries the alt text, size, blur preview and main colour", () => {
    const image: NamedGalleryImage = {
      src: "https://cdn.example/a.jpg",
      alt: "Evening sky over the Thames",
      width: 1200,
      height: 900,
      blurDataURL: "data:image/jpeg;base64,AAAA",
      dominantHex: "#3a4b5c",
    };
    expect(toImageSlide(image)).toEqual({
      kind: "image",
      src: "https://cdn.example/a.jpg",
      alt: "Evening sky over the Thames",
      width: 1200,
      height: 900,
      blurDataURL: "data:image/jpeg;base64,AAAA",
      plate: "#3a4b5c",
    });
  });

  it("shows a resized copy of a large picture and keeps the original for zoom", () => {
    const slide = toImageSlide({ src: "https://media.lax.bid/big.jpg", alt: "Big", width: 6000 });
    expect(slide.src).toBe("/_next/image?url=https%3A%2F%2Fmedia.lax.bid%2Fbig.jpg&w=1920&q=75");
    expect(slide.zoomSrc).toBe("https://media.lax.bid/big.jpg");
  });

  it("shows the original, with no separate zoom file, when the picture's width is not known", () => {
    const slide = toImageSlide({ src: "https://cdn.example/a.jpg", alt: "A" });
    expect(slide.src).toBe("https://cdn.example/a.jpg");
    expect("zoomSrc" in slide).toBe(false);
    expect("blurDataURL" in slide).toBe(false);
    expect("plate" in slide).toBe(false);
  });

  it("gives the strip a small copy of every LAX picture, even when its width is not known", () => {
    const sized = toImageSlide({ src: "https://media.lax.bid/big.jpg", alt: "Big", width: 6000 });
    expect(sized.thumbSrc).toBe(
      "/_next/image?url=https%3A%2F%2Fmedia.lax.bid%2Fbig.jpg&w=128&q=75",
    );
    const unsized = toImageSlide({ src: "https://media.lax.bid/a.jpg", alt: "A" });
    expect(unsized.src).toBe("https://media.lax.bid/a.jpg");
    expect(unsized.thumbSrc).toBe(
      "/_next/image?url=https%3A%2F%2Fmedia.lax.bid%2Fa.jpg&w=128&q=75",
    );
  });

  it("maps every picture in order", () => {
    const slides = toImageSlides([
      { src: "https://cdn.example/1.jpg", alt: "One" },
      { src: "https://cdn.example/2.jpg", alt: "Two" },
    ]);
    expect(slides.map((slide) => slide.alt)).toEqual(["One", "Two"]);
  });
});
