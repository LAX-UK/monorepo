import { describe, expect, it } from "vitest";
import { fittedSrc } from "./fitted-src";

describe("fittedSrc", () => {
  it("resizes a picture wider than a full screen through the image route", () => {
    expect(fittedSrc("https://cdn.example/art.jpg", 6000)).toBe(
      "/_next/image?url=https%3A%2F%2Fcdn.example%2Fart.jpg&w=1920&q=75",
    );
  });

  it("resizes a path on this site", () => {
    expect(fittedSrc("/uploads/art.jpg", 4000)).toBe(
      "/_next/image?url=%2Fuploads%2Fart.jpg&w=1920&q=75",
    );
  });

  it("keeps the original when it is no wider than the fitted copy", () => {
    expect(fittedSrc("https://cdn.example/art.jpg", 1920)).toBeNull();
    expect(fittedSrc("https://cdn.example/art.jpg", 800)).toBeNull();
  });

  it("keeps the original when its width is not known", () => {
    expect(fittedSrc("https://cdn.example/art.jpg", undefined)).toBeNull();
  });

  it.each(["data:image/png;base64,AAAA", "blob:https://x/1", "//cdn.example/a.jpg", "/logo.svg"])(
    "keeps %s as it is, since the image route cannot serve it",
    (src) => {
      expect(fittedSrc(src, 6000)).toBeNull();
    },
  );
});
