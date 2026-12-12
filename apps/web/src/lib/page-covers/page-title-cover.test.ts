import type { ResolvedPageCover } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { PLAIN_COVER, toPageTitleCover } from "./page-title-cover";

const resolveSrc = (key: string) => `https://media.test/${key}`;

const photo: ResolvedPageCover = {
  look: "photo",
  image: { key: "covers/a.jpg", width: 3000, height: 2000 },
  focal: { x: 0.5, y: 0.5 },
  crop: null,
  credit: { text: "Lot 4 · Blue Study · Sold for £1,200", href: "/lot/blue-study/lot-4" },
  alt: null,
};

describe("toPageTitleCover", () => {
  it("is the plain title when the rule found no picture", () => {
    expect(toPageTitleCover({ look: "plain" }, resolveSrc)).toBe(PLAIN_COVER);
  });

  it("keeps the look, the address and the credit link of a picked cover", () => {
    expect(toPageTitleCover(photo, resolveSrc)).toEqual({
      look: "photo",
      src: "https://media.test/covers/a.jpg",
      alt: "Lot 4 · Blue Study · Sold for £1,200",
      credit: { text: "Lot 4 · Blue Study · Sold for £1,200", href: "/lot/blue-study/lot-4" },
    });
  });

  it("prefers the staff description over the credit line", () => {
    const cover = toPageTitleCover({ ...photo, alt: "A blue canvas" }, resolveSrc);
    expect(cover).toMatchObject({ alt: "A blue canvas" });
  });

  it("leaves a mood photo with no description and no credit empty", () => {
    const cover = toPageTitleCover({ ...photo, credit: null }, resolveSrc);
    expect(cover).toMatchObject({ alt: "", credit: null });
  });

  it("carries the object look through", () => {
    expect(toPageTitleCover({ ...photo, look: "object" }, resolveSrc)).toMatchObject({
      look: "object",
    });
  });

  it("is the plain title when the picture cannot be addressed", () => {
    expect(toPageTitleCover(photo, () => null)).toBe(PLAIN_COVER);
  });
});
