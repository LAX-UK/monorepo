import { describe, expect, it } from "vitest";
import {
  type AppliedPrintRun,
  type CatalogueHold,
  LAX_SYNC_STATES,
  type PrintRunLaxState,
  type PrintRunRecord,
  type ProductLaxState,
  type ProductRecord,
  deletedPrintRunHolds,
  holdKey,
  holdsWaitingFor,
  laxSyncIssue,
  laxSyncState,
  printRunHolds,
  productHolds,
} from "./catalogue-holds.js";
import type { CodeRegistry } from "./code-registry.js";

const SALE = new Date("2026-11-10T12:00:00.000Z");
const RUN_REF = "LAX-PRT-MP-GAC-26-0037-A2-COT";

function numberedRun(overrides: Partial<PrintRunRecord> = {}): PrintRunRecord {
  return {
    editionType: "Numbered",
    totalEditionQuantity: 24,
    collectorAllocation: 10,
    artistAllocation: 10,
    laxAllocation: 4,
    openRatioCollector: null,
    openRatioArtist: null,
    openRatioLax: null,
    linkedOriginalArtwork: "orig-1",
    runRole: "Main",
    mainPrintRun: null,
    printSize: "A2",
    printPaper: "COT",
    framesOffered: ["UNF", "FRB"],
    basePricePence: 25_000,
    ...overrides,
  };
}

function openRun(overrides: Partial<PrintRunRecord> = {}): PrintRunRecord {
  return numberedRun({
    editionType: "Open",
    totalEditionQuantity: null,
    collectorAllocation: null,
    artistAllocation: null,
    laxAllocation: null,
    openRatioCollector: 10,
    openRatioArtist: 10,
    openRatioLax: 4,
    ...overrides,
  });
}

const APPLIED: AppliedPrintRun = {
  linkedOriginalArtwork: "orig-1",
  runRole: "main",
  mainPrintRun: null,
  editionType: "numbered",
  totalEditionQuantity: 24,
  printSize: "A2",
  printPaper: "COT",
  framesOffered: ["UNF", "FRB"],
};

function runState(overrides: Partial<PrintRunLaxState> = {}): PrintRunLaxState {
  return {
    applied: APPLIED,
    runRef: RUN_REF,
    originalInRegister: true,
    firstSaleAt: null,
    highestNumberAllocated: 0,
    allocated: { COL: 0, ART: 0, LAX: 0 },
    priceFloorPence: 20_000,
    framesInUse: [],
    siblingRuns: [],
    ...overrides,
  };
}

const reasons = (holds: CatalogueHold[]) => holds.map((h) => `${h.field}:${h.reason}`);

describe("printRunHolds: a valid run", () => {
  it("holds nothing for a valid numbered run", () => {
    expect(printRunHolds(numberedRun(), runState())).toEqual([]);
  });

  it("holds nothing for a valid open run with the default ratio", () => {
    const state = runState({
      applied: { ...APPLIED, editionType: "open", totalEditionQuantity: null },
    });
    expect(printRunHolds(openRun(), state)).toEqual([]);
  });

  it("holds nothing for a new run on its first import", () => {
    expect(printRunHolds(numberedRun(), runState({ applied: null, runRef: null }))).toEqual([]);
  });
});

