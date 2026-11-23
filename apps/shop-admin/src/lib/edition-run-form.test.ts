import { describe, expect, it } from "vitest";
import {
  allocationTotalText,
  allocationTotals,
  batchSummaryText,
  emptyRunForm,
  firstBatchInput,
  formNumberingText,
  openBuyerHint,
  openRatioTotalText,
  previewSpec,
  proofsKeptInput,
  proposedBatch,
  runFormValues,
  runSpecInput,
  validateRunForm,
  withTemplate,
} from "./edition-run-form";

const unlinked = { linkedToOriginal: false };

function custom(size: string, buyer: string, artist: string, lax: string) {
  return {
    ...withTemplate(emptyRunForm(), "custom_limited"),
    sizeText: size,
    allocation: { buyer, artist, lax },
  };
}

describe("run form", () => {
  it("starts as LAX standard with its numbering, and is valid as it is", () => {
    const values = emptyRunForm();
    expect(values.template).toBe("lax_standard");
    expect(validateRunForm(values, unlinked)).toEqual({});
    expect(formNumberingText(values)).toBe(
      "Prints 1–10 go to the buyer of the original, 11–20 to the artist and 21–24 to LAX.",
    );
    expect(runSpecInput(values)).toEqual({ type: "lax_standard" });
  });

  it("switching to custom starts from the standard split scaled to the size", () => {
    const values = withTemplate({ ...emptyRunForm(), sizeText: "40" }, "custom_limited");
    expect(values.allocation).toEqual({ buyer: "17", artist: "17", lax: "6" });
  });

  it("shows a live total that says what is left or over", () => {
    expect(allocationTotalText(allocationTotals(custom("24", "10", "10", "4")))).toEqual({
      text: "24 of 24 allocated",
      complete: true,
    });
    expect(allocationTotalText(allocationTotals(custom("24", "6", "12", "4")))).toEqual({
      text: "22 of 24 allocated: 2 left",
      complete: false,
    });
    expect(allocationTotalText(allocationTotals(custom("24", "6", "16", "4"))).text).toBe(
      "26 of 24 allocated: 2 too many",
    );
  });

  it("numbers buyers first, then the artist, then LAX, leaving out empty groups", () => {
    expect(formNumberingText(custom("40", "0", "30", "10"))).toBe(
      "Prints 1–30 go to the artist and 31–40 to LAX.",
    );
    expect(formNumberingText(custom("40", "0", "30", "9"))).toBeNull();
  });

  it.each([
    [custom("1", "0", "1", "0"), "size", "The size must be between 2 and 500"],
    [custom("501", "0", "501", "0"), "size", "The size must be between 2 and 500"],
    [custom("24", "6", "12", "4"), "allocation", "Allocate every print: 2 are not allocated"],
    [
      custom("4", "4", "0", "0"),
      "allocation",
      "At least one print must belong to the artist or LAX",
    ],
    [custom("24", "a", "20", "4"), "allocation", "Enter whole numbers of prints, 0 or more"],
  ] as const)("refuses %#: %s", (values, field, message) => {
    expect(validateRunForm(values, { linkedToOriginal: true })[field]).toBe(message);
  });

  it("asks for a linked original when there are buyer prints", () => {
    const values = custom("24", "6", "14", "4");
    expect(validateRunForm(values, unlinked).original).toBe(
      "Buyer prints need an original on lax.art. Link the original or set buyers to 0",
    );
    expect(validateRunForm(values, { linkedToOriginal: true })).toEqual({});
    expect(previewSpec(values, { linkedToOriginal: true })).toMatchObject({
      type: "custom_limited",
      size: 24,
      linkedToOriginal: true,
    });
    expect(previewSpec(values, unlinked)).toBeNull();
  });

  it("starts an open edition at 10 / 10 / 4 and sends it as a ratio", () => {
    const values = withTemplate(emptyRunForm(), "open");
    expect(values.openRatio).toEqual({ buyer: "10", artist: "10", lax: "4" });
    expect(validateRunForm(values, unlinked)).toEqual({});
    expect(runSpecInput(values)).toEqual({
      type: "open",
      ratio: { buyer: 10, artist: 10, lax: 4 },
    });
    expect(openRatioTotalText(values)).toEqual({ text: "Per 24 prints", total: 24 });
    expect(previewSpec(values, unlinked)).toEqual({
      type: "open",
      ratio: { buyer: 10, artist: 10, lax: 4 },
    });
  });

  it("sends an open edition's first batch as how many, shown apportioned by the ratio", () => {
    const values = { ...withTemplate(emptyRunForm(), "open"), firstBatchText: "20" };
    expect(firstBatchInput(values)).toEqual({ quantity: 20, custody: "unprinted" });
    // What the run step shows: the API apportions the same way.
    expect(proposedBatch(20, { buyer: 10, artist: 10, lax: 4 })).toEqual({
      buyer: 9,
      artist: 8,
      lax: 3,
    });
    expect(batchSummaryText({ quantity: 20, buyer: 9, artist: 8, lax: 3, firstStockRef: 1 })).toBe(
      "20 prints: 9 buyer of the original (held by LAX until the original sells), 8 artist, 3 LAX. Stock references OE-0001 to OE-0020.",
    );
    expect(
      batchSummaryText({
        quantity: 20,
        buyer: 9,
        artist: 8,
        lax: 3,
        firstStockRef: 1,
        collectorKnown: true,
      }),
    ).toBe(
      "20 prints: 9 buyer of the original, 8 artist, 3 LAX. Stock references OE-0001 to OE-0020.",
    );
    expect(batchSummaryText({ quantity: 20, artist: 10, lax: 10, firstStockRef: 1 })).toBe(
      "20 prints: 10 artist, 10 LAX. Stock references OE-0001 to OE-0020.",
    );
    expect(validateRunForm({ ...values, firstBatchCustody: "stored" }, unlinked)).toEqual({
      firstBatchLocation: "Say where the printed stock is stored",
    });
    expect(firstBatchInput({ ...values, firstBatchText: "" })).toBeNull();
  });

  it.each([
    [{ buyer: "10", artist: "x", lax: "4" }, "Enter whole numbers of prints, 0 or more"],
    [{ buyer: "-1", artist: "10", lax: "4" }, "Enter whole numbers of prints, 0 or more"],
    [{ buyer: "2.5", artist: "10", lax: "4" }, "Enter whole numbers of prints, 0 or more"],
    [{ buyer: "0", artist: "0", lax: "0" }, "The ratio needs at least 1 print in total"],
    [{ buyer: "", artist: "", lax: "" }, "The ratio needs at least 1 print in total"],
  ])("refuses the open ratio %j", (openRatio, message) => {
    const values = { ...withTemplate(emptyRunForm(), "open"), openRatio };
    expect(validateRunForm(values, unlinked)).toEqual({ openRatio: message });
    expect(previewSpec(values, unlinked)).toBeNull();
  });

  it("accepts any whole ratio with a total, and reads blanks as 0", () => {
    const values = {
      ...withTemplate(emptyRunForm(), "open"),
      openRatio: { buyer: "", artist: "1", lax: "1" },
    };
    expect(validateRunForm(values, unlinked)).toEqual({});
    expect(runSpecInput(values)).toEqual({ type: "open", ratio: { buyer: 0, artist: 1, lax: 1 } });
  });

  it("says what happens to the buyer's part of an open edition", () => {
    expect(openBuyerHint({ linkedToOriginal: false })).toBe(
      "No linked original: LAX holds these prints",
    );
    expect(openBuyerHint({ linkedToOriginal: true })).toBe("Held by LAX until the original sells");
    expect(openBuyerHint({ linkedToOriginal: true, collectorKnown: true })).toBeNull();
  });

  it("shows a run from before the collector share as its ratio, with collector 0", () => {
    const stored = runFormValues(
      { type: "open", ratio: { buyer: 0, artist: 50, lax: 50 } },
      { ap: 0, pp: 0, hc: 0, bat: 0 },
    );
    expect(stored).toMatchObject({
      template: "open",
      openRatio: { buyer: "0", artist: "50", lax: "50" },
    });
    expect(runSpecInput(stored)).toEqual({
      type: "open",
      ratio: { buyer: 0, artist: 50, lax: 50 },
    });
    expect(firstBatchInput({ ...stored, firstBatchText: "7" })).toMatchObject({ quantity: 7 });
    expect(proposedBatch(7, { buyer: 0, artist: 50, lax: 50 })).toEqual({
      buyer: 0,
      artist: 4,
      lax: 3,
    });
  });

  it("reads blank proofs kept as none, and a stored run back into the form", () => {
    expect(
      proofsKeptInput({ ...emptyRunForm(), proofsKept: { ap: "3", pp: "", hc: "", bat: "1" } }),
    ).toEqual({ ap: 3, pp: 0, hc: 0, bat: 1 });
    const stored = runFormValues(
      {
        type: "custom_limited",
        size: 40,
        allocation: { buyer: 0, artist: 30, lax: 10 },
        linkedToOriginal: false,
      },
      { ap: 3, pp: 0, hc: 0, bat: 0 },
    );
    expect(stored).toMatchObject({
      template: "custom_limited",
      sizeText: "40",
      allocation: { buyer: "0", artist: "30", lax: "10" },
      proofsKept: { ap: "3", pp: "" },
    });
  });
});
