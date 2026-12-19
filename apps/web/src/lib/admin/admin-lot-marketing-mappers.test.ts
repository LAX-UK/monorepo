import type { LotMarketingDetails } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  adminLotMarketingFormValuesSchema,
  formValuesToApiPatch,
  marketingDetailsToFormValues,
} from "./admin-lot-marketing-mappers";

describe("stored estimates", () => {
  const from = (low?: string, high?: string) =>
    marketingDetailsToFormValues({
      estimate: { low, high, currency: "GBP" },
    } as unknown as LotMarketingDetails).estimate;

  it("normalises old free-text estimates so the lot can still be saved", () => {
    expect(from(" £1,200 ", "1500")).toEqual({ low: "1200.00", high: "1500.00", currency: "GBP" });
    expect(from("1200.456", "800.5")).toEqual({ low: "1200.46", high: "800.50", currency: "GBP" });
  });

  it("returns unreadable stored values as empty, without throwing", () => {
    expect(from("5k", "about 2,000 or so")).toEqual({ low: "", high: "", currency: "GBP" });
    expect(from(undefined, "1e3")).toEqual({ low: "", high: "", currency: "GBP" });
  });
});

describe("admin lot marketing mappers", () => {
  it("maps marketingDetails to form defaults (artist FK is no longer in this form)", () => {
    const md: LotMarketingDetails = {
      conditionReport: { summary: "S", details: "D", downloadUrl: "https://x.com/r.pdf" },
      provenance: [{ period: "2010", note: "N" }],
      exhibitions: [{ year: "2011", venue: "V", note: "E" }],
      artistNote: "A",
    };
    const v = marketingDetailsToFormValues(md);
    expect(v.estimate).toEqual({ low: "", high: "", currency: "GBP" });
    expect(v.conditionReport).toEqual({
      summary: "S",
      details: "D",
      downloadUrl: "https://x.com/r.pdf",
    });
    expect(v.provenance).toEqual([{ period: "2010", note: "N" }]);
    expect(v.exhibitions).toEqual([{ year: "2011", venue: "V", note: "E" }]);
    expect(v.artistNote).toBe("A");
  });

  it("produces null sections when empty (clear on save)", () => {
    const patch = formValuesToApiPatch({
      estimate: { low: "", high: "", currency: "GBP" },
      conditionReport: { summary: "", details: "", downloadUrl: "" },
      provenance: [],
      exhibitions: [],
      artistNote: "",
    });
    expect(patch).toEqual({
      estimate: null,
      conditionReport: null,
      provenance: null,
      exhibitions: null,
      artistNote: null,
    });
  });

  it("maps list entries and drops empty provenance notes", () => {
    const patch = formValuesToApiPatch({
      estimate: { low: "", high: "", currency: "" },
      conditionReport: { summary: "x", details: "", downloadUrl: "" },
      provenance: [
        { period: "", note: "  " },
        { period: "p", note: " real " },
      ],
      exhibitions: [{ year: "", venue: "Museum", note: "" }],
      artistNote: "note",
    });
    expect(patch.conditionReport).toEqual({ summary: "x" });
    expect(patch.provenance).toEqual([{ period: "p", note: "real" }]);
    expect(patch.exhibitions).toEqual([{ venue: "Museum" }]);
    expect(patch.artistNote).toBe("note");
  });

  it("maps estimate when low, high, and currency are set", () => {
    const patch = formValuesToApiPatch({
      estimate: { low: "1000.00", high: "2000.00", currency: "GBP" },
      conditionReport: { summary: "", details: "", downloadUrl: "" },
      provenance: [],
      exhibitions: [],
      artistNote: "",
    });
    expect(patch.estimate).toEqual({ low: "1000.00", high: "2000.00", currency: "GBP" });
  });

  it("rejects an estimate that is not in the sale's currency", () => {
    const values = {
      estimate: { low: "45000", high: "65000", currency: "USD" },
      conditionReport: { summary: "", details: "", downloadUrl: "" },
      provenance: [],
      exhibitions: [],
      artistNote: "",
    };
    const bad = adminLotMarketingFormValuesSchema.safeParse(values);
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe(
      "The estimate must be in pounds sterling (GBP), the currency of the sale",
    );
    expect(
      adminLotMarketingFormValuesSchema.safeParse({
        ...values,
        estimate: { ...values.estimate, currency: "GBP" },
      }).success,
    ).toBe(true);
  });
});

describe("estimate amounts that are not amounts", () => {
  const base = marketingDetailsToFormValues({} as LotMarketingDetails);
  const issuesFor = (low: string, high: string) =>
    adminLotMarketingFormValuesSchema
      .safeParse({ ...base, estimate: { low, high, currency: "GBP" } })
      .error?.issues.map((i) => [i.path.join("."), i.message]) ?? [];

  it("refuses an unreadable end with the amount message and does not drop the estimate", () => {
    expect(issuesFor("?", "9000.00")).toEqual([["estimate.low", "Enter an amount in pounds"]]);
    expect(issuesFor("1000.00", "?")).toEqual([["estimate.high", "Enter an amount in pounds"]]);
  });

  it("keeps the messages for an empty end, and accepts none and a readable pair", () => {
    expect(issuesFor("", "9000.00")).toEqual([
      ["estimate.low", "Enter the low estimate in pounds"],
    ]);
    expect(
      adminLotMarketingFormValuesSchema.safeParse({
        ...base,
        estimate: { low: "", high: "", currency: "" },
      }).success,
    ).toBe(true);
    expect(issuesFor("1000.50", "9000.00")).toEqual([]);
  });
});
