import { GROUP_MIRROR_SKIP } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogueMigrationService } from "./catalogue-migration-service.js";
import { CatalogueRevertService } from "./catalogue-revert-service.js";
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

function setup(
  options: {
    zoho?: (zoho: CatalogueMigrationZoho) => CatalogueMigrationZoho;
    now?: () => Date;
  } = {},
) {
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
    now: options.now ?? ticking(),
  });
  return { zohoCrm, ids, runs, register, report, deliveries, service, system, lock };
}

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

// ---------------------------------------------------------------------------------------------
// Final recheck 2 of PR #1646 at 213bdf4d: the revert-cycle rule (G1 to G10). One clock is shared
// by the apply and the revert, so run start times are strictly ordered as in production.
// ---------------------------------------------------------------------------------------------
const P2_PRE = {
  Total_Edition_Quantity: 40,
  Collector_Allocation: 0,
  Artist_Allocation: 28,
  LAX_Allocation: 12,
};

type Deliver = (id: string) => Promise<unknown>;

function world(
  opts: {
    zoho?: (z: CatalogueMigrationZoho) => CatalogueMigrationZoho;
    revertZoho?: (z: CatalogueMigrationZoho) => CatalogueMigrationZoho;
  } = {},
) {
  const clock = ticking();
  const base = setup({ now: clock, zoho: opts.zoho });
  const system = runningSystem("live");
  const state: { deliver: Deliver | null } = { deliver: null };
  const groups = {
    deliver: vi.fn(async (id: string) =>
      state.deliver
        ? state.deliver(id)
        : { outcome: "skipped" as const, reason: GROUP_MIRROR_SKIP.alreadyInSync },
    ),
    preview: vi.fn(async () => ({ planned: true as const, code: "x", wouldWrite: {} })),
  };
  const crm = new CrmCatalogueMigrationZoho(base.zohoCrm);
  const revert = new CatalogueRevertService({
    report: base.report,
    lock: base.lock,
    guard: system.guard,
    zoho: opts.revertZoho ? opts.revertZoho(bound(crm)) : crm,
    lax: { runs: async () => base.runs },
    // biome-ignore lint/suspicious/noExplicitAny: test double
    groups: groups as any,
    log,
    now: clock,
  });
  const p2 = () => base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>;
  return { ...base, revert, revertSystem: system, groups, state, p2 };
}

/** A revert Zoho port whose put-back of p2 throws while `fail.p2` is above 0. */
function failingPutBack(fail: { p2: number }, p2Id: () => string) {
  return (z: CatalogueMigrationZoho): CatalogueMigrationZoho => ({
    ...z,
    updatePrintRun: async (id, write) => {
      if (fail.p2 > 0 && id === p2Id()) {
        fail.p2 -= 1;
        throw new Error("Zoho timed out");
      }
      return z.updatePrintRun(id, write);
    },
  });
}

