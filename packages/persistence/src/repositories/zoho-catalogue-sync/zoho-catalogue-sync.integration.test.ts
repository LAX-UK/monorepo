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
      sql`TRUNCATE zoho_catalogue_sync_outcome, zoho_catalogue_sync_state, zoho_catalogue_sync_run`,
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

  it("refuses an outcome, mode or module the table does not know", async () => {
    await expect(
      db.execute(
        sql`insert into zoho_catalogue_sync_outcome (run_id, mode, module, zoho_record_id, outcome) values ('r', 'live', 'Products', '1', 'create')`,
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
});
