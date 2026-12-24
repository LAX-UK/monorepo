import type { AdminPageCover } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  PAGE_COVER_ERROR_TEXT,
  descriptionRequired,
  draftDiffers,
  draftFromSaved,
  draftWithPicture,
  emptyDraft,
  isLotId,
  lotIdFromEntry,
  pictureUploadStart,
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
    });
  });
});

describe("draftWithPicture", () => {
  const size = { width: 1800, height: 900 };
  const replacing = { ...draftFromSaved(saved), alt: "A bowl" };

  it("resets the framing, and the old picture's text left as it was, and keeps the look", () => {
    const next = draftWithPicture(
      replacing,
      "uploads/new.jpg",
      size,
      pictureUploadStart(replacing),
    );
    expect(next).toMatchObject({
      imageKey: "uploads/new.jpg",
      size,
      focal: { x: 0.5, y: 0.5 },
      look: "photo",
      creditLotId: "",
      alt: "",
    });
    expect(next.phoneCrop).toBeUndefined();
  });

  it("keeps a description typed while the picture uploaded", () => {
    const start = pictureUploadStart(replacing);
    const typed = { ...replacing, alt: "A blue bowl" };
    expect(draftWithPicture(typed, "uploads/new.jpg", size, start).alt).toBe("A blue bowl");
  });

  it("keeps a description typed into an empty field while the picture uploaded", () => {
    const before = { ...draftFromSaved(saved), alt: "" };
    const start = pictureUploadStart(before);
    const typed = { ...before, alt: "A blue bowl" };
    expect(draftWithPicture(typed, "uploads/new.jpg", size, start).alt).toBe("A blue bowl");
  });

  it("keeps text typed before the first picture was chosen", () => {
    const first = { ...emptyDraft(), alt: "A blue bowl", creditLotId: LOT };
    const next = draftWithPicture(first, "uploads/new.jpg", size, pictureUploadStart(first));
    expect(next).toMatchObject({ alt: "A blue bowl", creditLotId: LOT });
  });

  it("treats the credit lot like the description", () => {
    const other = "11111111-1111-4111-8111-111111111111";
    const start = pictureUploadStart(replacing);
    expect(draftWithPicture(replacing, "k", size, start).creditLotId).toBe("");
    expect(
      draftWithPicture({ ...replacing, creditLotId: other }, "k", size, start).creditLotId,
    ).toBe(other);
  });

  it("keeps the look chosen while the picture uploaded", () => {
    const start = pictureUploadStart(replacing);
    const next = draftWithPicture({ ...replacing, look: "object" }, "k", size, start);
    expect(next.look).toBe("object");
  });

  it("keeps text edited after a picture was removed and another is added", () => {
    const removed = { ...replacing, imageKey: null, size: null };
    const start = pictureUploadStart(removed);
    expect(start.hadPicture).toBe(false);
    expect(draftWithPicture(removed, "k", size, start).alt).toBe("A bowl");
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