describe("printRunHolds: numbered runs", () => {
  it("holds a size below the highest number allocated, with what LAX keeps and what to change", () => {
    const holds = printRunHolds(
      numberedRun({ totalEditionQuantity: 20, collectorAllocation: 6 }),
      runState({
        highestNumberAllocated: 24,
        applied: { ...APPLIED, totalEditionQuantity: 25 },
      }),
    );
    const hold = holds.find((h) => h.reason === "edition_below_allocated");
    expect(hold).toMatchObject({
      field: "Total_Edition_Quantity",
      zohoValue: 20,
      laxValue: 25,
      waitsFor: "zoho_edit",
    });
    expect(hold?.message).toBe(
      "Edition size 20 is below the 24 numbers already allocated. LAX keeps 25. Change Total_Edition_Quantity to 24 or more.",
    );
  });

  it("allows a lower size down to the highest number allocated", () => {
    const holds = printRunHolds(
      numberedRun({ totalEditionQuantity: 20, collectorAllocation: 6 }),
      runState({ highestNumberAllocated: 20, firstSaleAt: SALE }),
    );
    expect(holds).toEqual([]);
  });

  it.each([
    ["collectorAllocation", "Collector_Allocation", "COL"],
    ["artistAllocation", "Artist_Allocation", "ART"],
    ["laxAllocation", "LAX_Allocation", "LAX"],
  ] as const)("holds %s below the prints of its holder already allocated", (key, field, bucket) => {
    const record = numberedRun({
      totalEditionQuantity: 23,
      collectorAllocation: key === "collectorAllocation" ? 9 : 10,
      artistAllocation: key === "artistAllocation" ? 9 : 10,
      laxAllocation: key === "laxAllocation" ? 3 : 4,
    });
    const allocated = { COL: 0, ART: 0, LAX: 0, [bucket]: 10 };
    const holds = printRunHolds(record, runState({ allocated }));
    expect(reasons(holds)).toEqual([`${field}:allocation_below_allocated`]);
  });

  it("holds allocations that do not add up to the total", () => {
    const holds = printRunHolds(numberedRun({ laxAllocation: 5 }), runState());
    expect(reasons(holds)).toEqual(["Total_Edition_Quantity:allocations_do_not_add_up"]);
  });

  it("holds a missing or fractional plan field", () => {
    const holds = printRunHolds(
      numberedRun({ totalEditionQuantity: null, laxAllocation: 4.5 }),
      runState(),
    );
    expect(reasons(holds)).toEqual([
      "Total_Edition_Quantity:numbered_plan_missing",
      "LAX_Allocation:numbered_plan_not_whole",
    ]);
  });

  it("refuses a raise after the first sale", () => {
    const holds = printRunHolds(
      numberedRun({ totalEditionQuantity: 30, laxAllocation: 10 }),
      runState({ firstSaleAt: SALE }),
    );
    expect(holds).toHaveLength(1);
    expect(holds[0]).toMatchObject({
      field: "Total_Edition_Quantity",
      reason: "edition_raised_after_first_sale",
      zohoValue: 30,
      laxValue: 24,
    });
    expect(holds[0]?.message).toBe(
      "This edition has sold prints, so its size cannot be raised to 30. LAX keeps 24. Change Total_Edition_Quantity back to 24 or lower.",
    );
  });

  it("allows a raise before the first sale", () => {
    const holds = printRunHolds(
      numberedRun({ totalEditionQuantity: 30, laxAllocation: 10 }),
      runState({ firstSaleAt: null }),
    );
    expect(holds).toEqual([]);
  });
});

describe("printRunHolds: open runs", () => {
  const openState = () =>
    runState({
      applied: { ...APPLIED, editionType: "open", totalEditionQuantity: null },
    });

  it("holds a total or an allocation filled in", () => {
    const holds = printRunHolds(
      openRun({ totalEditionQuantity: 50, artistAllocation: 20 }),
      openState(),
    );
    expect(reasons(holds)).toEqual([
      "Total_Edition_Quantity:open_plan_filled",
      "Artist_Allocation:open_plan_filled",
    ]);
  });

  it.each([
    ["below 0", -1],
    ["not a whole number", 2.5],
    ["blank", null],
  ])("holds a ratio part %s", (_label, value) => {
    const holds = printRunHolds(openRun({ openRatioArtist: value }), openState());
    expect(reasons(holds)).toEqual(["Open_Ratio_Artist:open_ratio_invalid"]);
  });

  it("holds all three parts at 0", () => {
    const holds = printRunHolds(
      openRun({ openRatioCollector: 0, openRatioArtist: 0, openRatioLax: 0 }),
      openState(),
    );
    expect(reasons(holds)).toEqual(["Open_Ratio_Collector:open_ratio_all_zero"]);
  });

  it("does not hold a lower part, including a lower collector part, even after sales", () => {
    const holds = printRunHolds(
      openRun({ openRatioCollector: 2, openRatioLax: 1 }),
      runState({ ...openState(), firstSaleAt: SALE }),
    );
    expect(holds).toEqual([]);
  });

  it("does not apply the numbered limits to an open run", () => {
    const holds = printRunHolds(openRun(), { ...openState(), highestNumberAllocated: 99 });
    expect(holds).toEqual([]);
  });
});

