import { GROUP_MIRROR_EVENT_TYPES, GROUP_MIRROR_SKIP } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogueMigrationService } from "./catalogue-migration-service.js";
import { CatalogueRevertService, restorationsOf } from "./catalogue-revert-service.js";
import { CrmCatalogueMigrationZoho } from "./crm-catalogue-migration-zoho.js";
import { FakeZohoCrm } from "./fake-zoho-crm.fixture.js";
import type { MigrationLaxRunFacts } from "./migration-ports.js";
import { InMemoryMigrationReport, laxRunFacts } from "./migration-test-support.fixture.js";

const NOW = new Date("2026-11-23T10:00:00.000Z");
/** A clock a second ahead on each read, so each run of a script gets its own run id. */
function ticking() {
  let at = NOW.getTime();
  return () => {
    at += 1000;
    return new Date(at);
  };
}
const log = { info: vi.fn(), warn: vi.fn() };

const G1 = "LAX-PRT-MP-GAC-26-0037";
const G2 = "LAX-PRT-MP-GAC-26-0038";
const G3 = "LAX-PRT-AB-CDE-25-0001";

/** The runs of the scenario: a numbered main, an open main and its companion, and a new main. */
function scenarioRuns(): MigrationLaxRunFacts[] {
  return [
    laxRunFacts({
      artworkId: "listing-1",
      original: { zohoProductId: "5000000001", stockCode: "LAX-ORI-MP-GAC-26-0037" },
      originalRegisterId: "reg-1",
      limits: {
        firstSaleAt: new Date("2026-03-01T10:00:00Z"),
        highestNumber: 3,
        allocated: { COL: 1, ART: 1, LAX: 1 },
      },
      actuals: { collector: 1, artist: 1, lax: 1, heldForCollector: 0 },
    }),
    laxRunFacts({
      artworkId: "listing-2",
      title: "Low tide",
      original: { zohoProductId: "5000000002", stockCode: "LAX-ORI-MP-GAC-26-0038" },
      originalRegisterId: "reg-2",
      edition: { type: "open", ratio: { collector: 0, artist: 70, lax: 30 } },
      proofs: { AP: null, PP: null, HC: null, BAT: null },
      actuals: { collector: 0, artist: 3, lax: 1, heldForCollector: 0 },
    }),
    laxRunFacts({
      artworkId: "listing-2c",
      title: "Low tide (A3)",
      role: "companion",
      mainArtworkId: "listing-2",
      original: { zohoProductId: "5000000002", stockCode: "LAX-ORI-MP-GAC-26-0038" },
      originalRegisterId: "reg-2",
      size: "A3",
      paper: "HAH",
      edition: { type: "open", ratio: { collector: 10, artist: 10, lax: 4 } },
      proofs: { AP: null, PP: null, HC: null, BAT: null },
    }),
    laxRunFacts({
      artworkId: "listing-3",
      title: "Field",
      original: { zohoProductId: "5000000003", stockCode: "LAX-ORI-AB-CDE-25-0001" },
      originalRegisterId: "reg-3",
      proofs: { AP: null, PP: null, HC: null, BAT: null },
    }),
  ];
}

/** Zoho as the pre-design mirror left it: main groups only, counts in the open run's plan. */
function seedZoho(zoho: FakeZohoCrm) {
  const p1 = zoho.seed("Print_Products", {
    id: "7000000001",
    Name: "Harbour at dusk",
    Print_Group_ID: G1,
    Edition_Type: "Numbered",
    Total_Edition_Quantity: 24,
    Collector_Allocation: 10,
    Artist_Allocation: 10,
    LAX_Allocation: 4,
    Linked_Original_Artwork: { id: "5000000001" },
  });
  zoho.seed("Edition_Ledgers", {
    LAX_Mirror_Key: `group:${G1}`,
    Linked_Print_Product_Group: { id: p1 },
    Total_Edition: 24,
    Assigned_To_Client: 1,
    Assigned_To_Artist: 1,
    Assigned_To_LAX: 1,
    Print_Sold: 3,
  });
  const p2 = zoho.seed("Print_Products", {
    id: "7000000002",
    Name: "Low tide",
    Print_Group_ID: G2,
    Edition_Type: "Open",
    Total_Edition_Quantity: 40,
    Collector_Allocation: 0,
    Artist_Allocation: 28,
    LAX_Allocation: 12,
    Linked_Original_Artwork: { id: "5000000002" },
  });
  zoho.seed("Edition_Ledgers", {
    LAX_Mirror_Key: `group:${G2}`,
    Linked_Print_Product_Group: { id: p2 },
    Total_Edition: 40,
    Assigned_To_Client: 0,
    Assigned_To_Artist: 3,
    Assigned_To_LAX: 1,
    Print_Sold: 4,
  });
  // A record staff made by hand, no LAX run; a ledger of a group LAX does not have.
  zoho.seed("Print_Products", { id: "7000000009", Name: "Unlisted", Run_Role: "Main" });
  zoho.seed("Edition_Ledgers", { LAX_Mirror_Key: "group:LAX-PRT-ZZ-ZZZ-20-0001" });
  // SKUs: one recorded twice, one in a frame the run does not offer.
  zoho.seed("Print_SKUs", { SKU: `${G1}-A2-COT-UNF-COL`, Linked_Print_Product_Group: { id: p1 } });
  zoho.seed("Print_SKUs", { SKU: `${G1}-A2-COT-UNF-COL`, Linked_Print_Product_Group: { id: p1 } });
  zoho.seed("Print_SKUs", { SKU: `${G1}-A2-COT-FRN-ART`, Linked_Print_Product_Group: { id: p1 } });
  return { p1, p2 };
}

