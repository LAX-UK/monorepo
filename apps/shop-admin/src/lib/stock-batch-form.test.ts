import { describe, expect, it } from "vitest";
import {
  addPrintsLabel,
  emptyStockBatchForm,
  stockBatchBody,
  stockBatchOutcome,
  validateStockBatchForm,
  withQuantity,
} from "./stock-batch-form";

const STANDARD = { buyer: 10, artist: 10, lax: 4 };
const MIGRATED = { buyer: 0, artist: 50, lax: 50 };

describe("add prints", () => {
  it("proposes the split from the run's ratio until staff change it", () => {
    const start = emptyStockBatchForm(STANDARD);
    expect(start).toMatchObject({
      quantityText: "10",
      buyerText: "4",
      artistText: "4",
      laxText: "2",
    });
    expect(withQuantity(start, "24", STANDARD)).toMatchObject({
      buyerText: "10",
      artistText: "10",
      laxText: "4",
    });
    const edited = { ...start, artistText: "10", laxText: "0", splitEdited: true };
    expect(withQuantity(edited, "10", STANDARD)).toMatchObject({ artistText: "10", laxText: "0" });
  });

  it("splits a run from before the collector share exactly as before", () => {
    expect(emptyStockBatchForm(MIGRATED)).toMatchObject({
      buyerText: "0",
      artistText: "5",
      laxText: "5",
    });
    expect(withQuantity(emptyStockBatchForm(MIGRATED), "7", MIGRATED)).toMatchObject({
      buyerText: "0",
      artistText: "4",
      laxText: "3",
    });
  });

  it("checks the count, that the split adds up, and where printed stock is kept", () => {
    expect(validateStockBatchForm({ ...emptyStockBatchForm(STANDARD), quantityText: "0" })).toEqual(
      { quantity: "Enter how many prints, 1 to 500" },
    );
    expect(
      validateStockBatchForm({
        ...emptyStockBatchForm(STANDARD),
        artistText: "6",
        splitEdited: true,
      }),
    ).toEqual({ split: "The buyer's, artist's and LAX's prints must add up to 10" });
    expect(validateStockBatchForm({ ...emptyStockBatchForm(STANDARD), buyerText: "x" }).split).toBe(
      "Enter whole numbers of prints, 0 or more",
    );
    expect(validateStockBatchForm({ ...emptyStockBatchForm(STANDARD), custody: "stored" })).toEqual(
      { storageLocation: "Say where the printed stock is stored" },
    );
  });

  it("says which stock references it creates, who gets the buyer's part, and sends the batch", () => {
    const values = {
      ...emptyStockBatchForm(STANDARD),
      custody: "stored" as const,
      storageLocation: " Plan chest C ",
    };
    expect(stockBatchOutcome(values, 41)).toBe(
      "Creates OE-0041 to OE-0050. LAX prints go on sale now; the artist's go on sale when they offer them. The original has not sold, so LAX holds the buyer's 4 prints and sells them with its own.",
    );
    expect(stockBatchOutcome(values, 41, true)).toBe(
      "Creates OE-0041 to OE-0050. LAX prints go on sale now; the artist's go on sale when they offer them. The buyer of the original offers theirs.",
    );
    expect(stockBatchOutcome(emptyStockBatchForm(MIGRATED), 1)).toBe(
      "Creates OE-0001 to OE-0010. LAX prints go on sale now; the artist's go on sale when they offer them.",
    );
    expect(addPrintsLabel(values)).toBe("Add 10 prints");
    expect(stockBatchBody(values)).toEqual({
      buyerCount: 4,
      artistCount: 4,
      laxCount: 2,
      custody: "stored",
      storageLocation: "Plan chest C",
    });
  });
});
