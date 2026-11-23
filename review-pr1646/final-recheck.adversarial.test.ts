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
// Final recheck of PR #1646 at 821ec03f: the reviewer's own adversarial cases (F1 to F12).
// The setup above is copied from catalogue-migration-service.test.ts.
// ---------------------------------------------------------------------------------------------
import { workerZohoPrintModes } from "../../../../container/cutover-mode-reporter.js";
import { CUTOVER_WORKER_FRESH_MS, cutoverGuardRefusal } from "./cutover-guard.js";

const P2_PRE = {
  Total_Edition_Quantity: 40,
  Collector_Allocation: 0,
  Artist_Allocation: 28,
  LAX_Allocation: 12,
};

function revertFor(
  base: ReturnType<typeof setup>,
  deliver?: (
    id: string,
  ) => Promise<{ outcome: "skipped"; reason: string } | { outcome: "fatal"; error: Error }>,
) {
  const system = runningSystem("live");
  const groups = {
    deliver: vi.fn(
      deliver ??
        (async (_id: string) => ({
          outcome: "skipped" as const,
          reason: GROUP_MIRROR_SKIP.alreadyInSync,
        })),
    ),
    preview: vi.fn(async () => ({ planned: true as const, code: "x", wouldWrite: {} })),
  };
  const revert = new CatalogueRevertService({
    report: base.report,
    lock: base.lock,
    guard: system.guard,
    zoho: new CrmCatalogueMigrationZoho(base.zohoCrm),
    lax: { runs: async () => base.runs },
    // biome-ignore lint/suspicious/noExplicitAny: test double
    groups: groups as any,
    log,
    now: ticking(),
  });
  return { revert, groups, system };
}

function p2(base: ReturnType<typeof setup>) {
  return base.zohoCrm.find("Print_Products", base.ids.p2) as Record<string, unknown>;
}

