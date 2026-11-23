import { GROUP_MIRROR_EVENT_TYPES, GROUP_MIRROR_SKIP } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CrmSyncResult } from "../../../crm/crm-sync-result.js";
import { CatalogueMigrationService } from "./catalogue-migration-service.js";
import { CatalogueRevertService, restorationsOf } from "./catalogue-revert-service.js";
import { CrmCatalogueMigrationZoho } from "./crm-catalogue-migration-zoho.js";
import { FakeZohoCrm } from "./fake-zoho-crm.fixture.js";
import type { CatalogueMigrationZoho, MigrationLaxRunFacts } from "./migration-ports.js";
import {
  InMemoryCutoverLock,
  InMemoryMigrationReport,
  laxRunFacts,
  runningSystem,
} from "./migration-test-support.fixture.js";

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

function setup(options: { zoho?: (zoho: CatalogueMigrationZoho) => CatalogueMigrationZoho } = {}) {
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
  // The running worker reports its print group mirror in the cut-over's shadow.
  const system = runningSystem("shadow");
  const lock = new InMemoryCutoverLock();
  const crm = new CrmCatalogueMigrationZoho(zohoCrm);
  const service = new CatalogueMigrationService({
    lax: { runs: async () => runs, soldSkus: async (id) => sold[id] ?? [] },
    zoho: options.zoho ? options.zoho(crm) : crm,
    register,
    report,
    deliveries,
    lock,
    guard: system.guard,
    log,
    now: ticking(),
  });
  return { zohoCrm, ids, runs, register, report, deliveries, service, system, lock };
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

  it("refuses to apply, writing nothing, while the running group mirror still writes to Zoho", async () => {
    const { zohoCrm, register, deliveries, service, system } = setup();
    system.state.mode = "live";
    const summary = await service.apply();
    expect(summary.status).toBe("refused");
    expect(summary.refusal).toMatch(/not in shadow/);
    expect(zohoCrm.writes).toEqual([]);
    expect(register.issuePrintGroup).not.toHaveBeenCalled();
    expect(deliveries.closeOpenForEventTypes).not.toHaveBeenCalled();
  });

  it("refuses to apply, writing nothing, while any run is not settled", async () => {
    const { zohoCrm, service } = setup();
    // A second record claims run 1 by its group id: ambiguous, staff merge in Zoho first.
    zohoCrm.seed("Print_Products", { id: "7000000005", Print_Group_ID: G1 });
    const summary = await service.apply();
    expect(summary).toMatchObject({ status: "refused", settled: false });
    expect(summary.classes.ambiguous).toBe(1);
    expect(zohoCrm.writes).toEqual([]);
  });

  it("applies: fills, converts the open run, creates runs and ledgers, links, closes superseded deliveries", async () => {
    const { zohoCrm, ids, register, report, deliveries, service } = setup();
    deliveries.closeOpenForEventTypes.mockResolvedValueOnce(2);
    const summary = await service.apply();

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
    await service.apply();
    const written = zohoCrm.writes.length;

    const verify = await service.dryRun();
    expect(verify.verified).toBe(true);
    expect(verify.classes).toMatchObject({ matched: 4, zoho_only: 1 });

    const again = await service.apply();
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
    const first = await service.apply();
    expect(first.status).toBe("failed");
    expect(first.applied?.errors).toBe(1);
    expect(deliveries.closeOpenForEventTypes).not.toHaveBeenCalled();
    const failed = (await report.outcomesOf(first.runId)).find(
      (r) => r.subject === "run:listing-1",
    );
    expect(failed?.error).toMatch(/Print_Products not written/);
    expect(zohoCrm.find("Print_Products", ids.p2)?.Open_Ratio_Artist).toBe(70);

    const second = await service.apply();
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
    const first = await service.apply();
    expect(first.applied?.errors).toBe(2);
    const lines = await report.outcomesOf(first.runId);
    expect(lines.find((l) => l.subject === "run:listing-3c")?.error).toMatch(
      /main run has no Zoho record/,
    );
    expect(zohoCrm.findBy("Print_Products", "LAX_Run_Ref", `${G3}-A3-COT`)).toBeUndefined();

    const second = await service.apply();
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
    // The running worker reports its group mirror live again and its inbound print sync off.
    const revertSystem = runningSystem("live");
    const revert = new CatalogueRevertService({
      report: base.report,
      lock: base.lock,
      guard: revertSystem.guard,
      zoho: new CrmCatalogueMigrationZoho(base.zohoCrm),
      lax: { runs: async () => base.runs },
      groups,
      log,
      now: ticking(),
    });
    return { ...base, groups, revert, revertSystem };
  }

  it("finds only the values the open conversion blanked, with Zoho's value before the first apply", async () => {
    const { service, report } = revertSetup();
    await service.apply();
    await service.apply();
    const restorations = restorationsOf(await report.journalOfCurrentCycle());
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
    await service.apply();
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

  it("refuses to apply until the running group mirror is live again and the print sync is not live", async () => {
    const { revert, zohoCrm, revertSystem } = revertSetup();
    revertSystem.state.mode = "shadow";
    expect((await revert.apply()).status).toBe("refused");
    revertSystem.state.mode = "live";
    revertSystem.state.refusal = "The inbound print sync is live";
    expect((await revert.apply()).status).toBe("refused");
    expect(zohoCrm.writes).toEqual([]);
  });

  it("applies: puts the pre-apply values back, re-mirrors every main run, checks; run again it changes nothing", async () => {
    const { service, zohoCrm, ids, groups, revert } = revertSetup();
    await service.apply();

    const summary = await revert.apply();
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
    const again = await revert.apply();
    expect(again.restorations).toMatchObject({ to_restore: 0, already_restored: 5 });
    expect(zohoCrm.writes).toHaveLength(written);
  });
});

/**
 * Adversarial cases of the cut-over (review of PR 3a): a partial apply, a crash at each point of
 * a write, a lost report, a second cycle, two applies at once, the running system changing
 * mid-apply. The bar: whatever Zoho held before an apply can always be put back, and nothing is
 * overwritten that the apply did not write.
 */
describe("the cut-over under failure", () => {
  beforeEach(() => vi.clearAllMocks());

  function revertOf(
    base: ReturnType<typeof setup>,
    options: {
      deliver?: (artworkId: string) => Promise<CrmSyncResult>;
      zoho?: (zoho: CatalogueMigrationZoho) => CatalogueMigrationZoho;
    } = {},
  ) {
    const system = runningSystem("live");
    const groups = {
      deliver: vi.fn(
        options.deliver ??
          (async (_artworkId: string): Promise<CrmSyncResult> => ({
            outcome: "skipped" as const,
            reason: GROUP_MIRROR_SKIP.alreadyInSync,
          })),
      ),
      preview: vi.fn(async () => ({ planned: true as const, code: "x", wouldWrite: {} })),
    };
    const crm = new CrmCatalogueMigrationZoho(base.zohoCrm);
    const revert = new CatalogueRevertService({
      report: base.report,
      lock: base.lock,
      guard: system.guard,
      zoho: options.zoho ? options.zoho(crm) : crm,
      lax: { runs: async () => base.runs },
      groups,
      log,
      now: ticking(),
    });
    return { revert, system };
  }

  const P2_PRE_APPLY = {
    Total_Edition_Quantity: 40,
    Collector_Allocation: 0,
    Artist_Allocation: 28,
    LAX_Allocation: 12,
  };

  it("apply twice, then again: the later applies write nothing and the verify shows only matched", async () => {
    const base = setup();
    expect((await base.service.apply()).status).toBe("finished");
    const writes = base.zohoCrm.writes.length;
    const second = await base.service.apply();
    expect(second).toMatchObject({
      status: "finished",
      applied: { printRunsWritten: 0, printRunsCreated: 0, ledgersWritten: 0 },
    });
    const verify = await base.service.dryRun();
    expect(verify).toMatchObject({ verified: true, matchedWithLaxRefresh: 0 });
    await base.service.apply();
    expect(base.zohoCrm.writes).toHaveLength(writes);
  });

  it("revert after a partial apply (the open run converted, its ledger refused, then retried) restores the run", async () => {
    const base = setup();
    base.zohoCrm.refuseNextWrite(`group:${G2}`);
    const partial = await base.service.apply();
    expect(partial).toMatchObject({ status: "failed", applied: { errors: 1 } });
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: null,
    });
    expect((await base.service.apply()).status).toBe("finished");

    const restorations = restorationsOf(await base.report.journalOfCurrentCycle());
    expect(
      restorations
        .filter((r) => r.target.kind === "print_run" && r.target.recordId === base.ids.p2)
        .map((r) => [r.field, r.before, r.write])
        .sort(),
    ).toEqual(
      [
        ["Artist_Allocation", 28, "written"],
        ["Collector_Allocation", 0, "written"],
        ["LAX_Allocation", 12, "written"],
        ["Total_Edition_Quantity", 40, "written"],
      ].sort(),
    );
    const { revert } = revertOf(base);
    const summary = await revert.apply();
    expect(summary).toMatchObject({ status: "finished", checkMismatches: 0 });
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject(P2_PRE_APPLY);
    expect(base.zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)).toMatchObject({
      Total_Edition: 40,
    });
  });

  it("the report line cannot be written after the Zoho write: the journal still holds the before values", async () => {
    const base = setup();
    const record = base.report.record.bind(base.report);
    let failed = false;
    base.report.record = async (...args: Parameters<typeof record>) => {
      // The open run's line, after its Print_Products write was sent.
      if (!failed && args[2].some((o) => o.subject === "run:listing-2" && o.detail.applied)) {
        failed = true;
        throw new Error("database connection lost");
      }
      return record(...args);
    };
    await expect(base.service.apply()).rejects.toThrow("database connection lost");
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: null,
    });
    const restorations = restorationsOf(await base.report.journalOfCurrentCycle());
    expect(
      restorations.filter((r) => r.target.kind === "print_run").map((r) => [r.field, r.before]),
    ).toEqual(
      expect.arrayContaining([
        ["Total_Edition_Quantity", 40],
        ["Artist_Allocation", 28],
      ]),
    );
    const { revert } = revertOf(base);
    expect((await revert.apply()).checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject(P2_PRE_APPLY);
  });

  it("a crash after the journal row is committed but before the write is sent: the revert puts nothing over Zoho", async () => {
    const base = setup({
      zoho: (crm) => ({
        ...bound(crm),
        updatePrintRun: async (id, write) => {
          if (id === "7000000002") throw new Error("process killed before the request left");
          return crm.updatePrintRun(id, write);
        },
      }),
    });
    // And the answer cannot be recorded either: the rows stay planned (no answer).
    base.report.journalSettled = async () => {
      throw new Error("database connection lost");
    };
    await base.service.apply();
    const planned = base.report.journal.filter(
      (j) => j.targetRef === base.ids.p2 && j.field === "Total_Edition_Quantity",
    );
    expect(planned).toMatchObject([{ state: "planned", before: 40, planned: null }]);
    // Staff edit the run in Zoho afterwards; the apply never wrote it.
    (base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>).LAX_Allocation =
      12;
    const { revert } = revertOf(base);
    const written = base.zohoCrm.writes.length;
    const summary = await revert.apply();
    expect(summary.restorations.to_restore).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject(P2_PRE_APPLY);
    // Only the ledger the apply did write is put back.
    expect(base.zohoCrm.writes.length - written).toBeLessThanOrEqual(1);
  });

  it("a crash after the write landed but before its answer was recorded: the revert reads Zoho and restores", async () => {
    const base = setup({
      zoho: (crm) => ({
        ...bound(crm),
        updatePrintRun: async (id, write) => {
          await crm.updatePrintRun(id, write);
          if (id === "7000000002") throw new Error("connection reset after the write was sent");
        },
      }),
    });
    base.report.journalSettled = async () => {
      throw new Error("database connection lost");
    };
    await base.service.apply();
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: null,
    });
    const { revert } = revertOf(base);
    const summary = await revert.apply();
    expect(summary.restorations.to_restore).toBeGreaterThanOrEqual(4);
    expect(summary.checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject(P2_PRE_APPLY);
  });

  it("a write Zoho refused is never put back over a later Zoho edit", async () => {
    const base = setup();
    base.zohoCrm.refuseNextWrite(base.ids.p2);
    await base.service.apply();
    // Staff change the run in Zoho; the apply's write had failed, so this is Zoho's own value.
    (base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>).LAX_Allocation =
      13;
    const { revert } = revertOf(base);
    const summary = await revert.apply();
    expect(summary.restorations.never_written).toBe(1);
    expect(summary.checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({ LAX_Allocation: 13 });
  });

  it("a refused write, then a Zoho edit, then a retry that lands: the revert restores the value from before the retry", async () => {
    const base = setup();
    base.zohoCrm.refuseNextWrite(base.ids.p2);
    await base.service.apply();
    // Before the retry, Zoho's count moves (the freeze not yet in place for this field).
    (
      base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>
    ).Total_Edition_Quantity = 41;
    expect((await base.service.apply()).status).toBe("finished");
    const restoration = restorationsOf(await base.report.journalOfCurrentCycle()).find(
      (r) => r.target.kind === "print_run" && r.field === "Total_Edition_Quantity",
    );
    expect(restoration).toMatchObject({ before: 41, write: "written" });
    const { revert } = revertOf(base);
    expect((await revert.apply()).checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: 41,
    });
  });

  it("a process that died mid-apply leaves its run running; the next apply marks it failed and finishes", async () => {
    const base = setup();
    const finishRun = base.report.finishRun.bind(base.report);
    const record = base.report.record.bind(base.report);
    let dead = true;
    // The process dies after the first run's writes: nothing after it reaches the database.
    base.report.record = async (...args: Parameters<typeof record>) => {
      if (dead && args[2].some((o) => o.detail.applied)) throw new Error("killed");
      return record(...args);
    };
    base.report.finishRun = async (...args: Parameters<typeof finishRun>) => {
      if (dead) throw new Error("killed");
      return finishRun(...args);
    };
    await expect(base.service.apply()).rejects.toThrow("killed");
    const [crashed] = [...base.report.runs.values()].filter((r) => r.step === "migrate_apply");
    expect(crashed?.status).toBe("running");
    dead = false;
    const next = await base.service.apply();
    expect(next.status).toBe("finished");
    expect(base.report.runs.get(crashed?.runId ?? "")?.status).toBe("failed");
    // The two applies form one cycle: the revert restores the values from before the first.
    const { revert } = revertOf(base);
    expect((await revert.apply()).checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject(P2_PRE_APPLY);
  });

  it("refuses an apply, writing nothing, while another apply or a revert apply holds the lock", async () => {
    const base = setup();
    const { revert } = revertOf(base);
    const inner = await base.lock.tryWithLock(async () => ({
      apply: await base.service.apply(),
      revert: await revert.apply(),
    }));
    expect(inner.acquired).toBe(true);
    if (!inner.acquired) return;
    expect(inner.value.apply).toMatchObject({ status: "refused" });
    expect(inner.value.apply.refusal).toMatch(/Another apply or revert apply/);
    expect(inner.value.revert).toMatchObject({ status: "refused" });
    expect(base.zohoCrm.writes).toEqual([]);
    // Two applies started together: one runs, the other is refused.
    const both = await Promise.all([base.service.apply(), base.service.apply()]);
    expect(both.map((s) => s.status).sort()).toEqual(["finished", "refused"]);
  });

  it("stops part-way, writing nothing more, when the running worker leaves the shadow mid-apply", async () => {
    const base = setup();
    let checks = 0;
    const guard = base.system.guard;
    const original = base.system.state;
    // The second run's check finds the worker restarted with the group mirror live.
    const service = new CatalogueMigrationService({
      lax: { runs: async () => base.runs, soldSkus: async () => [] },
      zoho: new CrmCatalogueMigrationZoho(base.zohoCrm),
      register: base.register,
      report: base.report,
      deliveries: base.deliveries,
      lock: base.lock,
      guard: async (step) => {
        checks += 1;
        if (checks > 2) original.mode = "live";
        return guard(step);
      },
      log,
      now: ticking(),
    });
    const summary = await service.apply();
    expect(summary.status).toBe("failed");
    expect(summary.refusal).toMatch(/Stopped part-way: group mirror not in shadow/);
    expect(summary.applied?.printRunsWritten).toBe(1);
    expect(base.deliveries.closeOpenForEventTypes).not.toHaveBeenCalled();
  });

  it("a second cycle restores the values from before its own apply, not the first cycle's", async () => {
    const base = setup();
    await base.service.apply();
    const { revert } = revertOf(base);
    expect((await revert.apply()).checkMismatches).toBe(0);
    const again = await revert.apply();
    expect(again.restorations.already_restored).toBeGreaterThan(0);
    // LAX's re-mirror moved the count before the next apply.
    (
      base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>
    ).Total_Edition_Quantity = 41;
    await base.service.apply();
    const r3 = await revert.apply();
    expect(r3.checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: 41,
    });
  });

  it("a revert that put everything back but ended failed (a re-mirror refused) closes the cycle: the next cycle restores its own values", async () => {
    const base = setup();
    await base.service.apply();
    let refuseOnce = true;
    const { revert } = revertOf(base, {
      deliver: async (artworkId) => {
        if (refuseOnce && artworkId === "listing-3") {
          refuseOnce = false;
          return { outcome: "fatal", error: new Error("Zoho refused") };
        }
        return { outcome: "skipped", reason: GROUP_MIRROR_SKIP.alreadyInSync };
      },
    });
    const r1 = await revert.apply();
    expect(r1.status).toBe("failed");
    expect(r1.restoreErrors).toBe(0);
    expect(r1.remirror.failed).toBe(1);
    expect([...base.report.runs.values()].at(-1)?.summary).toMatchObject({ restoreErrors: 0 });
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject(P2_PRE_APPLY);
    // LAX's re-mirror moved the count before the next apply.
    (
      base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>
    ).Total_Edition_Quantity = 41;
    expect((await base.service.apply()).status).toBe("finished");
    const r2 = await revert.apply();
    expect(r2.status).toBe("finished");
    expect(r2.checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      ...P2_PRE_APPLY,
      Total_Edition_Quantity: 41,
    });
  });

  it("a revert whose put-back write failed keeps the cycle open: a new apply is refused until the revert is run again and finishes", async () => {
    const base = setup();
    await base.service.apply();
    let failOnce = true;
    const { revert, system } = revertOf(base, {
      zoho: (crm) => {
        const zoho = bound(crm);
        return {
          ...zoho,
          updatePrintRun: async (id, write) => {
            if (failOnce && id === base.ids.p2) {
              failOnce = false;
              throw new Error("Zoho timed out");
            }
            return zoho.updatePrintRun(id, write);
          },
        };
      },
    });
    const r1 = await revert.apply();
    expect(r1.status).toBe("failed");
    expect(r1.restoreErrors).toBe(1);

    // A new apply now would start a cycle on top of an unfinished revert: refused, nothing written.
    const writes = base.zohoCrm.writes.length;
    const journal = base.report.journal.length;
    const refused = await base.service.apply();
    expect(refused.status).toBe("refused");
    expect(refused.refusal).toMatch(
      /revert apply .* did not put everything back \(1 restore error/,
    );
    expect(refused.refusal).toMatch(/zoho:catalogue-master-revert --apply again/);
    expect(base.zohoCrm.writes.length).toBe(writes);
    expect(base.report.journal.length).toBe(journal);

    // A revert refused by the guard does not count as having run: the apply is still refused.
    system.state.refusal = "group mirror not live";
    expect((await revert.apply()).status).toBe("refused");
    expect((await base.service.apply()).status).toBe("refused");
    system.state.refusal = null;

    // Run again, the revert finishes; the values from before the apply are back, and the apply runs.
    const r2 = await revert.apply();
    expect(r2.status).toBe("finished");
    expect(r2.restoreErrors).toBe(0);
    expect(r2.checkMismatches).toBe(0);
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject(P2_PRE_APPLY);
    expect((await base.service.apply()).status).toBe("finished");
  });

  it("settles in one apply a lax_only open main run whose ledger Zoho already holds", async () => {
    const base = setup();
    const records = (
      base.zohoCrm as unknown as { records: Record<string, Record<string, unknown>[]> }
    ).records;
    records.Print_Products = (records.Print_Products ?? []).filter((r) => r.id !== base.ids.p2);
    (base.runs[1] as MigrationLaxRunFacts).registerZohoId = null;
    expect((await base.service.apply()).status).toBe("finished");
    expect(base.zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)).toMatchObject({
      Total_Edition: null,
    });
    expect((await base.service.dryRun()).verified).toBe(true);
    // The orphan ledger's size was journalled, so a revert puts it back.
    const ledger = restorationsOf(await base.report.journalOfCurrentCycle()).find(
      (r) => r.target.kind === "ledger" && r.field === "Total_Edition",
    );
    expect(ledger).toMatchObject({ before: 40, write: "written" });
  });

  it("reports a matched run that still carries a LAX-owned write, and keeps the verify false until it is written", async () => {
    const base = setup();
    await base.service.apply();
    // A sale during the freeze moves run 1's limits.
    (base.runs[0] as MigrationLaxRunFacts).limits = {
      firstSaleAt: new Date("2026-03-01T10:00:00Z"),
      highestNumber: 4,
      allocated: { COL: 2, ART: 1, LAX: 1 },
    };
    const verify = await base.service.dryRun();
    expect(verify).toMatchObject({ verified: false, matchedWithLaxRefresh: 1 });
    expect(verify.classes.matched).toBeGreaterThan(0);
    const line = (await base.report.outcomesOf(verify.runId)).find(
      (o) => o.subject === "run:listing-1",
    );
    expect(line).toMatchObject({ class: "matched", detail: { laxRefresh: true } });
    await base.service.apply();
    expect(await base.service.dryRun()).toMatchObject({ verified: true, matchedWithLaxRefresh: 0 });
  });
});

/** The Zoho port with its methods bound, so a test can replace one. */
function bound(zoho: CatalogueMigrationZoho): CatalogueMigrationZoho {
  return {
    printRuns: () => zoho.printRuns(),
    ledgers: () => zoho.ledgers(),
    skus: () => zoho.skus(),
    printRun: (id) => zoho.printRun(id),
    ledgerByKey: (key) => zoho.ledgerByKey(key),
    updatePrintRun: (id, write) => zoho.updatePrintRun(id, write),
    upsertPrintRun: (write, key) => zoho.upsertPrintRun(write, key),
    upsertLedger: (write) => zoho.upsertLedger(write),
  };
}
