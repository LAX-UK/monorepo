import { beforeEach, describe, expect, it } from "vitest";
import { lotSitemapImages, sitemapImageLoc } from "./sitemap-image";

const BASE = "https://bid.example.test";

describe("lotSitemapImages", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
  });

  it("returns only the main picture as an absolute URL", () => {
    expect(lotSitemapImages(["uploads/a.jpg", "uploads/b.jpg"], BASE)).toEqual([
      "https://media.example.test/uploads/a.jpg",
    ]);
  });

  it("makes root-relative pictures absolute against the site origin", () => {
    expect(lotSitemapImages(["/lots/a.jpg"], BASE)).toEqual([`${BASE}/lots/a.jpg`]);
  });

  it("skips blank entries and non-crawlable sources", () => {
    expect(lotSitemapImages(["", "  ", "uploads/a.jpg"], BASE)).toEqual([
      "https://media.example.test/uploads/a.jpg",
    ]);
    expect(lotSitemapImages(["data:image/png;base64,AAAA"], BASE)).toEqual([]);
    expect(lotSitemapImages(undefined, BASE)).toEqual([]);
    expect(lotSitemapImages([], BASE)).toEqual([]);
  });
});

describe("sitemapImageLoc", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
  });

  it("XML-escapes the URL", () => {
    expect(sitemapImageLoc("https://cdn.example.test/a.jpg?w=1&h=2", BASE)).toBe(
      "https://cdn.example.test/a.jpg?w=1&amp;h=2",
    );
  });

  it("makes a root-relative picture absolute and skips unusable ones", () => {
    expect(sitemapImageLoc("/images/x.jpg", BASE)).toBe(`${BASE}/images/x.jpg`);
    expect(sitemapImageLoc("data:image/png;base64,AAAA", BASE)).toBeNull();
    expect(sitemapImageLoc(undefined, BASE)).toBeNull();
  });
});