describe("final recheck: write-ahead ordering", () => {
  beforeEach(() => vi.clearAllMocks());

  it("F1 every Zoho write is preceded by its journal rows, already planned, with the before values", async () => {
    const seen: string[] = [];
    // biome-ignore lint/style/useConst: assigned after the setup that closes over it
    let report!: InMemoryMigrationReport;
    const check = (
      label: string,
      artworkTarget: (j: InMemoryMigrationReport["journal"][number]) => boolean,
    ) => {
      const rows = report.journal.filter(artworkTarget);
      if (rows.length === 0) throw new Error(`no journal row before ${label}`);
      if (!rows.every((r) => r.state === "planned"))
        throw new Error(`journal not planned before ${label}`);
      seen.push(label);
    };
    const base = setup({
      zoho: (crm) => ({
        ...bound(crm),
        updatePrintRun: async (id, write) => {
          check(
            `update:${id}`,
            (j) => j.targetKind === "print_run" && j.targetRef === id && j.settledAt === null,
          );
          return crm.updatePrintRun(id, write);
        },
        upsertPrintRun: async (write, key) => {
          check(
            `create:${String(write[key])}`,
            (j) => j.targetKind === "print_run" && j.targetRef === null && j.settledAt === null,
          );
          return crm.upsertPrintRun(write, key);
        },
        upsertLedger: async (write) => {
          check(
            `ledger:${String(write.LAX_Mirror_Key)}`,
            (j) =>
              j.targetKind === "ledger" &&
              j.targetRef === write.LAX_Mirror_Key &&
              j.settledAt === null,
          );
          return crm.upsertLedger(write);
        },
      }),
    });
    report = base.report;
    const summary = await base.service.apply();
    expect(summary.status).toBe("finished");
    expect(seen.length).toBeGreaterThanOrEqual(5);
    // The open run's before values are what Zoho held.
    const before = Object.fromEntries(
      base.report.journal
        .filter((j) => j.targetRef === base.ids.p2)
        .map((j) => [j.field, j.before]),
    );
    expect(before).toMatchObject(P2_PRE);
  });

  it("F2 crash right after journalPlanned (journal committed, Zoho never called): revert writes nothing for that run", async () => {
    let dead = false;
    const base = setup({
      zoho: (crm) => ({
        ...bound(crm),
        updatePrintRun: async (id, write) => {
          if (dead) throw new Error("process is dead");
          return crm.updatePrintRun(id, write);
        },
        upsertPrintRun: async (w, k) => {
          if (dead) throw new Error("process is dead");
          return crm.upsertPrintRun(w, k);
        },
        upsertLedger: async (w) => {
          if (dead) throw new Error("process is dead");
          return crm.upsertLedger(w);
        },
      }),
    });
    const planned = base.report.journalPlanned.bind(base.report);
    base.report.journalPlanned = async (entries, at) => {
      await planned(entries, at);
      // The process is killed once the open run's journal rows are committed.
      if (entries.some((e) => e.targetRef === base.ids.p2)) {
        dead = true;
        throw new Error("SIGKILL");
      }
    };
    // Nothing reaches the database after the kill either.
    const dbDead = async () => {
      if (dead) throw new Error("process is dead");
    };
    const settled = base.report.journalSettled.bind(base.report);
    base.report.journalSettled = async (...a) => {
      await dbDead();
      return settled(...a);
    };
    const record = base.report.record.bind(base.report);
    base.report.record = async (...a) => {
      await dbDead();
      return record(...a);
    };
    const finishRun = base.report.finishRun.bind(base.report);
    base.report.finishRun = async (...a) => {
      await dbDead();
      return finishRun(...a);
    };
    await expect(base.service.apply()).rejects.toThrow();
    expect(p2(base)).toMatchObject(P2_PRE);
    expect(base.zohoCrm.writes.filter((w) => w.id === base.ids.p2)).toEqual([]);
    expect(
      base.report.journal
        .filter((j) => j.targetRef === base.ids.p2)
        .every((j) => j.state === "planned"),
    ).toBe(true);

    // A new process: the revert (the dead run is still 'running').
    dead = false;
    base.report.journalPlanned = planned;
    base.report.journalSettled = settled;
    base.report.record = record;
    base.report.finishRun = finishRun;
    const { revert } = revertFor(base);
    const writes = base.zohoCrm.writes.length;
    const summary = await revert.apply();
    expect(summary.status).toBe("finished");
    expect(summary.restorations.to_restore).toBe(0);
    expect(summary.checkMismatches).toBe(0);
    expect(base.zohoCrm.writes.slice(writes).filter((w) => w.id === base.ids.p2)).toEqual([]);
    expect(p2(base)).toMatchObject(P2_PRE);
  });

  it("F3 Zoho write lands, settle and the report line fail, process dies: revert restores exact values", async () => {
    const base = setup();
    let dead = false;
    base.report.journalSettled = async () => {
      throw new Error("db gone");
    };
    const record = base.report.record.bind(base.report);
    base.report.record = async (...a) => {
      if (dead || a[2].some((o) => o.subject === "run:listing-2" && o.detail.applied)) {
        dead = true;
        throw new Error("db gone");
      }
      return record(...a);
    };
    const finishRun = base.report.finishRun.bind(base.report);
    base.report.finishRun = async (...a) => {
      if (dead) throw new Error("db gone");
      return finishRun(...a);
    };
    await expect(base.service.apply()).rejects.toThrow("db gone");
    expect(p2(base)).toMatchObject({ Total_Edition_Quantity: null, Artist_Allocation: null });
    expect(
      base.zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)?.Total_Edition,
    ).toBeNull();
    base.report.record = record;
    base.report.finishRun = finishRun;
    const { revert } = revertFor(base);
    const summary = await revert.apply();
    expect(summary.restorations.to_restore).toBe(5);
    expect(summary.checkMismatches).toBe(0);
    expect(p2(base)).toMatchObject(P2_PRE);
    expect(
      base.zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)?.Total_Edition,
    ).toBe(40);
  });
});

