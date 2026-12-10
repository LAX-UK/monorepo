import type { AdminPageCover } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  PAGE_COVER_ERROR_TEXT,
  draftDiffers,
  draftFromSaved,
  draftWithPicture,
  emptyDraft,
  toRequestBody,
  validateDraft,
} from "./page-cover-form";

const LOT = "6f1c1c34-6f1c-4c34-8f1c-6f1c1c346f1c";

const saved: AdminPageCover = {
  pageKey: "sell",
  imageKey: "uploads/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.4, y: 0.6 },
  phoneCrop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
  look: "photo",
  creditLotId: LOT,
  updatedAt: "2026-12-11T10:00:00.000Z",
  updatedBy: "user-1",
};

describe("draftFromSaved", () => {
  it("starts empty, with the focal point in the middle, for a page with no picture", () => {
    expect(draftFromSaved(null)).toEqual(emptyDraft());
    expect(emptyDraft().focal).toEqual({ x: 0.5, y: 0.5 });
  });

  it("holds what is saved", () => {
    expect(draftFromSaved(saved)).toEqual({
      imageKey: "uploads/sell.jpg",
      size: { width: 3000, height: 1500 },
      focal: { x: 0.4, y: 0.6 },
      phoneCrop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
      look: "photo",
      creditLotId: LOT,
    });
  });
});

describe("draftWithPicture", () => {
  it("resets the framing, which belonged to the earlier picture, and keeps the look and credit", () => {
    const next = draftWithPicture(draftFromSaved(saved), "uploads/new.jpg", {
      width: 1800,
      height: 900,
    });
    expect(next).toMatchObject({
      imageKey: "uploads/new.jpg",
      size: { width: 1800, height: 900 },
      focal: { x: 0.5, y: 0.5 },
      look: "photo",
      creditLotId: LOT,
    });
    expect(next.phoneCrop).toBeUndefined();
  });
});

describe("validateDraft", () => {
  it("asks for a picture", () => {
    expect(validateDraft(emptyDraft())).toEqual({ picture: PAGE_COVER_ERROR_TEXT.picture });
  });

  it("accepts a picture with no credit lot", () => {
    expect(validateDraft({ ...emptyDraft(), imageKey: "uploads/a.jpg" })).toEqual({});
  });

  it("accepts a credit lot id, with stray spaces", () => {
    expect(
      validateDraft({ ...emptyDraft(), imageKey: "uploads/a.jpg", creditLotId: ` ${LOT} ` }),
    ).toEqual({});
  });

  it("refuses a credit lot that is not an id and reports every problem at once", () => {
    expect(validateDraft({ ...emptyDraft(), creditLotId: "lot 12" })).toEqual({
      picture: PAGE_COVER_ERROR_TEXT.picture,
      creditLot: PAGE_COVER_ERROR_TEXT.creditLot,
    });
  });
});

describe("toRequestBody", () => {
  it("sends the framing, the look and a trimmed credit lot", () => {
    expect(toRequestBody({ ...draftFromSaved(saved), creditLotId: ` ${LOT} ` })).toEqual({
      imageKey: "uploads/sell.jpg",
      focal: { x: 0.4, y: 0.6 },
      phoneCrop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
      look: "photo",
      creditLotId: LOT,
    });
  });

  it("sends null for no phone crop and no credit lot", () => {
    expect(toRequestBody({ ...emptyDraft(), imageKey: "uploads/a.jpg" })).toMatchObject({
      phoneCrop: null,
      creditLotId: null,
    });
  });
});

describe("draftDiffers", () => {
  it("is false for the saved picture untouched", () => {
    expect(draftDiffers(draftFromSaved(saved), saved)).toBe(false);
    expect(draftDiffers(emptyDraft(), null)).toBe(false);
  });

  it("is true when anything saved changes", () => {
    const draft = draftFromSaved(saved);
    expect(draftDiffers({ ...draft, look: "object" }, saved)).toBe(true);
    expect(draftDiffers({ ...draft, focal: { x: 0.5, y: 0.6 } }, saved)).toBe(true);
    expect(draftDiffers({ ...draft, phoneCrop: undefined }, saved)).toBe(true);
    expect(draftDiffers({ ...draft, creditLotId: "" }, saved)).toBe(true);
    expect(draftDiffers({ ...draft, imageKey: "uploads/other.jpg" }, saved)).toBe(true);
  });

  it("is true for a picture chosen on a page that had none", () => {
    expect(draftDiffers({ ...emptyDraft(), imageKey: "uploads/a.jpg" }, null)).toBe(true);
  });
});
