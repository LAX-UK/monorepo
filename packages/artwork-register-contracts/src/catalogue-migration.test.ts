import { describe, expect, it } from "vitest";
import {
  MIGRATION_BLOCKS,
  MIGRATION_BLOCK_ACTIONS,
  MIGRATION_CLASSES,
  type MigrationLaxRun,
  type MigrationRunContext,
  type MigrationZohoLedger,
  type MigrationZohoRun,
  RUN_SALE_FIELDS,
  type ZohoWrite,
  claimsCompanionRun,
  claimsMainRun,
  classifyMigrationRun,
  liveRunWriteBack,
  migrationClassCounts,
  migrationIsSettled,
  migrationIsVerified,
  migrationLedgerPlan,
  openRatioOfLegacySplit,
  runSaleWrite,
  zohoDateOf,
} from "./catalogue-migration.js";

const ORIGINAL_CODE = "LAX-ORI-MP-GAC-26-0037";
const GROUP = "LAX-PRT-MP-GAC-26-0037";
const MAIN_REF = `${GROUP}-A2-COT`;
const COMPANION_REF = `${GROUP}-A3-HAH`;

function laxRun(overrides: Partial<MigrationLaxRun> = {}): MigrationLaxRun {
  return {
    artworkId: "listing-main",
    title: "Harbour at dusk",
    role: "main",
    mainArtworkId: null,
    original: { zohoProductId: "5000001", stockCode: ORIGINAL_CODE },
    registerZohoId: "7000001",
    mainRunsOnOriginal: 1,
    size: "A2",
    paper: "COT",
    frames: ["UNF", "FRB"],
    basePricePence: 45_000,
    priceFloorPence: 30_000,
    proofs: { AP: 2, PP: null, HC: null, BAT: null },
    edition: {
      type: "numbered",
      plan: {
        totalEditionQuantity: 24,
        collectorAllocation: 10,
        artistAllocation: 10,
        laxAllocation: 4,
      },
    },
    limits: {
      firstSaleAt: new Date("2026-03-01T10:00:00Z"),
      highestNumber: 5,
      allocated: { COL: 2, ART: 1, LAX: 2 },
    },
    actuals: { collector: 2, artist: 1, lax: 2, heldForCollector: 0 },
    ...overrides,
  };
}

/** A record exactly as the migration's apply leaves it for `laxRun()`. */
function zohoRun(overrides: Partial<MigrationZohoRun> = {}): MigrationZohoRun {
  return {
    id: "7000001",
    name: "Harbour at dusk",
    linkedOriginalArtwork: "5000001",
    runRole: "Main",
    mainPrintRun: null,
    editionType: "Numbered",
    totalEditionQuantity: 24,
    collectorAllocation: 10,
    artistAllocation: 10,
    laxAllocation: 4,
    openRatioCollector: null,
    openRatioArtist: null,
    openRatioLax: null,
    printSize: "A2",
    printPaper: "COT",
    framesOffered: ["UNF", "FRB"],
    basePricePence: 45_000,
    proofsAp: 2,
    proofsPp: null,
    proofsHc: null,
    proofsBat: null,
    printGroupId: GROUP,
    runRef: MAIN_REF,
    laxFirstSale: "2026-03-01",
    laxHighestNumberAllocated: 5,
    laxAllocatedCol: 2,
    laxAllocatedArt: 1,
    laxAllocatedLax: 2,
    laxPriceFloorPence: 30_000,
    ...overrides,
  };
}

function ledger(overrides: Partial<MigrationZohoLedger> = {}): MigrationZohoLedger {
  return {
    id: "8000001",
    mirrorKey: `group:${GROUP}`,
    linkedPrintProductGroup: "7000001",
    totalEdition: 24,
    assignedToClient: 2,
    assignedToArtist: 1,
    assignedToLax: 2,
    printSold: 5,
    heldForCollector: null,
    ...overrides,
  };
}