describe("final recheck: partial apply, staff edits, cycles", () => {
  beforeEach(() => vi.clearAllMocks());

  it("F4 partial apply (register link throws after the Zoho write), retry, revert: exact pre-apply values, checked", async () => {
    const base = setup();
    const issue = base.register.issuePrintGroup.getMockImplementation();
    let once = true;
    base.register.issuePrintGroup.mockImplementation(
      async (originalId: string, entry: { zohoProductId: string }) => {
        if (once && entry.zohoProductId === base.ids.p2) {
          once = false;
          throw new Error("register down");
        }
        // biome-ignore lint/style/noNonNullAssertion: set by vi.fn
        return issue!(originalId, entry);
      },
    );
    // Force a register link for listing-2 by dropping its register row.
    (base.runs[1] as MigrationLaxRunFacts).registerZohoId = null;
    const first = await base.service.apply();
    expect(first.applied?.errors).toBeGreaterThan(0);
    expect(p2(base)).toMatchObject({ Total_Edition_Quantity: null });
    const second = await base.service.apply();
    expect(second.status).toBe("finished");
    const { revert } = revertFor(base);
    const dry = await revert.dryRun();
    expect(dry.restorations.to_restore).toBe(5);
    const summary = await revert.apply();
    expect(summary).toMatchObject({ status: "finished", checkMismatches: 0 });
    expect(p2(base)).toMatchObject(P2_PRE);
  });

  it("F5 staff edit after a 'planned' row whose write never left: listed by the dry run before any overwrite", async () => {
    const base = setup({
      zoho: (crm) => ({
        ...bound(crm),
        updatePrintRun: async (id, write) => {
          if (id === "7000000002") throw new Error("killed before send");
          return crm.updatePrintRun(id, write);
        },
      }),
    });
    base.report.journalSettled = async () => {
      throw new Error("db gone");
    };
    await base.service.apply();
    // A staff edit in Zoho (the apply never wrote this record).
    p2(base).Total_Edition_Quantity = 55;
    const { revert } = revertFor(base);
    const dry = await revert.dryRun();
    const line = (await base.report.outcomesOf(dry.runId)).find(
      (o) => o.subject === `restore:run:${base.ids.p2}`,
    );
    const fields = (line?.detail.fields ?? []) as {
      field: string;
      state: string;
      zohoNow: unknown;
      write: string;
    }[];
    const tq = fields.find((f) => f.field === "Total_Edition_Quantity");
    // Observed semantics: the unknown write plus a third value reads as an edit since the apply.
    expect(tq).toMatchObject({ write: "unknown", zohoNow: 55 });
    // Record what the apply does with it (reported in the recheck notes).
    const others = fields.filter((f) => f.field !== "Total_Edition_Quantity").map((f) => f.state);
    expect(others.every((s) => s === "already_restored")).toBe(true);
    expect(tq?.state).toBe("zoho_edited_since_apply");
  });

  it("F6 a refused write (failed row) never clobbers a staff edit, and the check ignores it", async () => {
    const base = setup();
    base.zohoCrm.refuseNextWrite(base.ids.p2);
    await base.service.apply();
    p2(base).Total_Edition_Quantity = 55;
    const { revert } = revertFor(base);
    const writes = base.zohoCrm.writes.length;
    const s = await revert.apply();
    expect(s.restorations.never_written).toBe(1);
    expect(s.checkMismatches).toBe(0);
    expect(p2(base).Total_Edition_Quantity).toBe(55);
    expect(base.zohoCrm.writes.slice(writes).filter((w) => w.id === base.ids.p2)).toEqual([]);
  });

  it("F7 second cycle restores its own before values (41), the ledger too", async () => {
    const base = setup();
    await base.service.apply();
    const { revert } = revertFor(base);
    expect((await revert.apply()).checkMismatches).toBe(0);
    p2(base).Total_Edition_Quantity = 41;
    p2(base).LAX_Allocation = 13;
    (
      base.zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`) as Record<
        string,
        unknown
      >
    ).Total_Edition = 41;
    expect((await base.service.apply()).status).toBe("finished");
    const s = await revert.apply();
    expect(s.checkMismatches).toBe(0);
    expect(p2(base)).toMatchObject({ Total_Edition_Quantity: 41, LAX_Allocation: 13 });
    expect(
      base.zohoCrm.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G2}`)?.Total_Edition,
    ).toBe(41);
  });

  it("F8 revert twice: the second writes nothing and reports already_restored", async () => {
    const base = setup();
    await base.service.apply();
    const { revert } = revertFor(base);
    await revert.apply();
    const writes = base.zohoCrm.writes.length;
    const again = await revert.apply();
    expect(again.restorations).toMatchObject({
      to_restore: 0,
      already_restored: 5,
      zoho_edited_since_apply: 0,
    });
    expect(again.checkMismatches).toBe(0);
    expect(base.zohoCrm.writes.length).toBe(writes);
    // And a dry run after it lists nothing to put back.
    const dry = await revert.dryRun();
    expect(dry.restorations.to_restore).toBe(0);
  });

  it("F9 a revert that ended 'failed' (one re-mirror refused) then a new cycle: restores the new cycle's values", async () => {
    const base = setup();
    await base.service.apply();
    let failOnce = true;
    const { revert } = revertFor(base, async (id) => {
      if (failOnce && id === "listing-3") {
        failOnce = false;
        return { outcome: "fatal" as const, error: new Error("Zoho refused") };
      }
      return { outcome: "skipped" as const, reason: GROUP_MIRROR_SKIP.alreadyInSync };
    });
    const r1 = await revert.apply();
    expect(r1.status).toBe("failed");
    expect(p2(base)).toMatchObject(P2_PRE);
    p2(base).Total_Edition_Quantity = 41;
    await base.service.apply();
    const r2 = await revert.apply();
    expect(p2(base).Total_Edition_Quantity).toBe(41);
    expect(r2.checkMismatches).toBe(0);
  });
});