describe("printRunHolds: locks", () => {
  it("holds an edition type change once the first sale is made", () => {
    const holds = printRunHolds(openRun(), runState({ firstSaleAt: SALE }));
    expect(reasons(holds)).toContain("Edition_Type:edition_type_locked");
  });

  it("allows an edition type change before the first sale", () => {
    expect(printRunHolds(openRun(), runState())).toEqual([]);
  });

  it.each([
    ["Linked_Original_Artwork", { linkedOriginalArtwork: "orig-2" }],
    ["Run_Role", { runRole: "Companion", mainPrintRun: "run-main" }],
    ["Main_Print_Run", { mainPrintRun: "run-other" }],
  ] as const)("holds %s changed once the run has a register row", (field, change) => {
    const holds = printRunHolds(numberedRun(change), runState());
    expect(reasons(holds)).toContain(`${field}:run_link_locked`);
  });

  it("gives one hold, not two, when the original link is blanked on a run in LAX", () => {
    const holds = printRunHolds(numberedRun({ linkedOriginalArtwork: null }), runState());
    expect(reasons(holds)).toEqual(["Linked_Original_Artwork:original_link_missing"]);
  });

  it("does not lock the original link, role or main run before the run has a register row", () => {
    const holds = printRunHolds(
      numberedRun({ linkedOriginalArtwork: "orig-2" }),
      runState({ applied: null, runRef: null }),
    );
    expect(holds).toEqual([]);
  });

  it.each([
    ["Print_Size", { printSize: "A3" }],
    ["Print_Paper", { printPaper: "BAR" }],
  ] as const)("holds %s changed once LAX_Run_Ref is filled", (field, change) => {
    const holds = printRunHolds(numberedRun(change), runState());
    expect(reasons(holds)).toEqual([`${field}:print_spec_locked`]);
    expect(holds[0]?.laxValue).toBe(field === "Print_Size" ? "A2" : "COT");
    expect(holds[0]?.message).toContain(RUN_REF);
  });

  it("holds a price below the floor and allows one at the floor", () => {
    expect(reasons(printRunHolds(numberedRun({ basePricePence: 19_999 }), runState()))).toEqual([
      "Base_Price:base_price_below_floor",
    ]);
    expect(printRunHolds(numberedRun({ basePricePence: 20_000 }), runState())).toEqual([]);
    expect(
      printRunHolds(numberedRun({ basePricePence: 100 }), runState({ priceFloorPence: null })),
    ).toEqual([]);
  });
});

