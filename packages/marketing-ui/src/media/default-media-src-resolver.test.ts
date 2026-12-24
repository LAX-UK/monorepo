import { describe, expect, it } from "vitest";
import { defaultMediaSrcResolver } from "./default-media-src-resolver.js";

describe("defaultMediaSrcResolver", () => {
  it.each([
    ["https://cdn.test/a.jpg", "https://cdn.test/a.jpg"],
    ["http://cdn.test/a.jpg", "http://cdn.test/a.jpg"],
    ["/a.jpg", "/a.jpg"],
    ["//cdn.test/a.jpg", "//cdn.test/a.jpg"],
    ["data:image/png;base64,AAAA", "data:image/png;base64,AAAA"],
    ["blob:https://x.test/1", "blob:https://x.test/1"],
    ["  https://cdn.test/a.jpg  ", "https://cdn.test/a.jpg"],
  ])("passes %j", (input, expected) => {
    expect(defaultMediaSrcResolver(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "   ",
    "a.jpg",
    "ftp://cdn.test/a.jpg",
    "javascript:alert(1)",
    "HTTP://cdn.test/a.jpg",
    "http:cdn.test/a.jpg",
    "https://",
  ])("drops %j", (input) => {
    expect(defaultMediaSrcResolver(input)).toBeNull();
  });
});