function ctx(overrides: Partial<MigrationRunContext> = {}): MigrationRunContext {
  return {
    candidates: [zohoRun()],
    registerRecordMissing: false,
    ledger: ledger(),
    main: null,
    sameSpecAsAnotherRun: false,
    ...overrides,
  };
}

/** Field API name to the record's property, so a planned write can be applied to a fake record. */
const PROPERTY: Record<string, keyof MigrationZohoRun> = {
  Name: "name",
  Linked_Original_Artwork: "linkedOriginalArtwork",
  Run_Role: "runRole",
  Main_Print_Run: "mainPrintRun",
  Edition_Type: "editionType",
  Total_Edition_Quantity: "totalEditionQuantity",
  Collector_Allocation: "collectorAllocation",
  Artist_Allocation: "artistAllocation",
  LAX_Allocation: "laxAllocation",
  Open_Ratio_Collector: "openRatioCollector",
  Open_Ratio_Artist: "openRatioArtist",
  Open_Ratio_LAX: "openRatioLax",
  Print_Size: "printSize",
  Print_Paper: "printPaper",
  Frames_Offered: "framesOffered",
  Base_Price: "basePricePence",
  Proofs_AP: "proofsAp",
  Proofs_PP: "proofsPp",
  Proofs_HC: "proofsHc",
  Proofs_BAT: "proofsBat",
  Print_Group_ID: "printGroupId",
  LAX_Run_Ref: "runRef",
  LAX_First_Sale: "laxFirstSale",
  LAX_Highest_Number_Allocated: "laxHighestNumberAllocated",
  LAX_Allocated_COL: "laxAllocatedCol",
  LAX_Allocated_ART: "laxAllocatedArt",
  LAX_Allocated_LAX: "laxAllocatedLax",
  LAX_Price_Floor: "laxPriceFloorPence",
};
const POUNDS = new Set(["Base_Price", "LAX_Price_Floor"]);

function applied(record: MigrationZohoRun, write: ZohoWrite | null): MigrationZohoRun {
  const next: Record<string, unknown> = { ...record };
  for (const [field, value] of Object.entries(write ?? {})) {
    const property = PROPERTY[field];
    if (!property) throw new Error(`no property for ${field}`);
    next[property] =
      POUNDS.has(field) && typeof value === "number" ? Math.round(value * 100) : value;
  }
  return next as MigrationZohoRun;
}

const LEDGER_PROPERTY: Record<string, keyof MigrationZohoLedger> = {
  LAX_Mirror_Key: "mirrorKey",
  Linked_Print_Product_Group: "linkedPrintProductGroup",
  Total_Edition: "totalEdition",
  Assigned_To_Client: "assignedToClient",
  Assigned_To_Artist: "assignedToArtist",
  Assigned_To_LAX: "assignedToLax",
  Print_Sold: "printSold",
  Held_For_Collector: "heldForCollector",
};

function appliedLedger(current: MigrationZohoLedger | null, write: ZohoWrite | null) {
  const next: Record<string, unknown> = {
    ...(current ?? ledger({ id: "8009999", mirrorKey: null, linkedPrintProductGroup: null })),
  };
  if (!current) for (const property of Object.values(LEDGER_PROPERTY)) next[property] = null;
  next.id = current?.id ?? "8009999";
  for (const [field, value] of Object.entries(write ?? {})) {
    next[LEDGER_PROPERTY[field] as string] = value;
  }
  return next as MigrationZohoLedger;
}