describe("final recheck: lock and guard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("F10 lock held elsewhere: apply and revert apply refused, zero Zoho writes, zero journal rows, no register link", async () => {
    const base = setup();
    const { revert } = revertFor(base);
    base.lock.held = true;
    const a = await base.service.apply();
    const r = await revert.apply();
    expect(a.status).toBe("refused");
    expect(r.status).toBe("refused");
    expect(base.zohoCrm.writes).toEqual([]);
    expect(base.report.journal).toEqual([]);
    expect(base.register.issuePrintGroup).not.toHaveBeenCalled();
    expect(base.deliveries.closeOpenForEventTypes).not.toHaveBeenCalled();
    base.lock.held = false;
    expect((await base.service.apply()).status).toBe("finished");
  });

  const now = new Date("2026-11-23T10:00:00Z");
  const w = (
    instanceId: string,
    groupMode: "off" | "dry_run" | "shadow" | "live",
    ageMs: number,
    catalogueMode: "off" | "dry_run" | "live" = "off",
  ) => ({
    instanceId,
    fulfilmentMode: "live" as const,
    groupMode,
    catalogueMode,
    startedAt: new Date(now.getTime() - ageMs - 1000),
    seenAt: new Date(now.getTime() - ageMs),
  });

  it("F11 guard: missing, stale, mixed and wrong-mode reports are refused; only fresh all-shadow passes", () => {
    expect(cutoverGuardRefusal("migrate_apply", [], now)).toMatch(/No running worker/);
    expect(
      cutoverGuardRefusal("migrate_apply", [w("a", "shadow", CUTOVER_WORKER_FRESH_MS + 1)], now),
    ).toMatch(/No running worker/);
    expect(
      cutoverGuardRefusal("migrate_apply", [w("a", "shadow", CUTOVER_WORKER_FRESH_MS)], now),
    ).toBeNull();
    expect(
      cutoverGuardRefusal("migrate_apply", [w("a", "shadow", 1000), w("b", "live", 2000)], now),
    ).toMatch(/b \(group mirror live/);
    expect(
      cutoverGuardRefusal("migrate_apply", [w("a", "shadow", 1000), w("b", "dry_run", 2000)], now),
    ).not.toBeNull();
    expect(cutoverGuardRefusal("migrate_apply", [w("a", "off", 1000)], now)).not.toBeNull();
    // A stale live instance outside the window does not block a fresh all-shadow set.
    expect(
      cutoverGuardRefusal(
        "migrate_apply",
        [w("a", "shadow", 1000), w("b", "live", CUTOVER_WORKER_FRESH_MS + 60_000)],
        now,
      ),
    ).toBeNull();
    // Revert: every fresh instance live and catalogue not live.
    expect(cutoverGuardRefusal("revert_apply", [], now)).toMatch(/No running worker/);
    expect(
      cutoverGuardRefusal("revert_apply", [w("a", "live", 1000), w("b", "shadow", 1000)], now),
    ).toMatch(/not live/);
    expect(cutoverGuardRefusal("revert_apply", [w("a", "live", 1000, "live")], now)).toMatch(
      /inbound print sync is live/,
    );
    expect(cutoverGuardRefusal("revert_apply", [w("a", "live", 1000, "dry_run")], now)).toBeNull();
    expect(
      cutoverGuardRefusal("revert_apply", [w("a", "live", CUTOVER_WORKER_FRESH_MS + 1)], now),
    ).toMatch(/No running worker/);
  });

  it("F12 worker modes: only fulfilment live + group dry_run reports shadow; the defaults report off", () => {
    const m = (f: "off" | "dry_run" | "live", g: "follow" | "dry_run") =>
      workerZohoPrintModes({
        ZOHO_FULFILMENT_MIRROR_MODE: f,
        ZOHO_PRINT_GROUP_MIRROR_MODE: g,
        ZOHO_PRINT_CATALOGUE_MODE: "off",
      }).groupMode;
    expect(m("off", "follow")).toBe("off");
    expect(m("off", "dry_run")).toBe("off");
    expect(m("dry_run", "dry_run")).toBe("dry_run");
    expect(m("live", "follow")).toBe("live");
    expect(m("live", "dry_run")).toBe("shadow");
  });
});
