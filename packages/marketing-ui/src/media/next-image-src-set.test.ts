import { describe, expect, it } from "vitest";
import { isOptimisable, nextImageSrcSet, nextImageUrl } from "./next-image-src-set.js";

const WIDTHS = [256, 384, 640, 828] as const;

describe("nextImageSrcSet", () => {
  it("names one resized file per width, smallest first", () => {
    const set = nextImageSrcSet("https://cdn.example/art.jpg", [828, 256, 384]);
    expect(set).toBe(
      [
        "/_next/image?url=https%3A%2F%2Fcdn.example%2Fart.jpg&w=256&q=75 256w",
        "/_next/image?url=https%3A%2F%2Fcdn.example%2Fart.jpg&w=384&q=75 384w",
        "/_next/image?url=https%3A%2F%2Fcdn.example%2Fart.jpg&w=828&q=75 828w",
      ].join(", "),
    );
  });

  it("stops at the first width that covers the original, which is never enlarged", () => {
    const set = nextImageSrcSet("https://cdn.example/art.jpg", WIDTHS, { maxWidth: 500 });
    expect(set).toContain("w=640");
    expect(set).not.toContain("w=828");
    expect(nextImageSrcSet("https://cdn.example/a.jpg", WIDTHS, { maxWidth: 100 })).toBe(
      "/_next/image?url=https%3A%2F%2Fcdn.example%2Fa.jpg&w=256&q=75 256w",
    );
  });

  it("keeps every width when the original is larger than all of them, or its size is unknown", () => {
    expect(nextImageSrcSet("https://cdn.example/a.jpg", WIDTHS, { maxWidth: 4000 })).toContain(
      "w=828",
    );
    expect(nextImageSrcSet("https://cdn.example/a.jpg", WIDTHS, { maxWidth: null })).toContain(
      "w=828",
    );
  });

  it("serves a path on this site, and takes a quality", () => {
    expect(nextImageSrcSet("/media/a.jpg", [256], { quality: 60 })).toBe(
      "/_next/image?url=%2Fmedia%2Fa.jpg&w=256&q=60 256w",
    );
  });

  it("is empty for a picture the route cannot resize", () => {
    for (const src of [
      null,
      undefined,
      "",
      "  ",
      "data:image/png;base64,AAAA",
      "blob:x",
      "//cdn/x.jpg",
      "/logo.svg",
    ]) {
      expect(nextImageSrcSet(src, WIDTHS)).toBe("");
    }
  });
});

describe("nextImageUrl", () => {
  it("names one resized file, at the default quality unless told otherwise", () => {
    expect(nextImageUrl("/uploads/a b.jpg", 1920)).toBe(
      "/_next/image?url=%2Fuploads%2Fa%20b.jpg&w=1920&q=75",
    );
    expect(nextImageUrl("https://cdn.example/a.jpg", 640, { quality: 60 })).toBe(
      "/_next/image?url=https%3A%2F%2Fcdn.example%2Fa.jpg&w=640&q=60",
    );
  });
});

describe("isOptimisable", () => {
  it("accepts http(s) addresses and site paths, and refuses the rest", () => {
    expect(isOptimisable("https://cdn.example/a.jpg")).toBe(true);
    expect(isOptimisable("/uploads/a.jpg")).toBe(true);
    expect(isOptimisable("//cdn.example/a.jpg")).toBe(false);
    expect(isOptimisable("/logo.svg")).toBe(false);
    expect(isOptimisable("data:image/png;base64,AAAA")).toBe(false);
  });
});