describe("final recheck 2: a cycle ends at the last revert that put everything back", () => {
  beforeEach(() => vi.clearAllMocks());

  it("G1 revert with a restore error, apply refused (no writes), clean re-revert, apply, revert: new cycle's 41 restored", async () => {
    const fail = { p2: 1 };
    let p2Id = "";
    const w = world({ revertZoho: failingPutBack(fail, () => p2Id) });
    p2Id = w.ids.p2;
    expect((await w.service.apply()).status).toBe("finished");
    const r1 = await w.revert.apply();
    expect(r1.status).toBe("failed");
    expect(r1.restoreErrors).toBe(1);
    const writes = w.zohoCrm.writes.length;
    const journal = w.report.journal.length;
    const refused = await w.service.apply();
    expect(refused.status).toBe("refused");
    expect(refused.refusal).toMatch(/1 restore error/);
    expect(w.zohoCrm.writes.length).toBe(writes);
    expect(w.report.journal.length).toBe(journal);
    const r2 = await w.revert.apply();
    expect(r2.status).toBe("finished");
    expect(r2.restoreErrors).toBe(0);
    expect(w.p2()).toMatchObject(P2_PRE);
    w.p2().Total_Edition_Quantity = 41;
    expect((await w.service.apply()).status).toBe("finished");
    const r3 = await w.revert.apply();
    expect(r3.status).toBe("finished");
    expect(r3.checkMismatches).toBe(0);
    expect(w.p2()).toMatchObject({ ...P2_PRE, Total_Edition_Quantity: 41 });
  });

  it("G2 the reviewer's F9 with one shared clock: revert failed only in the re-mirror closes the cycle", async () => {
    const w = world();
    await w.service.apply();
    let once = true;
    w.state.deliver = async (id) => {
      if (once && id === "listing-3") {
        once = false;
        return { outcome: "fatal" as const, error: new Error("Zoho refused") };
      }
      return { outcome: "skipped" as const, reason: GROUP_MIRROR_SKIP.alreadyInSync };
    };
    const r1 = await w.revert.apply();
    expect(r1.status).toBe("failed");
    expect(r1.restoreErrors).toBe(0);
    w.p2().Total_Edition_Quantity = 41;
    expect((await w.service.apply()).status).toBe("finished");
    const r2 = await w.revert.apply();
    expect(r2.checkMismatches).toBe(0);
    expect(w.p2().Total_Edition_Quantity).toBe(41);
  });

  it("G3 two clean reverts in a row, then a new cycle: restores the new cycle's values", async () => {
    const w = world();
    await w.service.apply();
    expect((await w.revert.apply()).status).toBe("finished");
    const again = await w.revert.apply();
    expect(again.status).toBe("finished");
    expect(again.restorations.already_restored).toBeGreaterThan(0);
    w.p2().Total_Edition_Quantity = 41;
    expect((await w.service.apply()).status).toBe("finished");
    const r = await w.revert.apply();
    expect(r.checkMismatches).toBe(0);
    expect(w.p2()).toMatchObject({ ...P2_PRE, Total_Edition_Quantity: 41 });
  });

  it("G4 clean revert, then a second revert with a restore error (staff edit to overwrite): the apply is refused again", async () => {
    const fail = { p2: 0 };
    let p2Id = "";
    const w = world({ revertZoho: failingPutBack(fail, () => p2Id) });
    p2Id = w.ids.p2;
    await w.service.apply();
    expect((await w.revert.apply()).status).toBe("finished");
    // The latest revert is the one that counts: a later one with an error reopens nothing but blocks the apply.
    w.p2().Total_Edition_Quantity = null;
    fail.p2 = 1;
    const r2 = await w.revert.apply();
    expect(r2.restoreErrors).toBe(1);
    const refused = await w.service.apply();
    expect(refused.status).toBe("refused");
    // Re-run: it finishes and the apply goes ahead.
    expect((await w.revert.apply()).status).toBe("finished");
    expect((await w.service.apply()).status).toBe("finished");
  });

  it("G5 revert that throws while reading Zoho in step 1 (no restoreErrors recorded): apply refused with the status", async () => {
    let throwRead = false;
    const w = world({
      revertZoho: (z) => ({
        ...z,
        printRun: async (id) => {
          if (throwRead) throw new Error("Zoho read failed");
          return z.printRun(id);
        },
      }),
    });
    await w.service.apply();
    throwRead = true;
    await expect(w.revert.apply()).rejects.toThrow("Zoho read failed");
    const last = [...w.report.runs.values()].at(-1);
    expect(last?.status).toBe("failed");
    expect(last?.summary.restoreErrors).toBeUndefined();
    const refused = await w.service.apply();
    expect(refused.status).toBe("refused");
    expect(refused.refusal).toMatch(/status failed/);
    throwRead = false;
    expect((await w.revert.apply()).status).toBe("finished");
    expect((await w.service.apply()).status).toBe("finished");
  });

  it("G6 restore step clean, then the re-mirror throws: failed with restoreErrors 0, cycle closed, next cycle restores 41", async () => {
    const w = world();
    await w.service.apply();
    w.state.deliver = async () => {
      throw new Error("mirror crashed");
    };
    await expect(w.revert.apply()).rejects.toThrow("mirror crashed");
    const last = [...w.report.runs.values()].at(-1);
    expect(last?.status).toBe("failed");
    expect(last?.summary.restoreErrors).toBe(0);
    expect(w.p2()).toMatchObject(P2_PRE);
    w.state.deliver = null;
    w.p2().Total_Edition_Quantity = 41;
    expect((await w.service.apply()).status).toBe("finished");
    const r = await w.revert.apply();
    expect(r.checkMismatches).toBe(0);
    expect(w.p2().Total_Edition_Quantity).toBe(41);
  });

  it("G7 a revert that died (left running): the next apply marks it failed and is refused", async () => {
    const w = world();
    await w.service.apply();
    await w.report.startRun({
      runId: "revert:apply:dead",
      step: "revert_apply",
      startedAt: new Date("2026-11-23T11:00:00.000Z"),
    });
    const refused = await w.service.apply();
    expect(refused.status).toBe("refused");
    expect(refused.refusal).toMatch(/revert:apply:dead/);
    expect(w.report.runs.get("revert:apply:dead")?.status).toBe("failed");
  });

  it("G8 apply and revert started together: one holds the lock, the other is refused and writes nothing", async () => {
    const w = world();
    await w.service.apply();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    w.state.deliver = async () => {
      await gate;
      return { outcome: "skipped" as const, reason: GROUP_MIRROR_SKIP.alreadyInSync };
    };
    const reverting = w.revert.apply();
    await new Promise((r) => setTimeout(r, 10));
    const writes = w.zohoCrm.writes.length;
    const journal = w.report.journal.length;
    const apply = await w.service.apply();
    expect(apply.status).toBe("refused");
    expect(apply.refusal).toMatch(/Another apply or revert apply/);
    expect(w.zohoCrm.writes.length).toBe(writes);
    expect(w.report.journal.length).toBe(journal);
    release();
    expect((await reverting).status).toBe("finished");
  });

  it("G9 a guard-refused revert after a clean revert changes nothing: the apply runs", async () => {
    const w = world();
    await w.service.apply();
    expect((await w.revert.apply()).status).toBe("finished");
    w.revertSystem.state.refusal = "not live";
    expect((await w.revert.apply()).status).toBe("refused");
    expect((await w.service.apply()).status).toBe("finished");
  });

  it("G10 partial revert (error), then the apply is still refused after a dry-run revert; dry runs do not count", async () => {
    const fail = { p2: 1 };
    let p2Id = "";
    const w = world({ revertZoho: failingPutBack(fail, () => p2Id) });
    p2Id = w.ids.p2;
    await w.service.apply();
    expect((await w.revert.apply()).restoreErrors).toBe(1);
    expect((await w.revert.dryRun()).status).toBe("finished");
    expect((await w.service.apply()).status).toBe("refused");
  });
});