describe("classifyMigrationRun", () => {
  it("is matched with nothing to write when Zoho holds everything LAX would seed", () => {
    const plan = classifyMigrationRun(laxRun(), ctx());
    expect(plan).toMatchObject({
      class: "matched",
      printGroupId: GROUP,
      runRef: MAIN_REF,
      ledgerKey: `group:${GROUP}`,
      zohoRecordId: "7000001",
      printProductWrite: null,
      ledgerWrite: null,
      registerLink: null,
    });
  });

  it("links an unlinked main run (register row) without calling it a fill", () => {
    const plan = classifyMigrationRun(laxRun({ registerZohoId: null }), ctx());
    expect(plan.class).toBe("matched");
    expect(plan.registerLink).toEqual({ printGroupId: GROUP });
  });

  it("fills the new fields and the LAX limits when Zoho has them blank (matched_fill)", () => {
    const record = zohoRun({
      runRole: null,
      printSize: null,
      printPaper: null,
      framesOffered: [],
      basePricePence: null,
      proofsAp: null,
      runRef: null,
      laxFirstSale: null,
      laxHighestNumberAllocated: null,
      laxAllocatedCol: null,
      laxAllocatedArt: null,
      laxAllocatedLax: null,
      laxPriceFloorPence: null,
    });
    const plan = classifyMigrationRun(laxRun(), ctx({ candidates: [record] }));
    expect(plan.class).toBe("matched_fill");
    expect(plan.printProductWrite).toEqual({
      Run_Role: "Main",
      Print_Size: "A2",
      Print_Paper: "COT",
      Frames_Offered: ["UNF", "FRB"],
      Base_Price: 450,
      Proofs_AP: 2,
      LAX_Run_Ref: MAIN_REF,
      LAX_First_Sale: "2026-03-01",
      LAX_Highest_Number_Allocated: 5,
      LAX_Allocated_COL: 2,
      LAX_Allocated_ART: 1,
      LAX_Allocated_LAX: 2,
      LAX_Price_Floor: 300,
    });
    // Every field was blank before, so a revert has nothing of Zoho's to restore.
    expect(Object.values(plan.printProductBefore ?? {}).every((v) => v === null)).toBe(true);
    expect(
      classifyMigrationRun(laxRun(), ctx({ candidates: [applied(record, plan.printProductWrite)] }))
        .class,
    ).toBe("matched");
  });

  it("converts an existing open run: numbered fields blanked, 70 / 30 written as 0 / 70 / 30", () => {
    const lax = laxRun({
      edition: { type: "open", ratio: openRatioOfLegacySplit(70) },
      limits: { firstSaleAt: null, highestNumber: 0, allocated: { COL: 0, ART: 3, LAX: 1 } },
      actuals: { collector: 0, artist: 3, lax: 1, heldForCollector: 0 },
    });
    // Today's mirror wrote edition-row counts into the plan fields.
    const record = zohoRun({
      editionType: "Open",
      totalEditionQuantity: 40,
      collectorAllocation: 0,
      artistAllocation: 28,
      laxAllocation: 12,
      laxFirstSale: null,
      laxHighestNumberAllocated: null,
      laxAllocatedCol: null,
      laxAllocatedArt: null,
      laxAllocatedLax: null,
    });
    const plan = classifyMigrationRun(
      lax,
      ctx({
        candidates: [record],
        ledger: ledger({
          totalEdition: 40,
          assignedToArtist: 3,
          assignedToLax: 1,
          assignedToClient: 0,
          printSold: 4,
        }),
      }),
    );
    expect(plan.class).toBe("matched_open_convert");
    expect(plan.findings).toContain("open_group_numbered_fields");
    expect(plan.printProductWrite).toEqual({
      Open_Ratio_Collector: 0,
      Open_Ratio_Artist: 70,
      Open_Ratio_LAX: 30,
      Total_Edition_Quantity: null,
      Collector_Allocation: null,
      Artist_Allocation: null,
      LAX_Allocation: null,
    });
    expect(plan.printProductBefore).toMatchObject({
      Total_Edition_Quantity: 40,
      Collector_Allocation: 0,
      Artist_Allocation: 28,
      LAX_Allocation: 12,
    });
    // The actuals come from LAX's rows; the numbered size is blank on an open run's ledger.
    expect(plan.ledgerWrite).toEqual({ Total_Edition: null, Held_For_Collector: 0 });
    expect(plan.ledgerBefore).toEqual({ Total_Edition: 40, Held_For_Collector: null });
    const after = classifyMigrationRun(
      lax,
      ctx({
        candidates: [applied(record, plan.printProductWrite)],
        ledger: appliedLedger(
          ledger({
            totalEdition: 40,
            assignedToClient: 0,
            assignedToArtist: 3,
            assignedToLax: 1,
            printSold: 4,
          }),
          plan.ledgerWrite,
        ),
      }),
    );
    expect(after.class).toBe("matched");
  });

  it("is matched_differs, writing nothing, when a Zoho-owned field disagrees and is not blank", () => {
    const plan = classifyMigrationRun(
      laxRun({ registerZohoId: null }),
      ctx({ candidates: [zohoRun({ totalEditionQuantity: 30, printSize: "A1", runRef: null })] }),
    );
    expect(plan.class).toBe("matched_differs");
    expect(plan.differs).toEqual([
      { field: "Total_Edition_Quantity", lax: 24, zoho: 30 },
      { field: "Print_Size", lax: "A2", zoho: "A1" },
    ]);
    expect(plan.printProductWrite).toBeNull();
    expect(plan.ledgerWrite).toBeNull();
    expect(plan.registerLink).toBeNull();
  });

  it("never takes a LAX_Run_Ref from Zoho: a different one is settled first", () => {
    const plan = classifyMigrationRun(
      laxRun(),
      ctx({ candidates: [zohoRun({ runRef: `${GROUP}-A1-BAR` })] }),
    );
    expect(plan.class).toBe("matched_differs");
    expect(plan.differs).toEqual([
      { field: "LAX_Run_Ref", lax: MAIN_REF, zoho: `${GROUP}-A1-BAR` },
    ]);
  });

  it("refreshes LAX-owned limits that moved (a sale during the freeze) and stays matched", () => {
    const lax = laxRun({
      limits: {
        firstSaleAt: new Date("2026-03-01T10:00:00Z"),
        highestNumber: 6,
        allocated: { COL: 3, ART: 1, LAX: 2 },
      },
      actuals: { collector: 3, artist: 1, lax: 2, heldForCollector: 0 },
    });
    const plan = classifyMigrationRun(lax, ctx());
    expect(plan.class).toBe("matched");
    expect(plan.printProductWrite).toEqual({
      LAX_Highest_Number_Allocated: 6,
      LAX_Allocated_COL: 3,
    });
    expect(plan.printProductBefore).toEqual({
      LAX_Highest_Number_Allocated: 5,
      LAX_Allocated_COL: 2,
    });
    expect(plan.ledgerWrite).toEqual({ Assigned_To_Client: 3, Print_Sold: 6 });
  });

  it("notes a Zoho record name that differs (Zoho's, reaches LAX after the flip) without a class", () => {
    const plan = classifyMigrationRun(
      laxRun(),
      ctx({ candidates: [zohoRun({ name: "Harbour, dusk" })] }),
    );
    expect(plan.class).toBe("matched");
    expect(plan.findings).toEqual(["zoho_name_differs"]);
  });

  it("creates a missing ledger for a matched run (matched_fill, ledger_missing)", () => {
    const plan = classifyMigrationRun(laxRun(), ctx({ ledger: null }));
    expect(plan.class).toBe("matched_fill");
    expect(plan.findings).toContain("ledger_missing");
    expect(plan.ledgerWrite).toEqual({
      LAX_Mirror_Key: `group:${GROUP}`,
      Linked_Print_Product_Group: "7000001",
      Total_Edition: 24,
      Assigned_To_Client: 2,
      Assigned_To_Artist: 1,
      Assigned_To_LAX: 2,
      Print_Sold: 5,
    });
    expect(plan.ledgerBefore).toBeNull();
  });

  it("creates a main run with no Zoho record (lax_only), keyed on Print_Group_ID", () => {
    const plan = classifyMigrationRun(
      laxRun({ registerZohoId: null }),
      ctx({ candidates: [], ledger: null }),
    );
    expect(plan.class).toBe("lax_only");
    expect(plan.printProductWrite).toMatchObject({
      Name: "Harbour at dusk",
      Print_Group_ID: GROUP,
      LAX_Run_Ref: MAIN_REF,
      Run_Role: "Main",
      Linked_Original_Artwork: "5000001",
      Edition_Type: "Numbered",
      Total_Edition_Quantity: 24,
    });
    expect(plan.printProductWrite).not.toHaveProperty("Main_Print_Run");
    expect(plan.registerLink).toEqual({ printGroupId: GROUP });
    // Linked once the record exists.
    expect(plan.ledgerWrite).not.toHaveProperty("Linked_Print_Product_Group");
    expect(migrationLedgerPlan(laxRun(), `group:${GROUP}`, "7000009", null).write).toMatchObject({
      Linked_Print_Product_Group: "7000009",
    });
  });

  it("creates every companion run on the first apply (lax_only), keyed on LAX_Run_Ref", () => {
    const companion = laxRun({
      artworkId: "listing-companion",
      role: "companion",
      mainArtworkId: "listing-main",
      registerZohoId: null,
      size: "A3",
      paper: "HAH",
      proofs: { AP: 5, PP: null, HC: null, BAT: null },
    });
    const plan = classifyMigrationRun(
      companion,
      ctx({ candidates: [], ledger: null, main: { class: "lax_only", zohoRecordId: null } }),
    );
    expect(plan.class).toBe("lax_only");
    expect(plan.ledgerKey).toBe(`run:${COMPANION_REF}`);
    expect(plan.printProductWrite).toMatchObject({
      Run_Role: "Companion",
      LAX_Run_Ref: COMPANION_REF,
    });
    // Companions carry no Print_Group_ID and no proofs; the main run link is filled by the caller.
    expect(plan.printProductWrite).not.toHaveProperty("Print_Group_ID");
    expect(plan.printProductWrite).not.toHaveProperty("Proofs_AP");
    expect(plan.printProductWrite).not.toHaveProperty("Main_Print_Run");
    expect(plan.registerLink).toBeNull();

    const withMain = classifyMigrationRun(
      companion,
      ctx({ candidates: [], ledger: null, main: { class: "matched", zohoRecordId: "7000001" } }),
    );
    expect(withMain.printProductWrite).toMatchObject({ Main_Print_Run: "7000001" });
  });

  it("matches a companion on a second run once created, so the verify shows matched", () => {
    const companion = laxRun({
      artworkId: "listing-companion",
      role: "companion",
      mainArtworkId: "listing-main",
      registerZohoId: null,
      size: "A3",
      paper: "HAH",
    });
    const first = classifyMigrationRun(
      companion,
      ctx({ candidates: [], ledger: null, main: { class: "matched", zohoRecordId: "7000001" } }),
    );
    const created = applied(
      zohoRun({
        id: "7000002",
        name: null,
        linkedOriginalArtwork: null,
        runRole: null,
        editionType: null,
        totalEditionQuantity: null,
        collectorAllocation: null,
        artistAllocation: null,
        laxAllocation: null,
        printSize: null,
        printPaper: null,
        framesOffered: [],
        basePricePence: null,
        proofsAp: null,
        printGroupId: null,
        runRef: null,
        laxFirstSale: null,
        laxHighestNumberAllocated: null,
        laxAllocatedCol: null,
        laxAllocatedArt: null,
        laxAllocatedLax: null,
        laxPriceFloorPence: null,
      }),
      first.printProductWrite,
    );
    const createdLedger = appliedLedger(null, {
      ...first.ledgerWrite,
      Linked_Print_Product_Group: "7000002",
    });
    const second = classifyMigrationRun(
      companion,
      ctx({
        candidates: [created],
        ledger: createdLedger,
        main: { class: "matched", zohoRecordId: "7000001" },
      }),
    );
    expect(second).toMatchObject({ class: "matched", printProductWrite: null, ledgerWrite: null });
  });

  it("is ambiguous with several Zoho records for one run, or a record of another group", () => {
    expect(
      classifyMigrationRun(laxRun(), ctx({ candidates: [zohoRun(), zohoRun({ id: "7000003" })] })),
    ).toMatchObject({
      class: "ambiguous",
      reasons: ["several_zoho_records"],
      candidateIds: ["7000001", "7000003"],
      printProductWrite: null,
    });
    expect(
      classifyMigrationRun(
        laxRun({ registerZohoId: null }),
        ctx({ candidates: [zohoRun({ printGroupId: "LAX-PRT-MP-GAC-26-0038" })] }),
      ),
    ).toMatchObject({ class: "ambiguous", reasons: ["print_group_id_differs"] });
  });

  it.each([
    ["several_main_runs", { mainRunsOnOriginal: 2 }, {}],
    ["original_not_in_register", { original: { zohoProductId: "5000001", stockCode: null } }, {}],
    ["stock_code_unusable", { original: { zohoProductId: "5000001", stockCode: "MP-0037" } }, {}],
    ["edition_not_recorded", { edition: null }, {}],
    ["print_size_not_coded", { size: null }, {}],
    ["print_paper_not_coded", { paper: null }, {}],
    ["frames_not_coded", { frames: [] }, {}],
    ["same_size_and_paper", {}, { sameSpecAsAnotherRun: true }],
    ["register_row_record_missing", {}, { registerRecordMissing: true }],
  ] as const)("is blocked: %s", (reason, lax, context) => {
    const plan = classifyMigrationRun(
      laxRun(lax as Partial<MigrationLaxRun>),
      ctx(context as Partial<MigrationRunContext>),
    );
    expect(plan.class).toBe("blocked");
    expect(plan.reasons).toContain(reason);
    expect(plan.printProductWrite).toBeNull();
    expect(plan.ledgerWrite).toBeNull();
  });

  it("blocks a companion whose main run is not settled", () => {
    const plan = classifyMigrationRun(
      laxRun({
        role: "companion",
        mainArtworkId: "m",
        registerZohoId: null,
        size: "A3",
        paper: "HAH",
      }),
      ctx({ candidates: [], main: { class: "matched_differs", zohoRecordId: "7000001" } }),
    );
    expect(plan).toMatchObject({ class: "blocked", reasons: ["main_run_not_settled"] });
  });
});