describe("printRunHolds: state only LAX can see", () => {
  it("holds a run whose original is not yet in the register, waiting for it to arrive", () => {
    const holds = printRunHolds(
      numberedRun(),
      runState({ applied: null, runRef: null, originalInRegister: false }),
    );
    expect(holds).toEqual([
      expect.objectContaining({
        field: "Linked_Original_Artwork",
        reason: "original_not_in_register",
        waitsFor: "original_in_register",
      }),
    ]);
  });

  it("holds a blank original link", () => {
    const holds = printRunHolds(
      numberedRun({ linkedOriginalArtwork: null }),
      runState({ applied: null }),
    );
    expect(reasons(holds)).toEqual(["Linked_Original_Artwork:original_link_missing"]);
  });

  it.each([
    ["open_basket", "basket_closed"],
    ["reservation", "reservation_done"],
    ["authorised_edition", "zoho_edit"],
  ] as const)("holds a removed frame still used by an %s, waiting for %s", (by, waitsFor) => {
    const holds = printRunHolds(
      numberedRun({ framesOffered: ["UNF"] }),
      runState({ framesInUse: [{ frame: "FRB", by }] }),
    );
    expect(holds).toEqual([
      expect.objectContaining({
        field: "Frames_Offered",
        reason: "frame_in_use",
        zohoValue: "FRB removed",
        laxValue: "FRB",
        waitsFor,
      }),
    ]);
  });

  it("names what still uses a removed frame", () => {
    const [basket] = printRunHolds(
      numberedRun({ framesOffered: ["UNF"] }),
      runState({ framesInUse: [{ frame: "FRB", by: "open_basket" }] }),
    );
    expect(basket?.message).toBe(
      "Frame FRB was removed but is still used by an open basket. LAX keeps offering it for those only. Clears by itself when it is no longer in use.",
    );
    const [edition] = printRunHolds(
      numberedRun({ framesOffered: ["UNF"] }),
      runState({
        framesInUse: [
          { frame: "FRB", by: "open_basket" },
          { frame: "FRB", by: "authorised_edition" },
        ],
      }),
    );
    expect(edition?.message).toContain(
      "still used by an unsold edition authorised with it and an open basket.",
    );
    expect(edition?.message).toContain("Add FRB back to Frames_Offered.");
  });

  it("keeps one hold per removed frame", () => {
    const holds = printRunHolds(
      numberedRun({ framesOffered: ["UNF"] }),
      runState({
        applied: { ...APPLIED, framesOffered: ["UNF", "FRB", "FRW"] },
        framesInUse: [
          { frame: "FRB", by: "reservation" },
          { frame: "FRW", by: "reservation" },
        ],
      }),
    );
    expect(holds.map((h) => h.zohoValue)).toEqual(["FRB removed", "FRW removed"]);
  });

  it("waits for the longest-lasting use when several use the removed frame", () => {
    const holds = printRunHolds(
      numberedRun({ framesOffered: ["UNF"] }),
      runState({
        framesInUse: [
          { frame: "FRB", by: "open_basket" },
          { frame: "FRB", by: "reservation" },
        ],
      }),
    );
    expect(holds.map((h) => h.waitsFor)).toEqual(["reservation_done"]);
  });

  it("does not hold a removed frame nothing uses", () => {
    expect(printRunHolds(numberedRun({ framesOffered: ["UNF"] }), runState())).toEqual([]);
  });

  it("holds a size and paper already used by another run of the same original", () => {
    const holds = printRunHolds(
      numberedRun({ runRole: "Companion", mainPrintRun: "run-main" }),
      runState({
        applied: null,
        runRef: null,
        siblingRuns: [{ zohoId: "run-main", role: "main", printSize: "A2", printPaper: "COT" }],
      }),
    );
    expect(reasons(holds)).toEqual(["Print_Size:run_spec_taken"]);
  });

  it("holds a companion without a main run or with another original's main run", () => {
    const siblings = [
      { zohoId: "run-main", role: "main" as const, printSize: "A3", printPaper: "COT" },
    ];
    const missing = printRunHolds(
      numberedRun({ runRole: "Companion", mainPrintRun: null }),
      runState({ applied: null, runRef: null, siblingRuns: siblings }),
    );
    expect(reasons(missing)).toEqual(["Main_Print_Run:companion_main_run_missing"]);
    const blanked = printRunHolds(
      numberedRun({ runRole: "Companion", mainPrintRun: null }),
      runState({
        applied: { ...APPLIED, runRole: "companion", mainPrintRun: "run-main" },
        siblingRuns: siblings,
      }),
    );
    expect(reasons(blanked)).toEqual(["Main_Print_Run:companion_main_run_missing"]);
    const wrong = printRunHolds(
      numberedRun({ runRole: "Companion", mainPrintRun: "run-elsewhere" }),
      runState({ applied: null, runRef: null, siblingRuns: siblings }),
    );
    expect(reasons(wrong)).toEqual(["Main_Print_Run:companion_main_run_mismatch"]);
    const right = printRunHolds(
      numberedRun({ runRole: "Companion", mainPrintRun: "run-main" }),
      runState({ applied: null, runRef: null, siblingRuns: siblings }),
    );
    expect(right).toEqual([]);
  });

  it("holds a second main run of the same original", () => {
    const holds = printRunHolds(
      numberedRun(),
      runState({
        applied: null,
        runRef: null,
        siblingRuns: [{ zohoId: "run-main", role: "main", printSize: "A3", printPaper: "COT" }],
      }),
    );
    expect(reasons(holds)).toEqual(["Run_Role:original_has_several_main_runs"]);
  });

  it.each([
    ["Edition_Type", { editionType: "Limited" }],
    ["Run_Role", { runRole: "Secondary" }],
    ["Print_Size", { printSize: "A0" }],
    ["Print_Paper", { printPaper: "SILK" }],
    ["Frames_Offered", { framesOffered: ["UNF", "GLD"] }],
  ] as const)("holds an unknown %s code", (field, change) => {
    const holds = printRunHolds(numberedRun(change), runState({ applied: null, runRef: null }));
    expect(reasons(holds)).toEqual([`${field}:unknown_code`]);
  });

  it("holds a deleted run that has editions or orders, and not one without", () => {
    expect(reasons(deletedPrintRunHolds({ hasEditionsOrOrders: true }))).toEqual([
      "record:run_deleted_with_sales",
    ]);
    expect(deletedPrintRunHolds({ hasEditionsOrOrders: false })).toEqual([]);
  });
});

