import { createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { ZohoCatalogueOutcomeInput } from "../../interfaces/zoho-catalogue-sync.js";
import { DrizzleZohoCatalogueSyncStore } from "./index.js";

const url = process.env.DATABASE_URL;
const db = url ? createDb(url) : (null as never);

const T0 = new Date("2026-11-23T02:30:00.000Z");
const T1 = new Date("2026-11-23T02:45:00.000Z");

function outcome(overrides: Partial<ZohoCatalogueOutcomeInput> = {}): ZohoCatalogueOutcomeInput {
  return {
    module: "Print_Products",
    zohoRecordId: "4600000000000000201",
    code: "LAX-PRT-QZ-GAC-26-0007-A2-COT",
    title: "Quiet Harbour (prints)",
    outcome: "create",
    reason: "first_import",
    holds: [],
    detail: { wouldIssue: { runRef: "LAX-PRT-QZ-GAC-26-0007-A2-COT" } },
    zohoModifiedAt: T0,
    ...overrides,
  };
}

const hold = {
  field: "Total_Edition_Quantity",
  reason: "edition_below_allocated",
  zohoValue: 10,
  laxValue: 24,
  waitsFor: "zoho_edit",
  message: "Edition size 10 is below the 12 numbers already allocated.",
};

describe.skipIf(!url)("Zoho catalogue sync store (Postgres)", { timeout: 30_000 }, () => {
  const store = new DrizzleZohoCatalogueSyncStore(db);

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE zoho_catalogue_sync_outcome, zoho_catalogue_sync_state, zoho_catalogue_sync_run, zoho_catalogue_sync_record`,
    );
  });

  it("keeps one watermark per module that only moves forward", async () => {
    expect(await store.get("Print_Products", "dry_run")).toBeNull();
    await store.advance("Print_Products", "dry_run", T1, T1);
    await store.advance("Print_Products", "dry_run", T0, T1);
    await store.advance("Products", "dry_run", T0, T1);
    expect(await store.get("Print_Products", "dry_run")).toEqual(T1);
    expect(await store.get("Products", "dry_run")).toEqual(T0);
  });

  it("records a result per module and record, and replaces it when the run records it again", async () => {
    await store.record(
      "nightly:dry_run:2026-11-23",
      "dry_run",
      [outcome(), outcome({ module: "Products", code: "LAX-ORI-QZ-GAC-26-0008" })],
      T0,
    );
    await store.record(
      "nightly:dry_run:2026-11-23",
      "dry_run",
      [outcome({ outcome: "hold", reason: hold.reason, code: null, holds: [hold] })],
      T1,
    );
    const rows = await store.listForRun("nightly:dry_run:2026-11-23", 10);
    expect(rows.map((r) => [r.module, r.outcome])).toEqual([
      ["Print_Products", "hold"],
      ["Products", "create"],
    ]);
    expect(rows[0]?.holds).toEqual([hold]);
    expect(await store.summarise("nightly:dry_run:2026-11-23")).toEqual({
      create: 1,
      update: 0,
      unchanged: 0,
      hold: 1,
      skipped: 0,
      stale: 0,
    });
  });

  it("summarises the newest pass of a kind for Last check", async () => {
    expect(await store.latestRun("nightly")).toBeNull();
    await store.startRun({
      runId: "nightly:dry_run:2026-11-22",
      kind: "nightly",
      mode: "dry_run",
      startedAt: T0,
    });
    await store.startRun({
      runId: "nightly:dry_run:2026-11-23",
      kind: "nightly",
      mode: "dry_run",
      startedAt: T1,
    });
    await store.record(
      "nightly:dry_run:2026-11-23",
      "dry_run",
      [
        outcome(),
        outcome({
          zohoRecordId: "4600000000000000202",
          outcome: "hold",
          reason: hold.reason,
          holds: [hold],
          zohoModifiedAt: T0,
        }),
        outcome({
          zohoRecordId: "4600000000000000203",
          outcome: "skipped",
          reason: "invalid_modified_time",
          code: null,
        }),
        outcome({
          module: "Products",
          zohoRecordId: "4500000000000000111",
          code: "LAX-ORI-QZ-GAC-26-0008",
          title: "Evening Field",
        }),
      ],
      T1,
    );
    await store.finishRun("nightly:dry_run:2026-11-23", {
      status: "stopped_credit_floor",
      finishedAt: T1,
      readProducts: 1,
      readPrintProducts: 3,
      creditsRemaining: 9_000,
      detail: { creditFloor: 10_000 },
    });
    const latest = await store.latestRun("nightly");
    expect(latest).toMatchObject({
      runId: "nightly:dry_run:2026-11-23",
      status: "stopped_credit_floor",
      finishedAt: T1,
      readProducts: 1,
      readPrintProducts: 3,
      creditsRemaining: 9_000,
      oldestHoldAt: T0,
    });
    expect(latest?.byOutcome.Print_Products).toMatchObject({ create: 1, hold: 1, skipped: 1 });
    expect(latest?.byOutcome.Products).toMatchObject({ create: 1 });
    expect(latest?.reasons).toEqual(
      expect.arrayContaining([
        { module: "Print_Products", outcome: "hold", reason: "edition_below_allocated", count: 1 },
        { module: "Print_Products", outcome: "skipped", reason: "invalid_modified_time", count: 1 },
      ]),
    );
    // Held and skipped records issue nothing; the creates come grouped by module.
    expect(latest?.wouldIssue.map((w) => w.code)).toEqual([
      "LAX-PRT-QZ-GAC-26-0007-A2-COT",
      "LAX-ORI-QZ-GAC-26-0008",
    ]);
    expect(await store.latestRun("incremental")).toBeNull();
  });

  it("knows when the last 15-minute check finished, ignoring ones that stopped", async () => {
    const end = {
      finishedAt: T1,
      readProducts: 0,
      readPrintProducts: 0,
      creditsRemaining: null,
      detail: {},
    };
    await store.startRun({
      runId: "incremental:dry_run:a",
      kind: "incremental",
      mode: "dry_run",
      startedAt: T0,
    });
    await store.finishRun("incremental:dry_run:a", { ...end, status: "finished" });
    await store.startRun({
      runId: "incremental:dry_run:b",
      kind: "incremental",
      mode: "dry_run",
      startedAt: T1,
    });
    await store.finishRun("incremental:dry_run:b", { ...end, status: "stopped_credit_floor" });
    expect(await store.lastFinishedIncrementalAt("dry_run")).toEqual(T0);
  });

  it("lists the full passes that ended, newest first, and Last check reads what needs attention", async () => {
    const end = {
      finishedAt: T1,
      readProducts: 0,
      readPrintProducts: 0,
      creditsRemaining: null,
    };
    const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
    await store.startRun({
      runId: "nightly:live:a",
      kind: "nightly",
      mode: "live",
      startedAt: at(0),
    });
    await store.finishRun("nightly:live:a", {
      ...end,
      status: "finished",
      detail: { allowlist: "x" },
    });
    await store.startRun({
      runId: "full:live:b",
      kind: "nightly",
      mode: "live",
      startedAt: at(15),
    });
    await store.finishRun("full:live:b", { ...end, status: "failed", detail: { allowlist: "" } });
    await store.startRun({
      runId: "full:live:c",
      kind: "nightly",
      mode: "live",
      startedAt: at(90),
    });
    await store.finishRun("full:live:c", {
      ...end,
      status: "stopped_credit_floor",
      detail: { allowlist: "" },
    });
    // Still running, another mode and another kind are not listed.
    await store.startRun({
      runId: "full:live:d",
      kind: "nightly",
      mode: "live",
      startedAt: at(200),
      detail: { allowlist: "" },
    });
    await store.startRun({
      runId: "nightly:dry_run:e",
      kind: "nightly",
      mode: "dry_run",
      startedAt: at(100),
    });
    await store.finishRun("nightly:dry_run:e", { ...end, status: "failed", detail: {} });
    await store.startRun({
      runId: "incremental:live:f",
      kind: "incremental",
      mode: "live",
      startedAt: at(120),
    });
    await store.finishRun("incremental:live:f", {
      ...end,
      status: "finished",
      detail: {
        flagsOutOfOrder: 3,
        fullPassPending: {
          failures: 2,
          lastStatus: "stopped_credit_floor",
          retryAt: at(210).toISOString(),
        },
      },
    });

    const passes = await store.recentFullPasses("live", 10, at(0));
    expect(passes.map((p) => [p.runId, p.status, p.detail.allowlist])).toEqual([
      ["full:live:c", "stopped_credit_floor", ""],
      ["full:live:b", "failed", ""],
      ["nightly:live:a", "finished", "x"],
    ]);
    expect((await store.recentFullPasses("live", 1, at(0))).map((p) => p.runId)).toEqual([
      "full:live:c",
    ]);
    // A pass still running that started before the bound never ended: listed as failed, with the
    // allow-list it recorded at its start.
    const withAbandoned = await store.recentFullPasses("live", 10, at(201));
    expect(withAbandoned[0]).toMatchObject({
      runId: "full:live:d",
      status: "failed",
      detail: { allowlist: "", abandoned: true },
    });
    expect(withAbandoned).toHaveLength(4);

    const latest = await store.latestRun("incremental");
    expect(latest).toMatchObject({
      runId: "incremental:live:f",
      flagsOutOfOrder: 3,
      fullPassPending: { failures: 2, retryAt: at(210) },
    });
    // A pass with nothing to act on carries neither field.
    const nightly = await store.latestRun("nightly");
    expect(nightly).not.toHaveProperty("flagsOutOfOrder");
    expect(nightly).not.toHaveProperty("fullPassPending");
  });

  it("refuses an outcome, mode or module the table does not know", async () => {
    await expect(
      db.execute(
        sql`insert into zoho_catalogue_sync_outcome (run_id, mode, module, zoho_record_id, outcome) values ('r', 'canary', 'Products', '1', 'create')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`insert into zoho_catalogue_sync_outcome (run_id, mode, module, zoho_record_id, outcome) values ('r', 'dry_run', 'Deals', '1', 'create')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`insert into zoho_catalogue_sync_outcome (run_id, mode, module, zoho_record_id, outcome) values ('r', 'dry_run', 'Products', '1', 'conflict')`,
      ),
    ).rejects.toThrow();
  });
  it("counts a pass's figures in SQL, per module, with the oldest hold", async () => {
    const runId = "nightly:dry_run:2026-11-23";
    const many = Array.from({ length: 30 }, (_, n) =>
      outcome({ zohoRecordId: `46000000000000${String(n).padStart(5, "0")}`, outcome: "update" }),
    );
    await store.record(runId, "dry_run", many, T0);
    await store.record(
      runId,
      "dry_run",
      [outcome({ module: "Products", outcome: "hold", reason: hold.reason, holds: [hold] })],
      T0,
    );
    const figures = await store.passFigures(runId);
    expect(figures.byModule.Print_Products.update).toBe(30);
    expect(figures.byModule.Products.hold).toBe(1);
    expect(figures.oldestHoldAt).toEqual(T0);
  });

  it("purges results and passes past retention in batches, keeping the newest pass of each kind", async () => {
    const old = new Date("2026-08-01T02:30:00.000Z");
    const day = 86_400_000;
    for (const [runId, kind, startedAt] of [
      ["nightly:dry_run:2026-08-01", "nightly", old],
      ["nightly:dry_run:2026-08-02", "nightly", new Date(old.getTime() + day)],
      ["incremental:dry_run:2026-08-01T02:45", "incremental", old],
    ] as const) {
      await store.startRun({ runId, kind, mode: "dry_run", startedAt });
      await store.record(
        runId,
        "dry_run",
        [
          outcome({ zohoRecordId: "4600000000000000201" }),
          outcome({ zohoRecordId: "4600000000000000202" }),
        ],
        startedAt,
      );
    }
    await store.record("notice:old", "dry_run", [outcome()], old);
    await store.record("notice:new", "dry_run", [outcome()], T1);

    const purged = await store.purgeExpired({
      outcomesBefore: new Date(T1.getTime() - 30 * day),
      runsBefore: new Date(T1.getTime() - 90 * day),
      batchSize: 1,
      maxBatches: 100,
    });
    // The older nightly's two results and the old notice go; the newest nightly and the only
    // incremental pass are each the newest of their kind, so they and their results stay.
    expect(purged).toEqual({ outcomes: 3, runs: 1 });
    expect(await store.listForRun("nightly:dry_run:2026-08-01", 10)).toEqual([]);
    expect(await store.listForRun("nightly:dry_run:2026-08-02", 10)).toHaveLength(2);
    expect(await store.listForRun("incremental:dry_run:2026-08-01T02:45", 10)).toHaveLength(2);
    expect(await store.listForRun("notice:new", 10)).toHaveLength(1);
    expect((await store.latestRun("nightly"))?.runId).toBe("nightly:dry_run:2026-08-02");
    // Running it again changes nothing.
    expect(
      await store.purgeExpired({
        outcomesBefore: new Date(T1.getTime() - 30 * day),
        runsBefore: new Date(T1.getTime() - 90 * day),
        batchSize: 1,
        maxBatches: 100,
      }),
    ).toEqual({ outcomes: 0, runs: 0 });
  });

  it("keeps one ledger row per record: assessed time only forward, unseen and gone records", async () => {
    const id = "4600000000000000201";
    const facts = { originalZohoId: "4500000000000000111", runRole: "Companion", printSize: "A3" };
    await store.markSeen(
      "dry_run",
      [{ module: "Print_Products", zohoRecordId: id, assessedModifiedAt: T1, facts }],
      T0,
    );
    await store.markSeen(
      "dry_run",
      [{ module: "Print_Products", zohoRecordId: id, assessedModifiedAt: T0, facts }],
      T0,
    );
    await store.markSeen(
      "dry_run",
      [{ module: "Print_Products", zohoRecordId: id, assessedModifiedAt: null, facts }],
      T0,
    );
    const versions = await store.assessedVersions("dry_run", "Print_Products", [
      id,
      "460000000000000999",
    ]);
    expect([...versions]).toEqual([[id, T1]]);
    expect(await store.assessedVersions("dry_run", "Products", [id])).toEqual(new Map());

    const unseen = await store.notSeenSince("dry_run", "Print_Products", T1, {
      gone: false,
      afterId: null,
      limit: 10,
    });
    expect(unseen).toEqual([{ zohoRecordId: id, facts, goneAt: null }]);
    expect(
      await store.notSeenSince("dry_run", "Print_Products", T0, {
        gone: false,
        afterId: null,
        limit: 10,
      }),
    ).toEqual([]);
    expect(
      await store.notSeenSince("dry_run", "Print_Products", T1, {
        gone: true,
        afterId: null,
        limit: 10,
      }),
    ).toEqual([]);

    expect(await store.find("dry_run", "Print_Products", id)).toEqual({
      zohoRecordId: id,
      facts,
      goneAt: null,
    });
    expect(await store.find("dry_run", "Products", id)).toBeNull();
    await store.markGone("dry_run", "Print_Products", [id], T1);
    expect(
      await store.notSeenSince("dry_run", "Print_Products", T1, {
        gone: false,
        afterId: null,
        limit: 10,
      }),
    ).toEqual([]);
    expect(
      (
        await store.notSeenSince("dry_run", "Print_Products", T1, {
          gone: true,
          afterId: null,
          limit: 10,
        })
      )[0]?.goneAt,
    ).toEqual(T1);
    // Seen again: no longer gone.
    await store.markSeen(
      "dry_run",
      [{ module: "Print_Products", zohoRecordId: id, assessedModifiedAt: null, facts }],
      T1,
    );
    expect(
      await store.notSeenSince("dry_run", "Print_Products", T1, {
        gone: true,
        afterId: null,
        limit: 10,
      }),
    ).toEqual([]);
    expect((await store.assessedVersions("dry_run", "Print_Products", [id])).get(id)).toEqual(T1);
  });

  it("pages unseen records by id with a cursor, gone ones apart, so old deletions never starve new ones", async () => {
    const facts = { originalZohoId: "4500000000000000111" };
    const ids = Array.from(
      { length: 7 },
      (_, n) => `47000000000000000${String(n).padStart(2, "0")}`,
    );
    await store.markSeen(
      "dry_run",
      ids.map((zohoRecordId) => ({
        module: "Print_Products" as const,
        zohoRecordId,
        assessedModifiedAt: null,
        facts,
      })),
      T0,
    );
    // The lowest four were deleted long ago.
    await store.markGone("dry_run", "Print_Products", ids.slice(0, 4), T0);
    const pageOf = async (gone: boolean, afterId: string | null) =>
      (await store.notSeenSince("dry_run", "Print_Products", T1, { gone, afterId, limit: 2 })).map(
        (r) => r.zohoRecordId,
      );
    expect(await pageOf(false, null)).toEqual([ids[4], ids[5]]);
    expect(await pageOf(false, ids[5] ?? null)).toEqual([ids[6]]);
    expect(await pageOf(true, null)).toEqual([ids[0], ids[1]]);
    expect(await pageOf(true, ids[1] ?? null)).toEqual([ids[2], ids[3]]);
    expect(await pageOf(true, ids[3] ?? null)).toEqual([]);
  });
});