/** The register: issuing a print group links the run, as the real repository does. */
function fakeRegister(runs: MigrationLaxRunFacts[]) {
  const issued: { originalId: string; zohoProductId: string }[] = [];
  return {
    issued,
    issuePrintGroup: vi.fn(async (originalId: string, entry: { zohoProductId: string }) => {
      const run = runs.find((r) => r.originalRegisterId === originalId && r.role === "main");
      if (run?.registerZohoId) {
        return { ok: false as const, reason: "print_group_exists" as const, message: "exists" };
      }
      if (run) run.registerZohoId = entry.zohoProductId;
      issued.push({ originalId, zohoProductId: entry.zohoProductId });
      // biome-ignore lint/suspicious/noExplicitAny: the entry shape is not read by the service
      return { ok: true as const, entry: {} as any };
    }),
  };
}

function setup() {
  const zohoCrm = new FakeZohoCrm();
  const ids = seedZoho(zohoCrm);
  const runs = scenarioRuns();
  // Main runs 1 and 2 already have their register rows (the old mirror made them).
  (runs[0] as MigrationLaxRunFacts).registerZohoId = ids.p1;
  (runs[1] as MigrationLaxRunFacts).registerZohoId = ids.p2;
  const register = fakeRegister(runs);
  const report = new InMemoryMigrationReport();
  const deliveries = {
    closeOpenForEventTypes: vi.fn(async () => 0),
    countOpenForEventTypes: vi.fn(async () => 2),
  };
  const sold: Record<string, { sku: string }[]> = {
    "listing-1": [{ sku: `${G1}-A2-COT-UNF-COL` }, { sku: `${G1}-A2-COT-FRB-LAX` }],
  };
  const service = new CatalogueMigrationService({
    lax: { runs: async () => runs, soldSkus: async (id) => sold[id] ?? [] },
    zoho: new CrmCatalogueMigrationZoho(zohoCrm),
    register,
    report,
    deliveries,
    log,
    now: ticking(),
  });
  return { zohoCrm, ids, runs, register, report, deliveries, service };
}

