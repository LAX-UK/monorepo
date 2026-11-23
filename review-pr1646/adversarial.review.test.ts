import { GROUP_MIRROR_SKIP } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupMirrorWritesToZoho } from "../../../../container/create-zoho-catalogue-migration.js";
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

function revertOf(base: ReturnType<typeof setup>) {
  const groups = {
    deliver: vi.fn(async (_artworkId: string) => ({
      outcome: "skipped" as const,
      reason: GROUP_MIRROR_SKIP.alreadyInSync,
    })),
    preview: vi.fn(async () => ({ planned: true as const, code: "x", wouldWrite: {} })),
  };
  return new CatalogueRevertService({
    report: base.report,
    zoho: new CrmCatalogueMigrationZoho(base.zohoCrm),
    lax: { runs: async () => base.runs },
    groups,
    log,
    now: ticking(),
  });
}

describe("review: adversarial", () => {
  beforeEach(() => vi.clearAllMocks());

  it("A1: apply twice, the second apply writes nothing and verify shows only matched", async () => {
    const base = setup();
    const first = await base.service.apply({ groupMirrorWrites: false });
    expect(first.status).toBe("finished");
    const writes = base.zohoCrm.writes.length;
    const second = await base.service.apply({ groupMirrorWrites: false });
    expect(second.status).toBe("finished");
    expect(base.zohoCrm.writes.length).toBe(writes);
    expect(second.applied).toMatchObject({
      printRunsWritten: 0,
      printRunsCreated: 0,
      ledgersWritten: 0,
      registerRowsLinked: 0,
    });
    const verify = await base.service.dryRun();
    expect(verify.verified).toBe(true);
    const third = await base.service.apply({ groupMirrorWrites: false });
    expect(base.zohoCrm.writes.length).toBe(writes);
    expect(third.status).toBe("finished");
  });

  it("A2: revert after a partial apply (open run converted, its ledger refused) still restores the run's numbered fields", async () => {
    const base = setup();
    base.zohoCrm.refuseNextWrite(`group:${G2}`);
    const partial = await base.service.apply({ groupMirrorWrites: false });
    expect(partial.status).toBe("failed");
    // The run's numbered fields were blanked in Zoho by the partial apply.
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: null,
    });
    // The retry apply finishes the ledger.
    const retry = await base.service.apply({ groupMirrorWrites: false });
    expect(retry.status).toBe("finished");
    const restorations = restorationsOf(await base.report.outcomesOfStep("migrate_apply"));
    const fields = restorations
      .filter((r) => r.target.kind === "print_run" && r.target.recordId === base.ids.p2)
      .map((r) => [r.field, r.before]);
    // Expected: the pre-apply values 40 / 0 / 28 / 12 are known to the revert.
    expect(fields).toEqual(
      expect.arrayContaining([
        ["Total_Edition_Quantity", 40],
        ["Collector_Allocation", 0],
        ["Artist_Allocation", 28],
        ["LAX_Allocation", 12],
      ]),
    );
    const revert = revertOf(base);
    const summary = await revert.apply({ groupMirrorLive: true, catalogueLive: false });
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: 40,
    });
    expect(summary.checkMismatches).toBe(0);
  });

  it("A3: the report write fails after the Zoho writes: the before values must not be lost", async () => {
    const base = setup();
    const record = base.report.record.bind(base.report);
    let failed = false;
    base.report.record = async (...args: Parameters<typeof record>) => {
      if (args[1] === "migrate_apply" && !failed) {
        failed = true;
        throw new Error("database connection lost");
      }
      return record(...args);
    };
    await expect(base.service.apply({ groupMirrorWrites: false })).rejects.toThrow();
    // Zoho was written (open run converted)...
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: null,
    });
    // ...so its before values must be somewhere the revert reads.
    const restorations = restorationsOf(await base.report.outcomesOfStep("migrate_apply"));
    expect(restorations.length).toBeGreaterThan(0);
  });

  it("A4: records changed in Zoho between the dry run and the apply are re-planned, not overwritten", async () => {
    const base = setup();
    const dry = await base.service.dryRun();
    expect(dry.settled).toBe(true);
    // A Zoho user (freeze not in place) sets a different paper on the numbered run.
    const p1 = base.zohoCrm.find("Print_Products", base.ids.p1) as Record<string, unknown>;
    p1.Print_Paper = "HAH";
    const writes = base.zohoCrm.writes.length;
    const apply = await base.service.apply({ groupMirrorWrites: false });
    expect(apply.status).toBe("refused");
    expect(apply.classes.matched_differs).toBe(1);
    expect(base.zohoCrm.writes.length).toBe(writes);
  });

  it("A5: records changed in LAX between the dry run and the apply (a new run) are classified afresh", async () => {
    const base = setup();
    await base.service.dryRun();
    base.runs.push(
      laxRunFacts({
        artworkId: "listing-4",
        title: "New",
        original: { zohoProductId: "5000000004", stockCode: "LAX-ORI-AB-CDE-25-0002" },
        originalRegisterId: "reg-4",
        proofs: { AP: null, PP: null, HC: null, BAT: null },
      }),
    );
    const apply = await base.service.apply({ groupMirrorWrites: false });
    expect(apply.status).toBe("finished");
    expect(apply.classes.lax_only).toBe(3);
  });

  it("A6: the apply guard reads only the script's own environment (default env passes it)", () => {
    // A script started without the worker's fulfilment env: the guard believes nothing writes.
    expect(
      groupMirrorWritesToZoho({
        ZOHO_FULFILMENT_MIRROR_MODE: "off",
        ZOHO_PRINT_GROUP_MIRROR_MODE: "follow",
      }),
    ).toBe(false);
  });

  it("A7: revert twice is idempotent and a second migrate cycle keeps restoring the latest pre-apply values", async () => {
    const base = setup();
    await base.service.apply({ groupMirrorWrites: false });
    const revert = revertOf(base);
    const r1 = await revert.apply({ groupMirrorLive: true, catalogueLive: false });
    expect(r1.checkMismatches).toBe(0);
    const w = base.zohoCrm.writes.length;
    const r2 = await revert.apply({ groupMirrorLive: true, catalogueLive: false });
    expect(base.zohoCrm.writes.length).toBe(w);
    expect(r2.restorations.already_restored).toBeGreaterThan(0);
    // Second cycle: LAX's re-mirror (simulated) changes the counts to 41 before the next apply.
    const p2 = base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>;
    p2.Total_Edition_Quantity = 41;
    await base.service.apply({ groupMirrorWrites: false });
    const r3 = await revert.apply({ groupMirrorLive: true, catalogueLive: false });
    expect(base.zohoCrm.find("Print_Products", base.ids.p2)).toMatchObject({
      Total_Edition_Quantity: 41,
    });
    expect(r3.checkMismatches).toBe(0);
  });
  it("A8: a lax_only open main run whose ledger already exists is settled by one apply", async () => {
    const base = setup();
    // The open run's Print_Products record is gone from Zoho (deleted); its ledger (Total_Edition 40) stays.
    const records = (
      base.zohoCrm as unknown as { records: Record<string, Record<string, unknown>[]> }
    ).records;
    records.Print_Products = (records.Print_Products ?? []).filter((r) => r.id !== base.ids.p2);
    (base.runs[1] as MigrationLaxRunFacts).registerZohoId = null;
    const first = await base.service.apply({ groupMirrorWrites: false });
    expect(first.status).toBe("finished");
    expect(base.zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)).toMatchObject({
      Total_Edition: null,
    });
    const verify = await base.service.dryRun();
    expect(verify.verified).toBe(true);
  });
});
