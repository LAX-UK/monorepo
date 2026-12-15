import { describe, expect, it } from "vitest";
import {
  defaultMediaSrcResolver,
  isRewrittenMediaSrc,
  mediaSrcResolverFrom,
} from "../media/default-media-src-resolver.js";
import { isRewrittenTitleSrc, titleSrcFrom } from "./title-picture-src.js";

const SAMPLES = [
  "",
  "  ",
  "/a.jpg",
  " /a.jpg ",
  "https://x.test/a.jpg",
  "http://x.test/a.jpg",
  "data:image/png;base64,AA",
  "blob:abc",
  "ftp://x.test/a.jpg",
  "relative/a.jpg",
  "//x.test/a.jpg",
];
const RULES = [
  (s: string | null | undefined) => s ?? null,
  () => null,
  () => "https://o.test/z.png",
];

describe("title picture address rules", () => {
  it("match the media image's for every sample and host rule", () => {
    for (const rule of RULES) {
      for (const s of SAMPLES) {
        expect(titleSrcFrom(rule)(s)).toBe(mediaSrcResolverFrom(rule)(s));
        const a = titleSrcFrom(rule)(s);
        expect(isRewrittenTitleSrc(s, a)).toBe(isRewrittenMediaSrc(s, a));
      }
    }
    expect(defaultMediaSrcResolver("/a.jpg")).toBe(titleSrcFrom((s) => s ?? null)("/a.jpg"));
  });
});