describe("printRunHolds: several holds on one record", () => {
  it("lists every reason, once each", () => {
    const holds = printRunHolds(
      numberedRun({
        totalEditionQuantity: 30,
        laxAllocation: 4,
        printPaper: "BAR",
        basePricePence: 100,
      }),
      runState({ firstSaleAt: SALE }),
    );
    expect(reasons(holds)).toEqual([
      "Total_Edition_Quantity:allocations_do_not_add_up",
      "Total_Edition_Quantity:edition_raised_after_first_sale",
      "Print_Paper:print_spec_locked",
      "Base_Price:base_price_below_floor",
    ]);
    expect(new Set(holds.map(holdKey)).size).toBe(holds.length);
  });
});

const REGISTRY: CodeRegistry = {
  artists: [{ code: "MP", zohoArtistId: "artist-1", name: "Test Artist" }],
  collections: [{ artistCode: "MP", code: "GAC", name: "Garden" }],
  makers: [{ code: "ACME", name: "Acme Watches" }],
};

function product(overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    itemType: "Artwork",
    artistZohoId: "artist-1",
    collectionCode: "GAC",
    makerCode: null,
    referenceStockCode: null,
    restrictedMaterial: null,
    ...overrides,
  };
}

function productState(overrides: Partial<ProductLaxState> = {}): ProductLaxState {
  return {
    applied: {
      itemType: "artwork",
      artistZohoId: "artist-1",
      collectionCode: "GAC",
      stockCode: "LAX-ORI-MP-GAC-26-0037",
    },
    laxIssuesStockCodes: true,
    artistCode: "MP",
    registry: REGISTRY,
    lotCreated: false,
    restrictedMaterialCleared: null,
    ...overrides,
  };
}

