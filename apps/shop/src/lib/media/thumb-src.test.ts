import { describe, expect, it } from "vitest";
import { thumbSrc } from "./thumb-src";

describe("thumbSrc", () => {
  it("asks the image route for a 128px copy of a shop picture or a path on this site", () => {
    expect(thumbSrc("https://lax-media.lon1.cdn.digitaloceanspaces.com/art.jpg")).toBe(
      "/_next/image?url=https%3A%2F%2Flax-media.lon1.cdn.digitaloceanspaces.com%2Fart.jpg&w=128&q=75",
    );
    expect(thumbSrc("/uploads/art.jpg")).toBe("/_next/image?url=%2Fuploads%2Fart.jpg&w=128&q=75");
  });

  it.each([
    "https://cdn.example/art.jpg",
    "http://lax-media.lon1.cdn.digitaloceanspaces.com/art.jpg",
    "data:image/png;base64,AAAA",
    "/logo.svg",
  ])("has no copy for %s, which the image route does not serve", (src) => {
    expect(thumbSrc(src)).toBeNull();
  });
});
