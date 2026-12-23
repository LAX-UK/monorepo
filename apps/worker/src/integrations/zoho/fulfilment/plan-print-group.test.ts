import { describe, expect, it } from "vitest";
import { differingFields, planLedger, planPrintProduct } from "./plan-print-group.js";
import type { PrintGroupFacts } from "./print-group-facts.js";

const CODE = "LAX-PRT-MP-GAC-26-0037";
const facts: PrintGroupFacts = {
  printsArtworkId: "p1",
  title: "t",
  medium: null,
  dimensions: null,
  year: null,
  isMainRun: true,
  otherMainRunsOnOriginal: 0,
  original: { artworkId: "o1", zohoProductId: "zp-orig" },
  editionType: "Numbered",
  total: 24,
  collector: 10,
  artist: 10,
  lax: 4,
  openRatio: null,
  heldForCollector: 0,
};
const agreeing = {
  Print_Group_ID: CODE,
  Total_Edition_Quantity: 24,
  Collector_Allocation: 10,
  Artist_Allocation: 10,
  LAX_Allocation: 4,
  Edition_Type: "Numbered" as const,
  Linked_Original_Artwork: "zp-orig",
};

describe("planPrintProduct", () => {
  it("writes the whole record when Zoho has none", () => {
    expect(planPrintProduct(CODE, facts, { printProduct: null, ledger: null })).toEqual(agreeing);
  });

  it("writes nothing when Zoho already agrees", () => {
    expect(
      planPrintProduct(CODE, facts, { printProduct: { id: "pp", fields: agreeing }, ledger: null }),
    ).toBeNull();
  });

  it("writes when a number moved", () => {
    expect(
      planPrintProduct(CODE, facts, {
        printProduct: { id: "pp", fields: { ...agreeing, LAX_Allocation: 3 } },
        ledger: null,
      }),
    ).toEqual(agreeing);
  });

  it("leaves alone a field LAX has no value for", () => {
    const noType = {
      ...facts,
      editionType: null,
      original: { artworkId: "o1", zohoProductId: null },
    };
    const { Edition_Type: _t, Linked_Original_Artwork: _l, ...rest } = agreeing;
    expect(
      planPrintProduct(CODE, noType, { printProduct: { id: "pp", fields: rest }, ledger: null }),
    ).toBeNull();
  });
});

describe("planLedger", () => {
  const ledger = {
    LAX_Mirror_Key: `group:${CODE}`,
    Linked_Print_Product_Group: "pp",
    Total_Edition: 24,
  };

  it("keys the ledger by the group's code and points it at the group", () => {
    expect(planLedger(CODE, facts, { printProduct: null, ledger: null }, "pp")).toEqual(ledger);
  });

  it("leaves the sold counters and Print_Sold out until the order mirror knows what sold", () => {
    const written = planLedger(CODE, facts, { printProduct: null, ledger: null }, "pp");
    expect(Object.keys(written ?? {}).sort()).toEqual([
      "LAX_Mirror_Key",
      "Linked_Print_Product_Group",
      "Total_Edition",
    ]);
    expect(
      Object.keys(planPrintProduct(CODE, facts, { printProduct: null, ledger: null }) ?? {}),
    ).not.toContain("Print_Sold");
  });

  it("writes nothing when the ledger already agrees", () => {
    expect(
      planLedger(CODE, facts, { printProduct: null, ledger: { id: "l", fields: ledger } }, "pp"),
    ).toBeNull();
  });
});

describe("differingFields", () => {
  it("lists only the wanted fields that differ", () => {
    expect(differingFields({ a: 1, b: 2, c: null }, { a: 1, b: 3 })).toEqual({ b: 2 });
  });
});

describe("an open run's collector share in Zoho", () => {
  const open: PrintGroupFacts = {
    ...facts,
    editionType: "Open",
    total: 30,
    collector: 2,
    artist: 13,
    lax: 15,
    openRatio: { collector: 10, artist: 10, lax: 4 },
    heldForCollector: 9,
  };
  const on = { collectorShare: true };

  it("writes the ratio to Open_Ratio_* and leaves the numbered *_Allocation fields alone", () => {
    const written = planPrintProduct(CODE, open, { printProduct: null, ledger: null }, on);
    expect(written).toMatchObject({
      Edition_Type: "Open",
      Open_Ratio_Collector: 10,
      Open_Ratio_Artist: 10,
      Open_Ratio_LAX: 4,
      Collector_Allocation: null,
      Artist_Allocation: null,
      LAX_Allocation: null,
    });
    // A null is never written (differingFields skips it), so Zoho keeps what it has there.
    expect(
      planPrintProduct(
        CODE,
        open,
        {
          printProduct: {
            id: "pp",
            fields: {
              Print_Group_ID: CODE,
              Total_Edition_Quantity: 30,
              Collector_Allocation: 7,
              Edition_Type: "Open",
              Linked_Original_Artwork: "zp-orig",
              Open_Ratio_Collector: 10,
              Open_Ratio_Artist: 10,
              Open_Ratio_LAX: 4,
            },
          },
          ledger: null,
        },
        on,
      ),
    ).toBeNull();
  });

  it("writes a numbered run's plan to *_Allocation and no ratio", () => {
    const written = planPrintProduct(CODE, facts, { printProduct: null, ledger: null }, on);
    expect(written).toMatchObject({ Collector_Allocation: 10, Open_Ratio_Collector: null });
  });

  it("re-writes the ratio when staff change it", () => {
    const changed = { ...open, openRatio: { collector: 5, artist: 10, lax: 5 } };
    const zoho = {
      printProduct: {
        id: "pp",
        fields: {
          Print_Group_ID: CODE,
          Total_Edition_Quantity: 30,
          Edition_Type: "Open" as const,
          Linked_Original_Artwork: "zp-orig",
          Open_Ratio_Collector: 10,
          Open_Ratio_Artist: 10,
          Open_Ratio_LAX: 4,
        },
      },
      ledger: null,
    };
    expect(planPrintProduct(CODE, changed, zoho, on)).toMatchObject({ Open_Ratio_Collector: 5 });
  });

  it("counts Held_For_Collector on the ledger separately, and 0 once the original sold", () => {
    expect(planLedger(CODE, open, { printProduct: null, ledger: null }, "pp", on)).toEqual({
      LAX_Mirror_Key: `group:${CODE}`,
      Linked_Print_Product_Group: "pp",
      Total_Edition: 30,
      Held_For_Collector: 9,
    });
    const sold = { ...open, heldForCollector: 0 };
    const ledger = {
      id: "l",
      fields: {
        LAX_Mirror_Key: `group:${CODE}`,
        Linked_Print_Product_Group: "pp",
        Total_Edition: 30,
        Held_For_Collector: 9,
      },
    };
    expect(planLedger(CODE, sold, { printProduct: null, ledger }, "pp", on)).toMatchObject({
      Held_For_Collector: 0,
    });
    expect(planLedger(CODE, facts, { printProduct: null, ledger: null }, "pp", on)).toMatchObject({
      Held_For_Collector: null,
    });
  });

  it("neither reads nor writes the new fields until the Zoho admin has added them", () => {
    const product = planPrintProduct(CODE, open, { printProduct: null, ledger: null });
    expect(Object.keys(product ?? {})).not.toContain("Open_Ratio_Collector");
    const ledger = planLedger(CODE, open, { printProduct: null, ledger: null }, "pp");
    expect(Object.keys(ledger ?? {})).not.toContain("Held_For_Collector");
  });
});