describe("productHolds: originals", () => {
  it("holds nothing for an original in the register", () => {
    expect(
      productHolds(product({ referenceStockCode: "LAX-ORI-MP-GAC-26-0037" }), productState()),
    ).toEqual([]);
  });

  it.each([
    ["Artist", { artistZohoId: "artist-2" }],
    ["Collection_Code", { collectionCode: "SEA" }],
  ] as const)("holds %s changed once the stock code is issued", (field, change) => {
    const registry = {
      ...REGISTRY,
      collections: [...REGISTRY.collections, { artistCode: "MP", code: "SEA", name: "Sea" }],
    };
    const holds = productHolds(product(change), productState({ registry }));
    expect(reasons(holds)).toEqual([`${field}:stock_code_part_locked`]);
  });

  it("allows Artist and Collection_Code to change before the code is issued", () => {
    const registry = {
      ...REGISTRY,
      collections: [...REGISTRY.collections, { artistCode: "MP", code: "SEA", name: "Sea" }],
    };
    const state = productState({
      registry,
      applied: {
        itemType: "artwork",
        artistZohoId: "artist-1",
        collectionCode: "GAC",
        stockCode: null,
      },
    });
    expect(productHolds(product({ collectionCode: "SEA" }), state)).toEqual([]);
  });

  it("holds a Collection_Code that is not in the registry for the artist", () => {
    const holds = productHolds(product({ collectionCode: "ZZZ" }), productState({ applied: null }));
    expect(reasons(holds)).toEqual(["Collection_Code:unknown_code"]);
    expect(holds[0]?.message).toContain("not in the LAX collection registry for this artist");
  });

  it("says the artist is missing, or has no registry code, instead of blaming the collection", () => {
    const noArtist = productHolds(
      product({ artistZohoId: null }),
      productState({ applied: null, artistCode: null }),
    );
    expect(reasons(noArtist)).toEqual(["Collection_Code:unknown_code"]);
    expect(noArtist[0]?.message).toContain("the original has no Artist. Choose the artist first.");
    const noCode = productHolds(product(), productState({ applied: null, artistCode: null }));
    expect(noCode[0]?.message).toContain("the artist has no code in the LAX artist registry yet");
  });

  it("trims Collection_Code before comparing it", () => {
    expect(
      productHolds(product({ collectionCode: " GAC " }), productState({ applied: null })),
    ).toEqual([]);
    expect(productHolds(product({ collectionCode: "GAC " }), productState())).toEqual([]);
  });

  it("holds a new Product with no collection to issue a code under", () => {
    const holds = productHolds(product({ collectionCode: null }), productState({ applied: null }));
    expect(reasons(holds)).toEqual(["Collection_Code:collection_code_missing"]);
    expect(
      reasons(productHolds(product({ collectionCode: "  " }), productState({ applied: null }))),
    ).toEqual(["Collection_Code:collection_code_missing"]);
  });

  it("does not ask for a collection before the switch, when LAX does not issue codes", () => {
    expect(
      productHolds(
        product({ collectionCode: null }),
        productState({ applied: null, laxIssuesStockCodes: false }),
      ),
    ).toEqual([]);
  });
});

