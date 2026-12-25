import type { SaleDayMedia } from "@auction/types";
import { describe, expect, it } from "vitest";
import { toDayMediaSlides } from "./day-media-slides";

const fallback = (i: number) => `Evening Sale, auction day photo ${i + 1}`;

describe("toDayMediaSlides", () => {
  it("turns a clip into a video slide with its poster and caption", () => {
    const items: SaleDayMedia[] = [
      {
        mediaType: "video",
        src: "https://cdn.example/clip.mp4",
        posterSrc: "https://cdn.example/poster.jpg",
        caption: "The hammer falls",
      },
    ];
    expect(toDayMediaSlides(items, fallback)).toEqual([
      {
        kind: "video",
        src: "https://cdn.example/clip.mp4",
        poster: "https://cdn.example/poster.jpg",
        caption: "The hammer falls",
      },
    ]);
  });

  it("leaves out the poster and caption a clip does not have", () => {
    const [slide] = toDayMediaSlides(
      [{ mediaType: "video", src: "https://cdn.example/clip.mp4" }],
      fallback,
    );
    expect(slide).toEqual({ kind: "video", src: "https://cdn.example/clip.mp4" });
  });

  it("gives a photo its caption as the slide's own", () => {
    const [captioned, bare] = toDayMediaSlides(
      [
        { mediaType: "image", src: "https://cdn.example/a.jpg", caption: "Bidders" },
        { mediaType: "image", src: "https://cdn.example/b.jpg" },
      ],
      fallback,
    );
    expect(captioned).toMatchObject({ kind: "image", caption: "Bidders" });
    expect(bare).not.toHaveProperty("caption");
  });

  it("names a photo by its own alt text, then its caption, then the fallback", () => {
    const photo = (extra: object): SaleDayMedia => ({
      mediaType: "image",
      src: "https://cdn.example/p.jpg",
      ...extra,
    });
    const slides = toDayMediaSlides(
      [
        photo({ alt: "The saleroom", caption: "Ignored" }),
        photo({ caption: "Bidders" }),
        photo({}),
      ],
      fallback,
    );
    expect(slides.map((slide) => (slide.kind === "image" ? slide.alt : null))).toEqual([
      "The saleroom",
      "Bidders",
      "Evening Sale, auction day photo 3",
    ]);
  });

  it("carries a photo's size and blur preview", () => {
    const [slide] = toDayMediaSlides(
      [
        {
          mediaType: "image",
          src: "https://cdn.example/p.jpg",
          alt: "Room",
          width: 800,
          height: 600,
          blurDataURL: "data:image/jpeg;base64,AAAA",
        },
      ],
      fallback,
    );
    expect(slide).toMatchObject({ kind: "image", width: 800, height: 600 });
    expect(slide).toHaveProperty("blurDataURL", "data:image/jpeg;base64,AAAA");
  });
});