describe("CatalogueMigrationService", () => {
  beforeEach(() => vi.clearAllMocks());

  it("dry run: classifies every run, reports what else it found, and writes nothing", async () => {
    const { zohoCrm, register, report, deliveries, service } = setup();
    const summary = await service.dryRun();

    expect(summary).toMatchObject({
      status: "finished",
      settled: true,
      verified: false,
      openGroupDeliveries: 2,
      classes: {
        matched_fill: 1,
        matched_open_convert: 1,
        lax_only: 2,
        zoho_only: 1,
        matched: 0,
        matched_differs: 0,
        ambiguous: 0,
        blocked: 0,
      },
    });
    expect(summary.findings).toMatchObject({
      ledger_orphaned: 1,
      sku_duplicate: 1,
      sku_outside_offer: 1,
      sku_missing_in_zoho: 1,
      open_group_numbered_fields: 1,
      ledger_missing: 2,
    });
    expect(summary.runId).toMatch(/^migrate:dry_run:2026-11-23T/);
    expect(zohoCrm.writes).toEqual([]);
    expect(register.issuePrintGroup).not.toHaveBeenCalled();
    expect(deliveries.closeOpenForEventTypes).not.toHaveBeenCalled();

    const rows = await report.outcomesOf(summary.runId);
    const open = rows.find((r) => r.subject === "run:listing-2");
    expect(open).toMatchObject({ class: "matched_open_convert", code: `${G2}-A2-COT` });
    expect(open?.detail.printRunWrite).toMatchObject({
      Total_Edition_Quantity: null,
      Open_Ratio_Collector: 0,
      Open_Ratio_Artist: 70,
      Open_Ratio_LAX: 30,
    });
    expect(rows.find((r) => r.subject === "zoho:7000000009")).toMatchObject({ class: "zoho_only" });
    expect(rows.find((r) => r.finding === "sku_missing_in_zoho")?.code).toBe(
      `${G1}-A2-COT-FRB-LAX`,
    );
    expect(rows.find((r) => r.finding === "sku_outside_offer")?.detail).toEqual({
      refusal: "frame_not_offered",
    });
    expect(report.runs.get(summary.runId)?.status).toBe("finished");
  });

  it("refuses to apply, writing nothing, while the group mirror still writes to Zoho", async () => {
    const { zohoCrm, register, deliveries, service } = setup();
    const summary = await service.apply({ groupMirrorWrites: true });
    expect(summary.status).toBe("refused");
    expect(summary.refusal).toMatch(/ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run/);
    expect(zohoCrm.writes).toEqual([]);
    expect(register.issuePrintGroup).not.toHaveBeenCalled();
    expect(deliveries.closeOpenForEventTypes).not.toHaveBeenCalled();
  });

  it("refuses to apply, writing nothing, while any run is not settled", async () => {
    const { zohoCrm, service } = setup();
    // A second record claims run 1 by its group id: ambiguous, staff merge in Zoho first.
    zohoCrm.seed("Print_Products", { id: "7000000005", Print_Group_ID: G1 });
    const summary = await service.apply({ groupMirrorWrites: false });
    expect(summary).toMatchObject({ status: "refused", settled: false });
    expect(summary.classes.ambiguous).toBe(1);
    expect(zohoCrm.writes).toEqual([]);
  });

  it("applies: fills, converts the open run, creates runs and ledgers, links, closes superseded deliveries", async () => {
    const { zohoCrm, ids, register, report, deliveries, service } = setup();
    deliveries.closeOpenForEventTypes.mockResolvedValueOnce(2);
    const summary = await service.apply({ groupMirrorWrites: false });

    expect(summary.status).toBe("finished");
    expect(summary.applied).toEqual({
      printRunsWritten: 4,
      printRunsCreated: 2,
      // Run 1's ledger already holds LAX's counts: nothing to write.
      ledgersWritten: 3,
      registerRowsLinked: 1,
      supersededDeliveriesClosed: 2,
      errors: 0,
    });
    // Blanks filled on the numbered run; its plan left alone.
    expect(zohoCrm.find("Print_Products", ids.p1)).toMatchObject({
      Run_Role: "Main",
      Print_Size: "A2",
      Print_Paper: "COT",
      Frames_Offered: ["UNF", "FRB"],
      Base_Price: 450,
      LAX_Run_Ref: `${G1}-A2-COT`,
      LAX_First_Sale: "2026-03-01",
      LAX_Highest_Number_Allocated: 3,
      Total_Edition_Quantity: 24,
    });
    // The open run: counts blanked, the ratio written as parts, nothing re-divided.
    expect(zohoCrm.find("Print_Products", ids.p2)).toMatchObject({
      Total_Edition_Quantity: null,
      Collector_Allocation: null,
      Artist_Allocation: null,
      LAX_Allocation: null,
      Open_Ratio_Collector: 0,
      Open_Ratio_Artist: 70,
      Open_Ratio_LAX: 30,
    });
    expect(zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)).toMatchObject({
      Total_Edition: null,
      Held_For_Collector: 0,
      Assigned_To_Artist: 3,
    });
    // The companion: created, keyed on its run reference, linked to its main run and ledger.
    const companion = zohoCrm.findBy("Print_Products", "LAX_Run_Ref", `${G2}-A3-HAH`);
    expect(companion).toMatchObject({
      Run_Role: "Companion",
      Main_Print_Run: { id: ids.p2 },
      Linked_Original_Artwork: { id: "5000000002" },
      Print_Size: "A3",
      Print_Paper: "HAH",
    });
    expect(companion?.Print_Group_ID).toBeUndefined();
    expect(zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `run:${G2}-A3-HAH`)).toMatchObject({
      Linked_Print_Product_Group: { id: companion?.id },
    });
    // The new main run: created by its group id, its register row linked to the new record.
    const created = zohoCrm.findBy("Print_Products", "Print_Group_ID", G3);
    expect(created).toMatchObject({ Name: "Field", Run_Role: "Main", LAX_Run_Ref: `${G3}-A2-COT` });
    expect(register.issued).toEqual([{ originalId: "reg-3", zohoProductId: created?.id }]);
    expect(zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G3}`)).toMatchObject({
      Linked_Print_Product_Group: { id: created?.id },
      Total_Edition: 24,
    });
    expect(deliveries.closeOpenForEventTypes).toHaveBeenCalledWith(
      expect.objectContaining({
        consumer: "zoho_fulfilment",
        eventTypes: GROUP_MIRROR_EVENT_TYPES,
        reason: GROUP_MIRROR_SKIP.supersededByZohoMaster,
      }),
    );
    // What Zoho held before each write is kept for the revert.
    const open = (await report.outcomesOf(summary.runId)).find(
      (r) => r.subject === "run:listing-2",
    );
    expect(open?.detail.applied).toMatchObject({
      printRunBefore: { Total_Edition_Quantity: 40, Artist_Allocation: 28 },
      ledgerBefore: { Total_Edition: 40 },
    });
  });

  it("is idempotent: after an apply the dry run shows only matched and a second apply writes nothing", async () => {
    const { zohoCrm, register, service } = setup();
    await service.apply({ groupMirrorWrites: false });
    const written = zohoCrm.writes.length;

    const verify = await service.dryRun();
    expect(verify.verified).toBe(true);
    expect(verify.classes).toMatchObject({ matched: 4, zoho_only: 1 });

    const again = await service.apply({ groupMirrorWrites: false });
    expect(again.applied).toMatchObject({
      printRunsWritten: 0,
      printRunsCreated: 0,
      ledgersWritten: 0,
      registerRowsLinked: 0,
      errors: 0,
    });
    expect(zohoCrm.writes).toHaveLength(written);
    expect(register.issued).toHaveLength(1);
  });

  it("records a refused write, goes on with the other runs, and writes it on the next apply", async () => {
    const { zohoCrm, ids, report, deliveries, service } = setup();
    zohoCrm.refuseNextWrite(ids.p1);
    const first = await service.apply({ groupMirrorWrites: false });
    expect(first.status).toBe("failed");
    expect(first.applied?.errors).toBe(1);
    expect(deliveries.closeOpenForEventTypes).not.toHaveBeenCalled();
    const failed = (await report.outcomesOf(first.runId)).find(
      (r) => r.subject === "run:listing-1",
    );
    expect(failed?.error).toMatch(/Print_Products not written/);
    expect(zohoCrm.find("Print_Products", ids.p2)?.Open_Ratio_Artist).toBe(70);

    const second = await service.apply({ groupMirrorWrites: false });
    expect(second).toMatchObject({
      status: "finished",
      applied: { errors: 0, printRunsWritten: 1 },
    });
    expect(zohoCrm.find("Print_Products", ids.p1)?.LAX_Run_Ref).toBe(`${G1}-A2-COT`);
  });
});

describe("CatalogueMigrationService: a companion never goes in without its main run", () => {
  it("leaves a companion for the next apply when its new main run could not be created", async () => {
    const { zohoCrm, runs, report, service } = setup();
    runs.push(
      laxRunFacts({
        artworkId: "listing-3c",
        title: "Field (A3)",
        role: "companion",
        mainArtworkId: "listing-3",
        original: { zohoProductId: "5000000003", stockCode: "LAX-ORI-AB-CDE-25-0001" },
        originalRegisterId: "reg-3",
        size: "A3",
        paper: "COT",
        proofs: { AP: null, PP: null, HC: null, BAT: null },
      }),
    );
    zohoCrm.refuseNextWrite(G3);
    const first = await service.apply({ groupMirrorWrites: false });
    expect(first.applied?.errors).toBe(2);
    const lines = await report.outcomesOf(first.runId);
    expect(lines.find((l) => l.subject === "run:listing-3c")?.error).toMatch(
      /main run has no Zoho record/,
    );
    expect(zohoCrm.findBy("Print_Products", "LAX_Run_Ref", `${G3}-A3-COT`)).toBeUndefined();

    const second = await service.apply({ groupMirrorWrites: false });
    expect(second.applied).toMatchObject({ errors: 0, printRunsCreated: 2 });
    const main = zohoCrm.findBy("Print_Products", "Print_Group_ID", G3);
    expect(zohoCrm.findBy("Print_Products", "LAX_Run_Ref", `${G3}-A3-COT`)).toMatchObject({
      Main_Print_Run: { id: main?.id },
    });
  });
});

describe("CatalogueRevertService (before the flip)", () => {
  function revertSetup() {
    const base = setup();
    const groups = {
      deliver: vi.fn(async (_artworkId: string) => ({
        outcome: "skipped" as const,
        reason: GROUP_MIRROR_SKIP.alreadyInSync,
      })),
      preview: vi.fn(async () => ({
        planned: true as const,
        code: G1,
        wouldWrite: { Total_Edition_Quantity: { lax: 40, zoho: null } },
      })),
    };
    const revert = new CatalogueRevertService({
      report: base.report,
      zoho: new CrmCatalogueMigrationZoho(base.zohoCrm),
      lax: { runs: async () => base.runs },
      groups,
      log,
      now: ticking(),
    });
    return { ...base, groups, revert };
  }

  it("finds only the values the open conversion blanked, with Zoho's value before the first apply", async () => {
    const { service, report } = revertSetup();
    await service.apply({ groupMirrorWrites: false });
    await service.apply({ groupMirrorWrites: false });
    const restorations = restorationsOf(await report.outcomesOfStep("migrate_apply"));
    expect(restorations.map((r) => [r.target.kind, r.field, r.before, r.wrote]).sort()).toEqual(
      [
        ["ledger", "Total_Edition", 40, null],
        ["print_run", "Artist_Allocation", 28, null],
        ["print_run", "Collector_Allocation", 0, null],
        ["print_run", "LAX_Allocation", 12, null],
        ["print_run", "Total_Edition_Quantity", 40, null],
      ].sort(),
    );
  });

  it("dry run lists what it would put back, Zoho edits it would overwrite, and the re-mirror; writes nothing", async () => {
    const { service, zohoCrm, ids, groups, revert } = revertSetup();
    await service.apply({ groupMirrorWrites: false });
    // Staff edited the run in Zoho after the unfreeze.
    (zohoCrm.find("Print_Products", ids.p2) as Record<string, unknown>).Total_Edition_Quantity = 50;
    const written = zohoCrm.writes.length;

    const summary = await revert.dryRun();
    expect(summary).toMatchObject({
      status: "finished",
      restorations: { to_restore: 4, zoho_edited_since_apply: 1, already_restored: 0 },
      remirror: { wouldWrite: 3, wrote: 0 },
    });
    expect(zohoCrm.writes).toHaveLength(written);
    expect(groups.deliver).not.toHaveBeenCalled();
    expect(groups.preview).toHaveBeenCalledTimes(3);
  });

  it("refuses to apply until the group mirror is live again and the print sync is not live", async () => {
    const { revert, zohoCrm } = revertSetup();
    expect((await revert.apply({ groupMirrorLive: false, catalogueLive: false })).status).toBe(
      "refused",
    );
    expect((await revert.apply({ groupMirrorLive: true, catalogueLive: true })).status).toBe(
      "refused",
    );
    expect(zohoCrm.writes).toEqual([]);
  });

  it("applies: puts the pre-apply values back, re-mirrors every main run, checks; run again it changes nothing", async () => {
    const { service, zohoCrm, ids, groups, revert } = revertSetup();
    await service.apply({ groupMirrorWrites: false });

    const summary = await revert.apply({ groupMirrorLive: true, catalogueLive: false });
    expect(summary).toMatchObject({
      status: "finished",
      restorations: { to_restore: 5 },
      remirror: { inSync: 3 },
      checkMismatches: 0,
    });
    expect(zohoCrm.find("Print_Products", ids.p2)).toMatchObject({
      Total_Edition_Quantity: 40,
      Collector_Allocation: 0,
      Artist_Allocation: 28,
      LAX_Allocation: 12,
    });
    expect(zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)?.Total_Edition).toBe(
      40,
    );
    expect(groups.deliver.mock.calls.map(([id]) => id)).toEqual([
      "listing-1",
      "listing-2",
      "listing-3",
    ]);

    const written = zohoCrm.writes.length;
    const again = await revert.apply({ groupMirrorLive: true, catalogueLive: false });
    expect(again.restorations).toMatchObject({ to_restore: 0, already_restored: 5 });
    expect(zohoCrm.writes).toHaveLength(written);
  });
});
