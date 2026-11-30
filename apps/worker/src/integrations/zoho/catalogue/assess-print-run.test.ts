import { describe, expect, it } from "vitest";
import { type PrintRunContext, assessPrintRun } from "./assess-print-run.js";
import {
  COMPANION_RUN_ID,
  MAIN_RUN_ID,
  ORIGINAL_ZOHO_ID,
  listing,
  printRun,
  registerEntry,
} from "./catalogue-fixtures.js";
import { NO_SALES } from "./print-run-lax-facts.js";

const original = registerEntry();
const printRow = registerEntry({
  id: "00000000-0000-4000-8000-0000000000a2",
  zohoProductId: MAIN_RUN_ID,
  stockCode: "LAX-PRT-QZ-GAC-26-0007",
  kind: "print",
  sourceOriginalId: original.id,
});

function ctx(overrides: Partial<PrintRunContext> = {}): PrintRunContext {
  return {
    original,
    printRow: null,
    appliedOriginalZohoId: null,
    listing: null,
    sales: NO_SALES,
    siblings: [],
    allowlisted: false,
    ...overrides,
  };
}

/** A main run already in LAX: its register row, listing and the original it was made from. */
const imported = (overrides: Partial<PrintRunContext> = {}) =>
  ctx({ printRow, appliedOriginalZohoId: ORIGINAL_ZOHO_ID, listing: listing(), ...overrides });

