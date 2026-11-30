import type { Database } from "@auction/db";
import {
  zohoCatalogueCutoverWorker as cutoverWorkerTable,
  zohoCatalogueMigrationJournal as journalTable,
  zohoCatalogueMigrationOutcome as outcomeTable,
  zohoCatalogueMigrationRun as runTable,
} from "@auction/db/schema";
import { and, asc, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import type {
  IZohoCatalogueMigrationReport,
  IZohoCatalogueRecordLock,
  IZohoCutoverLock,
  IZohoCutoverWorkerModes,
  ZohoCatalogueJournalEntry,
  ZohoCatalogueJournalEntryInput,
  ZohoCatalogueJournalTargetKind,
  ZohoCatalogueJournalValue,
  ZohoCatalogueMigrationOutcome,
  ZohoCatalogueMigrationOutcomeInput,
  ZohoCatalogueMigrationRunRow,
  ZohoCatalogueMigrationRunStatus,
  ZohoCatalogueMigrationStep,
  ZohoCutoverWorkerModes,
} from "../../interfaces/zoho-catalogue-migration.js";
import type { ZohoListingLockPool } from "../artwork-register/drizzle-zoho-listing.js";

/** Report lines written per statement. */
const RECORD_BATCH = 200;

/**
 * The Zoho catalogue cut-over's report. Writes only its own two tables, and never deletes. A line
 * recorded again for the same run and subject replaces the earlier one.
 */
export class DrizzleZohoCatalogueMigrationStore implements IZohoCatalogueMigrationReport {
  constructor(private readonly db: Database) {}

  async startRun(input: {
    runId: string;
    step: ZohoCatalogueMigrationStep;
    startedAt: Date;
  }): Promise<void> {
    await this.db
      .insert(runTable)
      .values({ ...input, status: "running", summary: {} })
      .onConflictDoUpdate({
        target: runTable.runId,
        set: { status: "running", startedAt: input.startedAt, finishedAt: null, summary: {} },
      });
  }

  async finishRun(
    runId: string,
    end: {
      status: Exclude<ZohoCatalogueMigrationRunStatus, "running">;
      finishedAt: Date;
      summary: Record<string, unknown>;
    },
  ): Promise<void> {
    await this.db
      .update(runTable)
      .set({ status: end.status, finishedAt: end.finishedAt, summary: end.summary })
      .where(eq(runTable.runId, runId));
  }

  async record(
    runId: string,
    step: ZohoCatalogueMigrationStep,
    outcomes: readonly ZohoCatalogueMigrationOutcomeInput[],
    recordedAt: Date,
  ): Promise<void> {
    for (let i = 0; i < outcomes.length; i += RECORD_BATCH) {
      const batch = outcomes.slice(i, i + RECORD_BATCH);
      await this.db
        .insert(outcomeTable)
        .values(batch.map((o) => ({ ...o, runId, step, recordedAt })))
        .onConflictDoUpdate({
          target: [outcomeTable.runId, outcomeTable.subject],
          set: {
            class: sql`excluded.class`,
            finding: sql`excluded.finding`,
            laxArtworkId: sql`excluded.lax_artwork_id`,
            zohoRecordId: sql`excluded.zoho_record_id`,
            code: sql`excluded.code`,
            title: sql`excluded.title`,
            detail: sql`excluded.detail`,
            error: sql`excluded.error`,
            recordedAt: sql`excluded.recorded_at`,
          },
        });
    }
  }

  async outcomesOf(runId: string): Promise<ZohoCatalogueMigrationOutcome[]> {
    const rows = await this.db
      .select()
      .from(outcomeTable)
      .where(eq(outcomeTable.runId, runId))
      .orderBy(asc(outcomeTable.subject));
    return rows.map(toOutcome);
  }

  async outcomesOfStep(step: ZohoCatalogueMigrationStep): Promise<ZohoCatalogueMigrationOutcome[]> {
    const rows = await this.db
      .select()
      .from(outcomeTable)
      .where(eq(outcomeTable.step, step))
      .orderBy(asc(outcomeTable.recordedAt), asc(outcomeTable.id));
    return rows.map(toOutcome);
  }

  async latestRun(
    step: ZohoCatalogueMigrationStep,
    options: { ran?: boolean } = {},
  ): Promise<ZohoCatalogueMigrationRunRow | null> {
    const [row] = await this.db
      .select()
      .from(runTable)
      .where(
        options.ran
          ? and(eq(runTable.step, step), ne(runTable.status, "refused"))
          : eq(runTable.step, step),
      )
      .orderBy(desc(runTable.startedAt))
      .limit(1);
    return row ?? null;
  }

  async journalPlanned(
    entries: readonly ZohoCatalogueJournalEntryInput[],
    plannedAt: Date,
  ): Promise<void> {
    for (let i = 0; i < entries.length; i += RECORD_BATCH) {
      const batch = entries.slice(i, i + RECORD_BATCH);
      // Re-planned in the same run (never in practice: one write per field per run) replaces the
      // row, so the journal always holds what this run is about to send.
      await this.db
        .insert(journalTable)
        .values(
          batch.map((e) => ({
            runId: e.runId,
            laxArtworkId: e.laxArtworkId,
            targetKind: e.targetKind,
            targetRef: e.targetRef,
            field: e.field,
            beforeValue: wrap(e.before),
            plannedValue: wrap(e.planned),
            state: "planned" as const,
            plannedAt,
          })),
        )
        .onConflictDoUpdate({
          target: [
            journalTable.runId,
            journalTable.laxArtworkId,
            journalTable.targetKind,
            journalTable.field,
          ],
          set: {
            targetRef: sql`excluded.target_ref`,
            beforeValue: sql`excluded.before_value`,
            plannedValue: sql`excluded.planned_value`,
            state: "planned",
            error: null,
            plannedAt: sql`excluded.planned_at`,
            settledAt: null,
          },
        });
    }
  }

  async journalSettled(
    write: { runId: string; laxArtworkId: string; targetKind: ZohoCatalogueJournalTargetKind },
    result: { state: "written" | "failed"; targetRef?: string | null; error?: string | null },
    settledAt: Date,
  ): Promise<void> {
    await this.db
      .update(journalTable)
      .set({
        state: result.state,
        error: result.error ?? null,
        settledAt,
        ...(result.targetRef ? { targetRef: result.targetRef } : {}),
      })
      .where(
        and(
          eq(journalTable.runId, write.runId),
          eq(journalTable.laxArtworkId, write.laxArtworkId),
          eq(journalTable.targetKind, write.targetKind),
        ),
      );
  }

  async journalOfCurrentCycle(): Promise<ZohoCatalogueJournalEntry[]> {
    // The cycle: the applies that wrote (have a journal) since the latest revert apply that put
    // everything back before the latest of them: one that finished, or failed with no restore
    // error (only a re-mirror refused; `revertRestoreCompleted` in the worker). A revert run
    // again with no apply since sees the same cycle (already restored); an apply after such a
    // revert starts a new one.
    const rows = await this.db
      .select({ journal: journalTable })
      .from(journalTable)
      .innerJoin(runTable, eq(runTable.runId, journalTable.runId))
      .where(
        and(
          eq(runTable.step, "migrate_apply"),
          sql`${runTable.startedAt} > coalesce((
            select max(rv.started_at) from zoho_catalogue_migration_run rv
             where rv.step = 'revert_apply'
               and (rv.status = 'finished'
                    or (rv.status = 'failed'
                        and jsonb_typeof(rv.summary -> 'restoreErrors') = 'number'
                        and (rv.summary ->> 'restoreErrors')::numeric = 0))
               and rv.started_at < (
                 select max(ap.started_at) from zoho_catalogue_migration_run ap
                  where ap.step = 'migrate_apply'
                    and exists (
                      select 1 from zoho_catalogue_migration_journal jj where jj.run_id = ap.run_id
                    )
               )
          ), '-infinity'::timestamptz)`,
        ),
      )
      .orderBy(asc(journalTable.plannedAt), asc(journalTable.id));
    return rows.map(({ journal: row }) => ({
      runId: row.runId,
      laxArtworkId: row.laxArtworkId,
      targetKind: row.targetKind,
      targetRef: row.targetRef,
      field: row.field,
      before: unwrap(row.beforeValue),
      planned: unwrap(row.plannedValue),
      state: row.state,
      error: row.error,
      plannedAt: row.plannedAt,
      settledAt: row.settledAt,
    }));
  }

  async abandonRunning(
    steps: readonly ZohoCatalogueMigrationStep[],
    finishedAt: Date,
  ): Promise<string[]> {
    if (steps.length === 0) return [];
    const rows = await this.db
      .update(runTable)
      .set({
        status: "failed",
        finishedAt,
        summary: { error: "abandoned: its process ended before the run finished" },
      })
      .where(and(eq(runTable.status, "running"), inArray(runTable.step, [...steps])))
      .returning({ runId: runTable.runId });
    return rows.map((r) => r.runId);
  }
}

/** Each running worker's Zoho print modes (0412), reported by the worker, read by the scripts. */
export class DrizzleZohoCutoverWorkerModes implements IZohoCutoverWorkerModes {
  constructor(private readonly db: Database) {}

  async report(modes: ZohoCutoverWorkerModes): Promise<void> {
    await this.db
      .insert(cutoverWorkerTable)
      .values(modes)
      .onConflictDoUpdate({
        target: cutoverWorkerTable.instanceId,
        set: {
          fulfilmentMode: modes.fulfilmentMode,
          groupMode: modes.groupMode,
          catalogueMode: modes.catalogueMode,
          seenAt: modes.seenAt,
        },
      });
  }

  async seenSince(since: Date): Promise<ZohoCutoverWorkerModes[]> {
    return this.db
      .select()
      .from(cutoverWorkerTable)
      .where(gte(cutoverWorkerTable.seenAt, since))
      .orderBy(desc(cutoverWorkerTable.seenAt));
  }
}

/** The one advisory-lock key of the cut-over's writing runs (migrate apply, revert apply). */
export const ZOHO_CUTOVER_LOCK_KEY = "zoho_catalogue_cutover";

/**
 * Runs `fn` holding a session-level advisory lock on one dedicated pool connection, tried (never
 * waited for), or returns `acquired: false` when another session holds it. No transaction is open
 * while `fn` runs: it may make Zoho calls. A process that dies ends its session, and Postgres frees
 * the lock with it; a connection that failed is destroyed rather than reused.
 */
export async function tryWithAdvisoryLock<T>(
  pool: ZohoListingLockPool,
  key: string,
  fn: () => Promise<T>,
): Promise<{ acquired: true; value: T } | { acquired: false }> {
  const client = await pool.connect();
  let destroy = false;
  let held = false;
  const onError = () => {
    destroy = true;
  };
  client.on("error", onError);
  try {
    let result: unknown;
    try {
      result = await client.query("select pg_try_advisory_lock(hashtext($1)) as locked", [key]);
    } catch (error) {
      destroy = true;
      throw error;
    }
    held = (result as { rows?: { locked?: boolean }[] }).rows?.[0]?.locked === true;
    if (!held) return { acquired: false };
    return { acquired: true, value: await fn() };
  } finally {
    if (held && !destroy) {
      try {
        await client.query("select pg_advisory_unlock(hashtext($1))", [key]);
      } catch {
        destroy = true;
      }
    }
    client.off("error", onError);
    client.release(destroy);
  }
}

function requirePool(pool: ZohoListingLockPool, name: string): void {
  if (typeof pool?.connect !== "function") {
    throw new Error(
      `${name}: needs the pg pool (see zohoListingLockPool), not a database or transaction`,
    );
  }
}

/** The cut-over lock: one apply or revert apply at a time (`tryWithAdvisoryLock`). */
export class DrizzleZohoCutoverLock implements IZohoCutoverLock {
  constructor(private readonly pool: ZohoListingLockPool) {
    requirePool(pool, "DrizzleZohoCutoverLock");
  }

  tryWithLock<T>(
    fn: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    return tryWithAdvisoryLock(this.pool, ZOHO_CUTOVER_LOCK_KEY, fn);
  }
}

/**
 * The live inbound sync's lock per Zoho record (design 3.3, PR 3b): a notice, a pass and a LAX-side
 * re-check never apply the same record at once. A record another session holds is left for the
 * next pass (its version is not marked assessed), never waited for.
 */
export class DrizzleZohoCatalogueRecordLock implements IZohoCatalogueRecordLock {
  constructor(private readonly pool: ZohoListingLockPool) {
    requirePool(pool, "DrizzleZohoCatalogueRecordLock");
  }

  tryWithRecordLock<T>(
    module: "Products" | "Print_Products",
    zohoRecordId: string,
    fn: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    return tryWithAdvisoryLock(this.pool, `zoho_catalogue_record:${module}:${zohoRecordId}`, fn);
  }
}

/** A journalled value, wrapped so a blank (null) is a JSON value, never a missing one. */
function wrap(value: ZohoCatalogueJournalValue): {
  value: string | number | boolean | null | string[];
} {
  return { value: Array.isArray(value) ? [...value] : (value as string | number | boolean | null) };
}

function unwrap(stored: { value?: unknown } | null): ZohoCatalogueJournalValue {
  const value = stored?.value;
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    return value;
  return null;
}

function toOutcome(row: typeof outcomeTable.$inferSelect): ZohoCatalogueMigrationOutcome {
  return {
    runId: row.runId,
    step: row.step,
    subject: row.subject,
    class: row.class,
    finding: row.finding,
    laxArtworkId: row.laxArtworkId,
    zohoRecordId: row.zohoRecordId,
    code: row.code,
    title: row.title,
    detail: row.detail,
    error: row.error,
    recordedAt: row.recordedAt,
  };
}