describe("productHolds: Collection_Code on an original whose code is already issued", () => {
  const LEGACY = "LAX-ORI-MP-GAC-24-0001";
  /** A legacy original: its code was typed in Zoho before Collection_Code existed. */
  const legacyState = (collectionCode: string | null) =>
    productState({
      applied: { itemType: "artwork", artistZohoId: "artist-1", collectionCode, stockCode: LEGACY },
    });
  const legacy = (collectionCode: string | null) =>
    product({ collectionCode, referenceStockCode: LEGACY });

  it.each([null, "GAC"])(
    "treats a blank Collection_Code as not yet filled, never a hold (LAX copied %s)",
    (applied) => {
      expect(productHolds(legacy(null), legacyState(applied))).toEqual([]);
      expect(productHolds(legacy(""), legacyState(applied))).toEqual([]);
    },
  );

  it.each([null, "GAC"])(
    "accepts the backfill to the code's own collection segment (LAX copied %s)",
    (applied) => {
      expect(productHolds(legacy("GAC"), legacyState(applied))).toEqual([]);
    },
  );

  it("compares with the stock code's segment, not with the value LAX copied", () => {
    // LAX copied a stale value: the issued code still says GAC, so GAC is right and SEA is not.
    expect(productHolds(legacy("GAC"), legacyState("SEA"))).toEqual([]);
    const holds = productHolds(legacy("SEA"), legacyState("SEA"));
    expect(holds).toEqual([
      expect.objectContaining({
        field: "Collection_Code",
        reason: "stock_code_part_locked",
        zohoValue: "SEA",
        laxValue: "GAC",
        message: `Collection_Code SEA does not match the collection GAC in stock code ${LEGACY}, which cannot change. LAX keeps GAC. Change Collection_Code to GAC.`,
      }),
    ]);
  });

  it("holds a stock code changed in Zoho once LAX issued one (the identity never changes)", () => {
    const changed = { ...legacy("GAC"), referenceStockCode: "LAX-ORI-MP-GAC-26-0099" };
    expect(productHolds(changed, legacyState("GAC"))).toEqual([
      expect.objectContaining({
        field: "Reference_Stock_Code",
        reason: "identity_code_conflict",
        zohoValue: "LAX-ORI-MP-GAC-26-0099",
        laxValue: LEGACY,
      }),
    ]);
  });

  it("holds a value that differs from the segment, even one in the registry", () => {
    expect(reasons(productHolds(legacy("ZZZ"), legacyState(null)))).toEqual([
      "Collection_Code:stock_code_part_locked",
    ]);
  });
});

describe("productHolds: other originals rules", () => {
  it("holds a stock code typed on a new Product once LAX issues codes", () => {
    const holds = productHolds(
      product({ referenceStockCode: "LAX-ORI-MP-GAC-26-0040" }),
      productState({ applied: null }),
    );
    expect(holds).toEqual([
      expect.objectContaining({
        field: "Reference_Stock_Code",
        reason: "stock_code_typed",
        message: "Leave the stock code blank. LAX issues it.",
      }),
    ]);
  });

  it("reads a code typed before the switch as legacy", () => {
    const holds = productHolds(
      product({ referenceStockCode: "LAX-ORI-MP-GAC-26-0040" }),
      productState({ applied: null, laxIssuesStockCodes: false }),
    );
    expect(holds).toEqual([]);
  });

  it("holds an unknown Item_Type", () => {
    expect(reasons(productHolds(product({ itemType: "Handbag" }), productState()))).toEqual([
      "Item_Type:unknown_code",
    ]);
  });
});