describe("assessPrintRun", () => {
  it("reports a new main run as a create with the codes LAX would issue", () => {
    const result = assessPrintRun(printRun(), ctx());
    expect(result).toMatchObject({
      module: "Print_Products",
      zohoRecordId: MAIN_RUN_ID,
      outcome: "create",
      reason: "first_import",
      code: "LAX-PRT-QZ-GAC-26-0007-A2-COT",
      holds: [],
    });
    expect(result.detail.wouldIssue).toEqual({
      printGroupId: "LAX-PRT-QZ-GAC-26-0007",
      mainPrintGroupId: "LAX-PRT-QZ-GAC-26-0007",
      runRef: "LAX-PRT-QZ-GAC-26-0007-A2-COT",
      ledgerKey: "group:LAX-PRT-QZ-GAC-26-0007",
      registerRow: "LAX-PRT-QZ-GAC-26-0007",
      listing: "create_draft",
    });
  });

  it("reports a new companion run with its own run reference and ledger key, under the main group", () => {
    const result = assessPrintRun(
      printRun({
        id: COMPANION_RUN_ID,
        runRole: "Companion",
        mainPrintRun: MAIN_RUN_ID,
        printSize: "A3",
      }),
      ctx({ siblings: [{ id: MAIN_RUN_ID, runRole: "Main", printSize: "A2", printPaper: "COT" }] }),
    );
    expect(result.outcome).toBe("create");
    expect(result.code).toBe("LAX-PRT-QZ-GAC-26-0007-A3-COT");
    expect(result.detail.wouldIssue).toMatchObject({
      printGroupId: null,
      mainPrintGroupId: "LAX-PRT-QZ-GAC-26-0007",
      ledgerKey: "run:LAX-PRT-QZ-GAC-26-0007-A3-COT",
      registerRow: null,
    });
  });

  it("links an existing LAX Shop listing on the first import instead of making a second one", () => {
    const result = assessPrintRun(printRun(), ctx({ listing: listing() }));
    expect(result.outcome).toBe("create");
    expect(result.detail.wouldIssue).toMatchObject({ listing: "link_existing" });
  });

  it("is unchanged when Zoho agrees with the listing, and an update listing each difference", () => {
    expect(assessPrintRun(printRun(), imported())).toMatchObject({
      outcome: "unchanged",
      code: "LAX-PRT-QZ-GAC-26-0007-A2-COT",
    });
    const changed = assessPrintRun(
      printRun({ name: "Quiet Harbour, prints", basePricePence: 48_000 }),
      imported(),
    );
    expect(changed.outcome).toBe("update");
    expect(changed.detail.changes).toEqual({
      Name: { from: "Quiet Harbour (prints)", to: "Quiet Harbour, prints" },
      Base_Price: { from: 45_000, to: 48_000 },
    });
  });

  it("allows a raise of a numbered size before the first sale (an update, not a hold)", () => {
    const result = assessPrintRun(
      printRun({ totalEditionQuantity: 30, collectorAllocation: 16 }),
      imported(),
    );
    expect(result.outcome).toBe("update");
    expect(result.detail.changes).toMatchObject({
      Total_Edition_Quantity: { from: 24, to: 30 },
      Collector_Allocation: { from: 10, to: 16 },
    });
  });

  it("holds a raise after the first sale and a size below the numbers allocated, with every reason", () => {
    const sold = {
      firstSaleAt: new Date("2026-10-01T10:00:00Z"),
      highestNumber: 12,
      allocated: { COL: 6, ART: 5, LAX: 1 },
    };
    const raised = assessPrintRun(
      printRun({ totalEditionQuantity: 30, collectorAllocation: 16 }),
      imported({ sales: sold }),
    );
    expect(raised.outcome).toBe("hold");
    expect(raised.reason).toBe("edition_raised_after_first_sale");

    const lowered = assessPrintRun(
      printRun({
        totalEditionQuantity: 10,
        collectorAllocation: 4,
        artistAllocation: 4,
        laxAllocation: 2,
      }),
      imported({ sales: sold }),
    );
    expect(lowered.outcome).toBe("hold");
    expect(lowered.holds.map((h) => h.reason)).toEqual(
      expect.arrayContaining(["edition_below_allocated", "allocation_below_allocated"]),
    );
    expect(String(lowered.detail.laxSyncIssue).split("\n").length).toBe(lowered.holds.length);
  });

  it("holds a run whose original is not in the register yet, waiting for the original", () => {
    const result = assessPrintRun(printRun(), ctx({ original: null }));
    expect(result.outcome).toBe("hold");
    expect(result.holds[0]).toMatchObject({
      reason: "original_not_in_register",
      waitsFor: "original_in_register",
    });
  });

  it("holds a second main run, a companion without its main run, and a duplicate size and paper", () => {
    const second = assessPrintRun(
      printRun({ id: "4600000000000000299" }),
      ctx({ siblings: [{ id: MAIN_RUN_ID, runRole: "Main", printSize: "A3", printPaper: "COT" }] }),
    );
    expect(second.reason).toBe("original_has_several_main_runs");

    const orphan = assessPrintRun(
      printRun({ id: COMPANION_RUN_ID, runRole: "Companion", mainPrintRun: null, printSize: "A3" }),
      ctx({ siblings: [{ id: MAIN_RUN_ID, runRole: "Main", printSize: "A2", printPaper: "COT" }] }),
    );
    expect(orphan.reason).toBe("companion_main_run_missing");

    const taken = assessPrintRun(
      printRun({ id: COMPANION_RUN_ID, runRole: "Companion", mainPrintRun: MAIN_RUN_ID }),
      ctx({ siblings: [{ id: MAIN_RUN_ID, runRole: "Main", printSize: "A2", printPaper: "COT" }] }),
    );
    expect(taken.holds.map((h) => h.reason)).toContain("run_spec_taken");
  });

  it("holds a blank Base_Price once LAX offers the prints at a price, or has sold them (base_price_missing)", () => {
    const priced = assessPrintRun(
      printRun({ basePricePence: null }),
      imported({ listing: listing({ printPricePence: 45_000 }) }),
    );
    expect(priced.outcome).toBe("hold");
    expect(priced.holds[0]).toMatchObject({
      field: "Base_Price",
      reason: "base_price_missing",
      laxValue: 45_000,
    });

    const sold = assessPrintRun(
      printRun({ basePricePence: null }),
      imported({
        listing: listing({ printPricePence: null }),
        sales: { ...NO_SALES, firstSaleAt: new Date("2026-10-01T10:00:00Z") },
      }),
    );
    expect(sold.holds.map((h) => h.reason)).toContain("base_price_missing");

    // Nothing priced or sold yet: a blank price is not a hold.
    const unpriced = assessPrintRun(
      printRun({ basePricePence: null }),
      imported({ listing: listing({ printPricePence: null }) }),
    );
    expect(unpriced.holds.map((h) => h.reason)).not.toContain("base_price_missing");
  });

  it("holds a price below the artist's floor, unknown codes, and a size change once the reference is written", () => {
    const cheap = assessPrintRun(printRun({ basePricePence: 20_000 }), imported());
    expect(cheap.reason).toBe("base_price_below_floor");

    const unknown = assessPrintRun(printRun({ printPaper: "SILK" }), ctx());
    expect(unknown.holds[0]).toMatchObject({ reason: "unknown_code", field: "Print_Paper" });

    const resized = assessPrintRun(
      printRun({ printSize: "A1", runRef: "LAX-PRT-QZ-GAC-26-0007-A2-COT" }),
      imported(),
    );
    expect(resized.holds.map((h) => h.reason)).toContain("print_spec_locked");
    // The reference LAX wrote is kept, never re-derived from the new size.
    expect(resized.code).toBe("LAX-PRT-QZ-GAC-26-0007-A2-COT");
  });

  it("does not hold a lower open ratio part (a new ratio period), only an invalid one", () => {
    const open = {
      editionType: "Open",
      totalEditionQuantity: null,
      collectorAllocation: null,
      artistAllocation: null,
      laxAllocation: null,
      openRatioCollector: 10,
      openRatioArtist: 10,
      openRatioLax: 4,
    };
    const openListing = listing({ runKind: "open", runSize: null });
    expect(
      assessPrintRun(
        printRun({ ...open, openRatioCollector: 2 }),
        imported({ listing: openListing }),
      ).outcome,
    ).toBe("unchanged");
    expect(
      assessPrintRun(printRun({ ...open, openRatioLax: -1 }), imported({ listing: openListing }))
        .reason,
    ).toBe("open_ratio_invalid");
  });

  it("skips a record without a modified time and one whose original's code cannot make a group", () => {
    expect(assessPrintRun(printRun({ modifiedAt: null }), ctx())).toMatchObject({
      outcome: "skipped",
      reason: "invalid_modified_time",
    });
    expect(
      assessPrintRun(
        printRun(),
        ctx({ original: registerEntry({ stockCode: "LAX-ORI-Q-G-26-0007" }) }),
      ),
    ).toMatchObject({ outcome: "skipped", reason: "original_stock_code_unusable" });
  });

  it("notes a Print_Group_ID in Zoho that differs from the one LAX derives, and keeps LAX's", () => {
    const result = assessPrintRun(printRun({ printGroupId: "LAX-PRT-QZ-GAC-26-0099" }), ctx());
    expect(result.detail.printGroupIdDiffers).toEqual({
      zoho: "LAX-PRT-QZ-GAC-26-0099",
      lax: "LAX-PRT-QZ-GAC-26-0007",
    });
    expect(result.code).toBe("LAX-PRT-QZ-GAC-26-0007-A2-COT");
  });

  it("marks runs on the canary allow-list", () => {
    expect(assessPrintRun(printRun(), ctx({ allowlisted: true })).detail.allowlisted).toBe(true);
  });
});