describe("match keys (4.1)", () => {
  const keys = { registerZohoId: "7000001", printGroupId: GROUP, originalZohoId: "5000001" };
  it("claims a main run by register record, group id, or the original's main link", () => {
    expect(claimsMainRun(zohoRun(), keys)).toBe(true);
    expect(claimsMainRun(zohoRun({ id: "x" }), { ...keys, registerZohoId: null })).toBe(true);
    expect(
      claimsMainRun(zohoRun({ id: "x", printGroupId: null, runRef: null, runRole: null }), {
        ...keys,
        registerZohoId: null,
      }),
    ).toBe(true);
    // A companion record of the same original is not the main run.
    expect(
      claimsMainRun(
        zohoRun({ id: "x", printGroupId: null, runRef: COMPANION_REF, runRole: "Companion" }),
        {
          ...keys,
          registerZohoId: null,
        },
      ),
    ).toBe(false);
  });

  it("claims a companion by its run reference, or a hand-made companion of the same spec", () => {
    const companionKeys = {
      runRef: COMPANION_REF,
      originalZohoId: "5000001",
      size: "A3",
      paper: "HAH",
    };
    expect(claimsCompanionRun(zohoRun({ runRef: COMPANION_REF }), companionKeys)).toBe(true);
    expect(
      claimsCompanionRun(
        zohoRun({ runRef: null, runRole: "Companion", printSize: "A3", printPaper: "HAH" }),
        companionKeys,
      ),
    ).toBe(true);
    expect(claimsCompanionRun(zohoRun(), companionKeys)).toBe(false);
  });
});

