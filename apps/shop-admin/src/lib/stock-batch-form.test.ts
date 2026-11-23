import { describe, expect, it } from "vitest";
import {
  addPrintsLabel,
  emptyStockBatchForm,
  stockBatchBody,
  stockBatchBuyerPart,
  stockBatchOutcome,
  stockBatchSplitText,
  validateStockBatchForm,
} from "./stock-batch-form";

const STANDARD = { buyer: 10, artist: 10, lax: 4 };
const MIGRATED = { buyer: 0, artist: 50, lax: 50 };
const NONE = { buyer: 0, artist: 0, lax: 0 };

const context = (over: Partial<Parameters<typeof stockBatchSplitText>[1]> = {}) => ({
  ratio: STANDARD,
  periodTotals: NONE,
  nextStockRef: 1,
  collectorKnown: false,
  ...over,
});

describe("add prints", () => {
  it("asks only how many: 10 to start with", () => {
    expect(emptyStockBatchForm()).toEqual({
      quantityText: "10",
      custody: "unprinted",
      storageLocation: "",
    });
  });

  it("shows who the prints go to, apportioned with the prints already given", () => {
    const values = emptyStockBatchForm();
    expect(stockBatchSplitText(values, context({ nextStockRef: 41 }))).toBe(
      "10 prints: 4 buyer of the original (held by LAX until the original sells), 4 artist, 2 LAX. Stock references OE-0041 to OE-0050.",
    );
    // After 9 / 8 / 3 in this period, the next 10 make the running totals 13 / 12 / 5.
    expect(
      stockBatchSplitText(
        values,
        context({ periodTotals: { buyer: 9, artist: 8, lax: 3 }, collectorKnown: true }),
      ),
    ).toBe(
      "10 prints: 4 buyer of the original, 4 artist, 2 LAX. Stock references OE-0001 to OE-0010.",
    );
  });

  it("keeps small batches on the ratio: one print at a time goes to whoever is behind", () => {
    const one = { ...emptyStockBatchForm(), quantityText: "1" };
    expect(stockBatchSplitText(one, context())).toMatch(/^1 print: 1 buyer of the original/);
    expect(
      stockBatchSplitText(one, context({ periodTotals: { buyer: 1, artist: 0, lax: 0 } })),
    ).toMatch(/^1 print: 1 artist, 0 LAX\./);
    expect(
      stockBatchSplitText(one, context({ periodTotals: { buyer: 1, artist: 1, lax: 0 } })),
    ).toMatch(/^1 print: 0 artist, 1 LAX\./);
  });

  it("splits a run from before the collector share with nothing for the collector", () => {
    const seven = { ...emptyStockBatchForm(), quantityText: "7" };
    expect(stockBatchSplitText(seven, context({ ratio: MIGRATED }))).toBe(
      "7 prints: 4 artist, 3 LAX. Stock references OE-0001 to OE-0007.",
    );
  });

  it("checks the count and where printed stock is kept", () => {
    expect(validateStockBatchForm({ ...emptyStockBatchForm(), quantityText: "0" })).toEqual({
      quantity: "Enter how many prints, 1 to 500",
    });
    expect(validateStockBatchForm({ ...emptyStockBatchForm(), quantityText: "501" })).toEqual({
      quantity: "Enter how many prints, 1 to 500",
    });
    expect(validateStockBatchForm({ ...emptyStockBatchForm(), custody: "stored" })).toEqual({
      storageLocation: "Say where the printed stock is stored",
    });
    expect(
      stockBatchSplitText({ ...emptyStockBatchForm(), quantityText: "x" }, context()),
    ).toBeNull();
  });

  it("says who gets the buyer's part, and sends only how many", () => {
    const values = {
      ...emptyStockBatchForm(),
      custody: "stored" as const,
      storageLocation: " Plan chest C ",
    };
    expect(stockBatchOutcome(values, context())).toBe(
      "LAX prints go on sale now, those held for the buyer of the original included; the artist's go on sale when they offer them.",
    );
    expect(stockBatchOutcome(values, context({ collectorKnown: true }))).toBe(
      "LAX prints go on sale now; the artist and the buyer of the original offer theirs.",
    );
    expect(stockBatchOutcome(emptyStockBatchForm(), context({ ratio: MIGRATED }))).toBe(
      "LAX prints go on sale now; the artist's go on sale when they offer them.",
    );
    expect(stockBatchBuyerPart(values, context())).toBe(4);
    expect(stockBatchBuyerPart(values, context({ ratio: MIGRATED }))).toBe(0);
    expect(stockBatchBuyerPart({ ...values, quantityText: "" }, context())).toBe(0);
    expect(addPrintsLabel(values)).toBe("Add 10 prints");
    expect(stockBatchBody(values)).toEqual({
      quantity: 10,
      custody: "stored",
      storageLocation: "Plan chest C",
    });
  });
});