describe("productHolds: Bid items", () => {
  const watchState = (overrides: Partial<ProductLaxState> = {}) =>
    productState({
      applied: {
        itemType: "watch",
        artistZohoId: null,
        collectionCode: null,
        stockCode: "LAX-OBJ-WAT-ACME-26-0001",
      },
      ...overrides,
    });
  const watch = (overrides: Partial<ProductRecord> = {}) =>
    product({
      itemType: "Watch",
      artistZohoId: null,
      collectionCode: null,
      makerCode: "ACME",
      restrictedMaterial: "None",
      ...overrides,
    });

  it("holds nothing for a watch with a registered maker and no restricted material", () => {
    expect(productHolds(watch(), watchState())).toEqual([]);
    expect(productHolds(watch({ makerCode: null }), watchState())).toEqual([]);
  });

  it("holds Item_Type changed after a lot was created, not before", () => {
    expect(
      reasons(productHolds(watch({ itemType: "Jewellery" }), watchState({ lotCreated: true }))),
    ).toEqual(["Item_Type:item_type_locked"]);
    expect(productHolds(watch({ itemType: "Jewellery" }), watchState())).toEqual([]);
  });

  it("holds restricted material until it is cleared for its current value", () => {
    expect(reasons(productHolds(watch({ restrictedMaterial: "Ivory" }), watchState()))).toEqual([
      "Restricted_Material:restricted_material",
    ]);
    expect(
      productHolds(
        watch({ restrictedMaterial: "Ivory" }),
        watchState({ restrictedMaterialCleared: "Ivory" }),
      ),
    ).toEqual([]);
  });

  it("holds again when the value changes after a clearance", () => {
    const holds = productHolds(
      watch({ restrictedMaterial: "Tortoiseshell" }),
      watchState({ restrictedMaterialCleared: "Ivory" }),
    );
    expect(reasons(holds)).toEqual(["Restricted_Material:restricted_material"]);
  });

  it("holds a blank restricted material and an unknown one", () => {
    const blankHolds = productHolds(watch({ restrictedMaterial: null }), watchState());
    expect(reasons(blankHolds)).toEqual(["Restricted_Material:restricted_material"]);
    expect(blankHolds[0]?.message).toBe(
      "Restricted_Material is blank. Choose a Restricted_Material value (None if none).",
    );
    expect(reasons(productHolds(watch({ restrictedMaterial: "Ivory" }), watchState()))[0]).toBe(
      "Restricted_Material:restricted_material",
    );
    expect(reasons(productHolds(watch({ restrictedMaterial: "Coral" }), watchState()))).toEqual([
      "Restricted_Material:unknown_code",
    ]);
  });

  it("holds a Maker_Code that is not in the maker registry", () => {
    expect(
      reasons(productHolds(watch({ makerCode: "ZZZ" }), watchState({ applied: null }))),
    ).toEqual(["Maker_Code:unknown_code"]);
  });

  it("holds a changed stock code or maker once the code is issued; blank or the segment is fine", () => {
    // Issued under ACME: another registered maker is still not this code's maker.
    expect(reasons(productHolds(watch({ makerCode: "ZZZ" }), watchState()))).toEqual([
      "Maker_Code:stock_code_part_locked",
      "Maker_Code:unknown_code",
    ]);
    expect(reasons(productHolds(watch({ makerCode: null }), watchState()))).toEqual([]);
    expect(
      reasons(
        productHolds(watch({ referenceStockCode: "LAX-OBJ-WAT-ACME-26-0002" }), watchState()),
      ),
    ).toEqual(["Reference_Stock_Code:identity_code_conflict"]);
  });

  it("trims Maker_Code and Restricted_Material before comparing them", () => {
    expect(
      productHolds(watch({ makerCode: "ACME ", restrictedMaterial: " None" }), watchState()),
    ).toEqual([]);
  });

  it("does not hold a consignor: LAX owns it", () => {
    expect(productHolds(watch(), watchState())).toEqual([]);
  });
});

describe("what Zoho shows", () => {
  const two = printRunHolds(numberedRun({ basePricePence: 100, printPaper: "BAR" }), runState());

  it("LAX_Sync_State is Held while any hold is open", () => {
    expect(laxSyncState(two, { pending: false })).toBe(LAX_SYNC_STATES.held);
    expect(laxSyncState([], { pending: true })).toBe("Waiting for LAX");
    expect(laxSyncState([], { pending: false })).toBe("Applied");
  });

  it("LAX_Sync_Issue lists every reason, one per line, and is empty when nothing is held", () => {
    expect(laxSyncIssue(two).split("\n")).toEqual(two.map((h) => h.message));
    expect(laxSyncIssue([...two, ...two]).split("\n")).toHaveLength(2);
    expect(laxSyncIssue([])).toBe("");
  });

  it("finds the holds a LAX-side change should re-check", () => {
    const holds = printRunHolds(
      numberedRun({ framesOffered: ["UNF"] }),
      runState({ originalInRegister: false, framesInUse: [{ frame: "FRB", by: "open_basket" }] }),
    );
    expect(reasons(holdsWaitingFor(holds, "basket_closed"))).toEqual([
      "Frames_Offered:frame_in_use",
    ]);
    expect(reasons(holdsWaitingFor(holds, "original_in_register"))).toEqual([
      "Linked_Original_Artwork:original_not_in_register",
    ]);
  });
});