describe("report helpers", () => {
  it("counts every class and says when the cut-over may go on and when it is verified", () => {
    const counts = migrationClassCounts(["matched", "lax_only", "matched"]);
    expect(Object.keys(counts)).toEqual([...MIGRATION_CLASSES]);
    expect(counts).toMatchObject({ matched: 2, lax_only: 1, blocked: 0 });
    expect(migrationIsSettled(["matched_fill", "zoho_only", "lax_only"])).toBe(true);
    expect(migrationIsSettled(["matched", "ambiguous"])).toBe(false);
    expect(migrationIsVerified(["matched", "zoho_only"])).toBe(true);
    expect(migrationIsVerified(["matched", "matched_fill"])).toBe(false);
  });

  it("writes Zoho dates as the London calendar day", () => {
    expect(zohoDateOf(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
    expect(zohoDateOf(new Date("2026-12-31T23:30:00Z"))).toBe("2026-12-31");
  });
});

describe("MIGRATION_BLOCK_ACTIONS", () => {
  it("tells staff what to do for every block, frames_not_coded included", () => {
    for (const block of MIGRATION_BLOCKS) expect(MIGRATION_BLOCK_ACTIONS[block]).toMatch(/\w/);
    expect(MIGRATION_BLOCK_ACTIONS.frames_not_coded).toMatch(/frame code/);
  });
});

describe("liveRunWriteBack (the live sync's write-back, PR 3b)", () => {
  const ids = { printGroupId: GROUP, runRef: MAIN_REF };
  const applied = { laxSyncState: "Applied", laxSyncIssue: null };

  it("writes nothing when Zoho already shows LAX's codes, limits and Applied", () => {
    expect(
      liveRunWriteBack({
        lax: laxRun(),
        zoho: { ...zohoRun(), ...applied },
        ids,
        syncState: "Applied",
        syncIssue: "",
      }),
    ).toBeNull();
  });

  it("writes only the LAX-owned fields that differ, and the sync state", () => {
    const write = liveRunWriteBack({
      lax: laxRun({
        limits: {
          firstSaleAt: new Date("2026-03-01T10:00:00Z"),
          highestNumber: 7,
          allocated: { COL: 3, ART: 2, LAX: 2 },
        },
      }),
      zoho: { ...zohoRun(), laxSyncState: "Waiting for LAX", laxSyncIssue: null },
      ids,
      syncState: "Applied",
      syncIssue: "",
    });
    expect(write).toEqual({
      LAX_Highest_Number_Allocated: 7,
      LAX_Allocated_COL: 3,
      LAX_Allocated_ART: 2,
      LAX_Sync_State: "Applied",
    });
  });

  it("writes Print_Group_ID and LAX_Run_Ref once, never over a value Zoho already holds", () => {
    const first = liveRunWriteBack({
      lax: laxRun(),
      zoho: { ...zohoRun({ printGroupId: null, runRef: null }), ...applied },
      ids,
      syncState: "Applied",
      syncIssue: "",
    });
    expect(first).toEqual({ Print_Group_ID: GROUP, LAX_Run_Ref: MAIN_REF });
    const edited = liveRunWriteBack({
      lax: laxRun(),
      zoho: { ...zohoRun({ runRef: `${GROUP}-A3-COT` }), ...applied },
      ids,
      syncState: "Applied",
      syncIssue: "",
    });
    expect(edited).toBeNull();
  });

  it("on a hold writes only the sync state and every reason, nothing applied", () => {
    const write = liveRunWriteBack({
      lax: null,
      zoho: { ...zohoRun({ laxHighestNumberAllocated: 0 }), ...applied },
      ids: null,
      syncState: "Held",
      syncIssue: "Edition size 20 is below the 24 numbers already allocated.",
    });
    expect(write).toEqual({
      LAX_Sync_State: "Held",
      LAX_Sync_Issue: "Edition size 20 is below the 24 numbers already allocated.",
    });
  });

  it("clears the issue once the hold is gone", () => {
    expect(
      liveRunWriteBack({
        lax: laxRun(),
        zoho: { ...zohoRun(), laxSyncState: "Held", laxSyncIssue: "old reason" },
        ids,
        syncState: "Applied",
        syncIssue: "",
      }),
    ).toEqual({ LAX_Sync_State: "Applied", LAX_Sync_Issue: null });
  });
});

describe("runSaleWrite (the order mirror's run facts, PR 3c)", () => {
  it("writes nothing when Zoho already holds LAX's sale fields", () => {
    expect(runSaleWrite(laxRun(), zohoRun())).toBeNull();
  });

  it("writes only the sale fields that differ, as the live write-back would", () => {
    const lax = laxRun({
      limits: {
        firstSaleAt: new Date("2026-03-01T10:00:00Z"),
        highestNumber: 7,
        allocated: { COL: 3, ART: 1, LAX: 3 },
      },
    });
    const write = runSaleWrite(lax, zohoRun());
    expect(write).toEqual({
      LAX_Highest_Number_Allocated: 7,
      LAX_Allocated_COL: 3,
      LAX_Allocated_LAX: 3,
    });
    // The same pairs as the write-back, so the two writers never disagree.
    const writeBack = liveRunWriteBack({
      lax,
      zoho: { ...zohoRun(), laxSyncState: "Applied", laxSyncIssue: null },
      ids: { printGroupId: GROUP, runRef: MAIN_REF },
      syncState: "Applied",
      syncIssue: "",
    });
    expect(writeBack).toEqual(write);
    for (const field of Object.keys(write ?? {})) {
      expect(RUN_SALE_FIELDS as readonly string[]).toContain(field);
    }
  });

  it("writes the first sale on the London day and clears it when every sale was refunded", () => {
    const first = runSaleWrite(
      laxRun({
        limits: {
          firstSaleAt: new Date("2026-06-30T23:30:00Z"),
          highestNumber: 1,
          allocated: { COL: 1, ART: 0, LAX: 0 },
        },
      }),
      zohoRun({
        laxFirstSale: null,
        laxHighestNumberAllocated: 0,
        laxAllocatedCol: 0,
        laxAllocatedArt: 0,
        laxAllocatedLax: 0,
      }),
    );
    expect(first).toEqual({
      LAX_First_Sale: "2026-07-01",
      LAX_Highest_Number_Allocated: 1,
      LAX_Allocated_COL: 1,
    });
    const refunded = runSaleWrite(
      laxRun({
        limits: { firstSaleAt: null, highestNumber: 0, allocated: { COL: 0, ART: 0, LAX: 0 } },
      }),
      zohoRun({ laxFirstSale: "2026-07-01", laxHighestNumberAllocated: 1, laxAllocatedCol: 1 }),
    );
    expect(refunded).toEqual({
      LAX_First_Sale: null,
      LAX_Highest_Number_Allocated: 0,
      LAX_Allocated_COL: 0,
      LAX_Allocated_ART: 0,
      LAX_Allocated_LAX: 0,
    });
  });

  it("leaves an open run's numbered fields alone (rule 6)", () => {
    const open = laxRun({
      edition: { type: "open", ratio: { collector: 10, artist: 10, lax: 4 } },
      limits: {
        firstSaleAt: new Date("2026-03-01T10:00:00Z"),
        highestNumber: 0,
        allocated: { COL: 0, ART: 4, LAX: 9 },
      },
    });
    expect(
      runSaleWrite(
        open,
        zohoRun({
          laxHighestNumberAllocated: null,
          laxAllocatedCol: null,
          laxAllocatedArt: null,
          laxAllocatedLax: null,
        }),
      ),
    ).toBeNull();
  });
});
