import type { AdminCatalogueCheckRun } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";
import { catalogueFigures, catalogueReasonLabel } from "./zoho-catalogue-check.vm";

const zero = { create: 0, update: 0, unchanged: 0, hold: 0, skipped: 0, stale: 0 };

describe("catalogue check view model", () => {
  it("adds both modules' outcomes and words every figure as what LAX would do", () => {
    const run = {
      readProducts: 4,
      readPrintProducts: 2,
      outcomes: {
        Products: { ...zero, create: 2, skipped: 1 },
        Print_Products: { ...zero, create: 1, update: 1, hold: 1 },
      },
    } as AdminCatalogueCheckRun;
    expect(catalogueFigures(run)).toEqual([
      { id: "originals", label: "Originals read", value: "4" },
      { id: "runs", label: "Print runs read", value: "2" },
      { id: "create", label: "Would be added", value: "3" },
      { id: "update", label: "Would be updated", value: "1" },
      { id: "hold", label: "Would be held", value: "1" },
      { id: "skipped", label: "Left out", value: "1" },
    ]);
  });

  it("words the conventions' reasons and falls back for one it does not know", () => {
    expect(catalogueReasonLabel("stock_code_typed")).toBe(
      "Stock code typed in Zoho (LAX issues it)",
    );
    expect(catalogueReasonLabel("collection_code_missing")).toBe(
      "No Collection_Code to issue the stock code",
    );
    expect(catalogueReasonLabel("something_new")).toBe("Another reason");
  });
});
