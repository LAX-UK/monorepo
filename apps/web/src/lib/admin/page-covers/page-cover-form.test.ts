import type { AdminPageCover } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  PAGE_COVER_ERROR_TEXT,
  descriptionRequired,
  draftDiffers,
  draftFromSaved,
  draftWithPicture,
  draftWithoutPicture,
  emptyDraft,
  isLotId,
  lotIdFromEntry,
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
  alt: null,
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
      alt: "",
      removedText: null,
    });
  });
});

describe("draftWithoutPicture and draftWithPicture", () => {
  const size = { width: 1800, height: 900 };
  const other = "11111111-1111-4111-8111-111111111111";
  const withText = { ...draftFromSaved(saved), alt: "A bowl" };
  const removed = draftWithoutPicture(withText);

  it("empties the picture and framing on removal and remembers its text", () => {
    expect(removed).toMatchObject({
      imageKey: null,
      size: null,
      focal: { x: 0.5, y: 0.5 },
      alt: "A bowl",
      creditLotId: LOT,
      removedText: { alt: "A bowl", creditLotId: LOT },
    });
    expect(removed.phoneCrop).toBeUndefined();
  });

  it("keeps the first memory when removed again with no picture", () => {
    expect(draftWithoutPicture({ ...removed, alt: "typed" })).toEqual({ ...removed, alt: "typed" });
  });

  it("clears the removed picture's text when the next picture lands, and keeps the look", () => {
    const next = draftWithPicture({ ...removed, look: "object" }, "uploads/new.jpg", size);
    expect(next).toMatchObject({
      imageKey: "uploads/new.jpg",
      size,
      focal: { x: 0.5, y: 0.5 },
      look: "object",
      creditLotId: "",
      alt: "",
      removedText: null,
    });
    expect(next.phoneCrop).toBeUndefined();
  });

  it("keeps a description typed after the removal", () => {
    const typed = { ...removed, alt: "A blue bowl" };
    const next = draftWithPicture(typed, "k", size);
    expect(next.alt).toBe("A blue bowl");
    expect(next.creditLotId).toBe("");
  });

  it("treats the credit lot the same way", () => {
    expect(draftWithPicture({ ...removed, creditLotId: other }, "k", size)).toMatchObject({
      creditLotId: other,
      alt: "",
    });
  });

  it("keeps a description typed into an empty field after the removal", () => {
    const blank = draftWithoutPicture({ ...withText, alt: "" });
    expect(draftWithPicture({ ...blank, alt: "A blue bowl" }, "k", size).alt).toBe("A blue bowl");
  });

  it("keeps text typed before the first picture was chosen", () => {
    const first = { ...emptyDraft(), alt: "A blue bowl", creditLotId: LOT };
    expect(draftWithPicture(first, "k", size)).toMatchObject({
      alt: "A blue bowl",
      creditLotId: LOT,
    });
  });

  it("never clears when a picture lands over another, as with overlapping uploads", () => {
    const first = draftWithPicture({ ...removed, alt: "A blue bowl" }, "a", size);
    const second = draftWithPicture(first, "b", size);
    expect(second).toMatchObject({ imageKey: "b", alt: "A blue bowl", creditLotId: "" });
    const saved2 = draftFromSaved(saved);
    expect(draftWithPicture(saved2, "b", size)).toMatchObject({ alt: "", creditLotId: LOT });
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

describe("object cover description", () => {
  const object = { ...emptyDraft(), imageKey: "uploads/a.jpg", look: "object" as const };

  it("asks for one when no lot is credited", () => {
    expect(descriptionRequired(object)).toBe(true);
    expect(validateDraft(object)).toEqual({ alt: PAGE_COVER_ERROR_TEXT.alt });
    expect(validateDraft({ ...object, alt: "  " })).toEqual({ alt: PAGE_COVER_ERROR_TEXT.alt });
  });

  it("does not ask when the credit line names the lot, or for a photo cover", () => {
    expect(descriptionRequired({ ...object, creditLotId: LOT })).toBe(false);
    expect(validateDraft({ ...object, creditLotId: LOT })).toEqual({});
    expect(validateDraft({ ...object, look: "photo" })).toEqual({});
  });

  it("accepts a description", () => {
    expect(validateDraft({ ...object, alt: "A blue bowl" })).toEqual({});
  });
});

describe("lot id entry", () => {
  it("finds the id in a pasted admin address", () => {
    expect(lotIdFromEntry(`https://bid.example/admin/lots/${LOT.toUpperCase()}/edit`)).toBe(LOT);
    expect(lotIdFromEntry(` ${LOT} `)).toBe(LOT);
  });

  it("keeps text with no id in it, trimmed, so the form can name the problem", () => {
    expect(lotIdFromEntry("  lot 12 ")).toBe("lot 12");
  });

  it("knows a complete id", () => {
    expect(isLotId(` ${LOT} `)).toBe(true);
    expect(isLotId("6f1c1c34-6f1c")).toBe(false);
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
      alt: null,
    });
  });

  it("sends null for no phone crop and no credit lot", () => {
    expect(toRequestBody({ ...emptyDraft(), imageKey: "uploads/a.jpg" })).toMatchObject({
      phoneCrop: null,
      creditLotId: null,
      alt: null,
    });
  });

  it("sends a trimmed description", () => {
    expect(
      toRequestBody({ ...emptyDraft(), imageKey: "uploads/a.jpg", alt: " A bowl " }),
    ).toMatchObject({
      alt: "A bowl",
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
    expect(draftDiffers({ ...draft, alt: "A bowl" }, saved)).toBe(true);
    expect(draftDiffers({ ...draft, imageKey: "uploads/other.jpg" }, saved)).toBe(true);
  });

  it("is true for a picture chosen on a page that had none", () => {
    expect(draftDiffers({ ...emptyDraft(), imageKey: "uploads/a.jpg" }, null)).toBe(true);
  });
});
