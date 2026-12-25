import { describe, expect, it } from "vitest";
import { fittedSrc, thumbSrc } from "./fitted-src";

describe("fittedSrc", () => {
  it("resizes a picture wider than a full screen through the image route", () => {
    expect(fittedSrc("https://media.lax.bid/art.jpg", 6000)).toBe(
      "/_next/image?url=https%3A%2F%2Fmedia.lax.bid%2Fart.jpg&w=1920&q=75",
    );
    expect(fittedSrc("https://lax-media.lon1.cdn.digitaloceanspaces.com/a.jpg", 6000)).toContain(
      "/_next/image?url=",
    );
  });

  it("resizes a path on this site", () => {
    expect(fittedSrc("/uploads/art.jpg", 4000)).toBe(
      "/_next/image?url=%2Fuploads%2Fart.jpg&w=1920&q=75",
    );
  });

  it("keeps the original when it is no wider than the fitted copy", () => {
    expect(fittedSrc("https://media.lax.bid/art.jpg", 1920)).toBeNull();
    expect(fittedSrc("https://media.lax.bid/art.jpg", 800)).toBeNull();
  });

  it("keeps the original when its width is not known", () => {
    expect(fittedSrc("https://media.lax.bid/art.jpg", undefined)).toBeNull();
  });

  it("keeps a picture on a host the image route does not serve, so it is never refused", () => {
    expect(fittedSrc("https://cdn.example/art.jpg", 6000)).toBeNull();
    expect(fittedSrc("http://media.lax.bid/art.jpg", 6000)).toBeNull();
  });

  it.each(["data:image/png;base64,AAAA", "blob:https://x/1", "//cdn.example/a.jpg", "/logo.svg"])(
    "keeps %s as it is, since the image route cannot serve it",
    (src) => {
      expect(fittedSrc(src, 6000)).toBeNull();
    },
  );
});

describe("thumbSrc", () => {
  it("asks the image route for a 128px copy of a LAX picture or a path on this site", () => {
    expect(thumbSrc("https://media.lax.bid/art.jpg")).toBe(
      "/_next/image?url=https%3A%2F%2Fmedia.lax.bid%2Fart.jpg&w=128&q=75",
    );
    expect(thumbSrc("/uploads/art.jpg")).toBe("/_next/image?url=%2Fuploads%2Fart.jpg&w=128&q=75");
  });

  it.each(["https://cdn.example/art.jpg", "data:image/png;base64,AAAA", "/logo.svg"])(
    "has no copy for %s, which the image route does not serve",
    (src) => {
      expect(thumbSrc(src)).toBeNull();
    },
  );
});
