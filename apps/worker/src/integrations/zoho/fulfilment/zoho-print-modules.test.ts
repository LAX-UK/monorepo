import { describe, expect, it, vi } from "vitest";
import { CrmZohoPrintModules, ledgerQuery, printProductQuery } from "./zoho-print-modules.js";

const gateway = (rows: Record<string, unknown>[][] = [[], []]) => {
  const queryCoql = vi.fn();
  for (const page of rows) queryCoql.mockResolvedValueOnce({ rows: page, moreRecords: false });
  const upsert = vi.fn().mockResolvedValue({ status: "success", recordId: "rec-1" });
  return { queryCoql, upsert, modules: new CrmZohoPrintModules({ queryCoql, upsert }) };
};

describe("CrmZohoPrintModules", () => {
  it("looks the group up by its group id and its ledger by the mirror key", async () => {
    const g = gateway();
    await g.modules.readGroup("LAX-PRT-MP-GAC-26-0037");
    expect(g.queryCoql.mock.calls[0]?.[0]).toBe(printProductQuery("LAX-PRT-MP-GAC-26-0037"));
    expect(g.queryCoql.mock.calls[1]?.[0]).toBe(ledgerQuery("group:LAX-PRT-MP-GAC-26-0037"));
    expect(printProductQuery("a'b")).toContain("a\\'b");
  });

  it("reads what Zoho holds, whether a lookup arrives as an object or an id", async () => {
    const g = gateway([
      [
        {
          id: "pp-1",
          Print_Group_ID: "C",
          Total_Edition_Quantity: 24,
          Collector_Allocation: "10",
          Edition_Type: "Numbered",
          Linked_Original_Artwork: { id: "zp-orig", name: "x" },
        },
      ],
      [{ id: "led-1", LAX_Mirror_Key: "group:C", Linked_Print_Product_Group: "pp-1" }],
    ]);
    const state = await g.modules.readGroup("C");
    expect(state.printProduct).toEqual({
      id: "pp-1",
      fields: {
        Print_Group_ID: "C",
        Total_Edition_Quantity: 24,
        Collector_Allocation: 10,
        Edition_Type: "Numbered",
        Linked_Original_Artwork: "zp-orig",
      },
    });
    expect(state.ledger?.fields.Linked_Print_Product_Group).toBe("pp-1");
  });

  it("upserts on the group id and the mirror key, with lookups and without empty fields", async () => {
    const g = gateway();
    await g.modules.upsertPrintProduct({
      Print_Group_ID: "C",
      Total_Edition_Quantity: 24,
      Collector_Allocation: 10,
      Artist_Allocation: 10,
      LAX_Allocation: 4,
      Edition_Type: null,
      Linked_Original_Artwork: "zp-orig",
    });
    await g.modules.upsertLedger({
      LAX_Mirror_Key: "group:C",
      Linked_Print_Product_Group: "pp-1",
      Total_Edition: 24,
    });
    expect(g.upsert.mock.calls[0]?.[0]).toMatchObject({
      module: "Print_Products",
      duplicateCheckFields: ["Print_Group_ID"],
      fields: { Linked_Original_Artwork: { id: "zp-orig" } },
    });
    expect(g.upsert.mock.calls[0]?.[0].fields).not.toHaveProperty("Edition_Type");
    expect(g.upsert.mock.calls[1]?.[0]).toMatchObject({
      module: "Edition_Ledgers",
      duplicateCheckFields: ["LAX_Mirror_Key"],
      fields: { Linked_Print_Product_Group: { id: "pp-1" } },
    });
  });

  it("reads the collector share's fields only once they exist in Zoho", async () => {
    expect(printProductQuery("C")).not.toContain("Open_Ratio_Collector");
    expect(ledgerQuery("group:C")).not.toContain("Held_For_Collector");
    expect(printProductQuery("C", { collectorShare: true })).toContain(
      "Open_Ratio_Collector, Open_Ratio_Artist, Open_Ratio_LAX",
    );
    expect(ledgerQuery("group:C", { collectorShare: true })).toContain("Held_For_Collector");
    const queryCoql = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          { id: "pp-1", Open_Ratio_Collector: "10", Open_Ratio_Artist: 10, Open_Ratio_LAX: 4 },
        ],
        moreRecords: false,
      })
      .mockResolvedValueOnce({ rows: [{ id: "l-1", Held_For_Collector: 3 }], moreRecords: false });
    const upsert = vi.fn().mockResolvedValue({ status: "success", recordId: "rec-1" });
    const modules = new CrmZohoPrintModules({ queryCoql, upsert }, { collectorShare: true });
    const state = await modules.readGroup("C");
    expect(state.printProduct?.fields).toEqual({
      Open_Ratio_Collector: 10,
      Open_Ratio_Artist: 10,
      Open_Ratio_LAX: 4,
    });
    expect(state.ledger?.fields).toEqual({ Held_For_Collector: 3 });
    expect(queryCoql.mock.calls[0]?.[0]).toContain("Open_Ratio_LAX");
  });

  it("leaves an open group's *_Allocation fields out of the write instead of blanking them", async () => {
    const g = gateway();
    await g.modules.upsertPrintProduct({
      Print_Group_ID: "C",
      Total_Edition_Quantity: 30,
      Collector_Allocation: null,
      Artist_Allocation: null,
      LAX_Allocation: null,
      Open_Ratio_Collector: 10,
      Open_Ratio_Artist: 10,
      Open_Ratio_LAX: 4,
      Edition_Type: "Open",
      Linked_Original_Artwork: null,
    });
    await g.modules.upsertLedger({
      LAX_Mirror_Key: "group:C",
      Linked_Print_Product_Group: "pp-1",
      Total_Edition: 30,
      Held_For_Collector: 0,
    });
    const product = g.upsert.mock.calls[0]?.[0].fields;
    expect(product).toMatchObject({ Open_Ratio_Collector: 10, Open_Ratio_LAX: 4 });
    for (const field of ["Collector_Allocation", "Artist_Allocation", "LAX_Allocation"]) {
      expect(product).not.toHaveProperty(field);
    }
    // 0 is a value, so it is written: the ledger shows nothing held once the original sold.
    expect(g.upsert.mock.calls[1]?.[0].fields).toMatchObject({ Held_For_Collector: 0 });
  });

  it("fails without a retry when Zoho refuses the data, and retries anything else", async () => {
    const g = gateway();
    g.upsert.mockResolvedValueOnce({ status: "error", code: "INVALID_DATA", recordId: "" });
    g.upsert.mockResolvedValueOnce({ status: "error", code: "INTERNAL_ERROR", recordId: "" });
    const fields = { LAX_Mirror_Key: "k", Linked_Print_Product_Group: "p", Total_Edition: 1 };
    await expect(g.modules.upsertLedger(fields)).rejects.toMatchObject({ retryable: false });
    await expect(g.modules.upsertLedger(fields)).rejects.toMatchObject({ retryable: true });
  });
});
