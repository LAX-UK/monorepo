import { describe, expect, it } from "vitest";
import { pageCoverParamsSchema, setPageCoverBodySchema } from "./page-cover.js";

const valid = {
  imageKey: "pages/sell.jpg",
  focal: { x: 0.4, y: 0.5 },
  look: "photo",
};

describe("setPageCoverBodySchema", () => {
  it("accepts a picture with a focal point and fills the optional fields with null", () => {
    expect(setPageCoverBodySchema.parse(valid)).toEqual({
      ...valid,
      phoneCrop: null,
      creditLotId: null,
    });
  });

  it("accepts a phone crop inside the picture and a credit lot", () => {
    const body = {
      ...valid,
      phoneCrop: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 },
      creditLotId: "6f1c1c34-6f1c-4c34-8f1c-6f1c1c346f1c",
    };
    expect(setPageCoverBodySchema.parse(body)).toEqual(body);
  });

  it("refuses a web address as the picture", () => {
    expect(
      setPageCoverBodySchema.safeParse({ ...valid, imageKey: "https://example.com/a.jpg" }).success,
    ).toBe(false);
  });

  it("refuses a focal point outside the picture", () => {
    expect(setPageCoverBodySchema.safeParse({ ...valid, focal: { x: 1.2, y: 0.5 } }).success).toBe(
      false,
    );
  });

  it("refuses a phone crop that runs past the edge", () => {
    const phoneCrop = { x: 0.6, y: 0, width: 0.6, height: 0.5 };
    expect(setPageCoverBodySchema.safeParse({ ...valid, phoneCrop }).success).toBe(false);
  });

  it("refuses a look that does not exist", () => {
    expect(setPageCoverBodySchema.safeParse({ ...valid, look: "plain" }).success).toBe(false);
  });

  it("refuses a credit lot that is not an id", () => {
    expect(setPageCoverBodySchema.safeParse({ ...valid, creditLotId: "lot 4" }).success).toBe(
      false,
    );
  });
});

describe("pageCoverParamsSchema", () => {
  it("accepts the three pages and nothing else", () => {
    for (const page of ["sell", "about", "private_sales"]) {
      expect(pageCoverParamsSchema.safeParse({ page }).success).toBe(true);
    }
    expect(pageCoverParamsSchema.safeParse({ page: "contact" }).success).toBe(false);
  });
});
