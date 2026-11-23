import type { Database } from "@auction/db";
import {
  zohoCatalogueSyncOutcome as outcomeTable,
  zohoCatalogueSyncRun as runTable,
  zohoCatalogueSyncState as stateTable,
} from "@auction/db/schema";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type {
  IZohoCatalogueSyncReport,
  IZohoCatalogueSyncRunReader,
  IZohoCatalogueSyncWatermark,
  ZohoCatalogueModule,
  ZohoCatalogueOutcome,
  ZohoCatalogueOutcomeInput,
  ZohoCatalogueRunEnd,
  ZohoCatalogueRunKind,
  ZohoCatalogueRunStart,
  ZohoCatalogueRunSummary,
  ZohoCatalogueSummary,
  ZohoCatalogueSyncMode,
} from "../../interfaces/zoho-catalogue-sync.js";

const emptySummary = (): ZohoCatalogueSummary => ({
  create: 0,
  update: 0,
  unchanged: 0,
  hold: 0,
  skipped: 0,
  stale: 0,
});

/** The most "would issue" codes Last check lists for one pass. */
const WOULD_ISSUE_LIMIT = 50;

/**
 * The bookkeeping of the Zoho catalogue sync: its watermarks per module, its per-record results
 * and its passes. It writes only its own three tables.
 */
export class DrizzleZohoCatalogueSyncStore
  implements IZohoCatalogueSyncWatermark, IZohoCatalogueSyncReport, IZohoCatalogueSyncRunReader
{
  constructor(private readonly db: Database) {}

  async get(module: ZohoCatalogueModule, mode: ZohoCatalogueSyncMode): Promise<Date | null> {
    const [row] = await this.db
      .select({ watermark: stateTable.watermark })
      .from(stateTable)
      .where(and(eq(stateTable.module, module), eq(stateTable.mode, mode)))
      .limit(1);
    return row?.watermark ?? null;
  }

  async advance(
    module: ZohoCatalogueModule,
    mode: ZohoCatalogueSyncMode,
    to: Date,
    now: Date,
  ): Promise<void> {
    await this.db
      .insert(stateTable)
      .values({ module, mode, watermark: to, updatedAt: now })
      .onConflictDoUpdate({
        target: [stateTable.module, stateTable.mode],
        set: {
          watermark: sql`GREATEST(${stateTable.watermark}, excluded.watermark)`,
          updatedAt: now,
        },
      });
  }

  async record(
    runId: string,
    mode: ZohoCatalogueSyncMode,
    outcomes: readonly ZohoCatalogueOutcomeInput[],
    now: Date,
  ): Promise<void> {
    if (outcomes.length === 0) return;
    await this.db
      .insert(outcomeTable)
      .values(
        outcomes.map((o) => ({
          runId,
          mode,
          module: o.module,
          zohoRecordId: o.zohoRecordId,
          code: o.code,
          title: o.title,
          outcome: o.outcome,
          reason: o.reason,
          holds: o.holds.map((h) => ({ ...h }) as Record<string, unknown>),
          detail: o.detail,
          zohoModifiedAt: o.zohoModifiedAt,
          recordedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [outcomeTable.runId, outcomeTable.module, outcomeTable.zohoRecordId],
        set: {
          mode: sql`excluded.mode`,
          code: sql`excluded.code`,
          title: sql`excluded.title`,
          outcome: sql`excluded.outcome`,
          reason: sql`excluded.reason`,
          holds: sql`excluded.holds`,
          detail: sql`excluded.detail`,
          zohoModifiedAt: sql`excluded.zoho_modified_at`,
          recordedAt: sql`excluded.recorded_at`,
        },
      });
  }

  async summarise(runId: string): Promise<ZohoCatalogueSummary> {
    const rows = await this.db
      .select({ outcome: outcomeTable.outcome, count: sql<number>`count(*)::int` })
      .from(outcomeTable)
      .where(eq(outcomeTable.runId, runId))
      .groupBy(outcomeTable.outcome);
    const summary = emptySummary();
    for (const row of rows) summary[row.outcome] = row.count;
    return summary;
  }

  async listForRun(runId: string, limit: number): Promise<ZohoCatalogueOutcome[]> {
    const rows = await this.db
      .select()
      .from(outcomeTable)
      .where(eq(outcomeTable.runId, runId))
      .orderBy(asc(outcomeTable.module), asc(outcomeTable.zohoModifiedAt), asc(outcomeTable.id))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      runId: row.runId,
      mode: row.mode,
      module: row.module,
      zohoRecordId: row.zohoRecordId,
      code: row.code,
      title: row.title,
      outcome: row.outcome,
      reason: row.reason,
      holds: row.holds as unknown as ZohoCatalogueOutcome["holds"],
      detail: row.detail,
      zohoModifiedAt: row.zohoModifiedAt,
      recordedAt: row.recordedAt,
    }));
  }

  async startRun(run: ZohoCatalogueRunStart): Promise<void> {
    await this.db
      .insert(runTable)
      .values({ ...run, status: "running" })
      .onConflictDoUpdate({
        target: runTable.runId,
        set: { status: "running", startedAt: run.startedAt, finishedAt: null },
      });
  }

  async finishRun(runId: string, end: ZohoCatalogueRunEnd): Promise<void> {
    await this.db
      .update(runTable)
      .set({
        status: end.status,
        finishedAt: end.finishedAt,
        readProducts: end.readProducts,
        readPrintProducts: end.readPrintProducts,
        creditsRemaining: end.creditsRemaining,
        detail: end.detail,
      })
      .where(eq(runTable.runId, runId));
  }

  async lastFinishedIncrementalAt(mode: ZohoCatalogueSyncMode): Promise<Date | null> {
    const [row] = await this.db
      .select({ startedAt: runTable.startedAt })
      .from(runTable)
      .where(
        and(
          eq(runTable.kind, "incremental"),
          eq(runTable.mode, mode),
          eq(runTable.status, "finished"),
        ),
      )
      .orderBy(desc(runTable.startedAt))
      .limit(1);
    return row?.startedAt ?? null;
  }

  async latestRun(kind: ZohoCatalogueRunKind): Promise<ZohoCatalogueRunSummary | null> {
    const [run] = await this.db
      .select()
      .from(runTable)
      .where(eq(runTable.kind, kind))
      .orderBy(desc(runTable.startedAt))
      .limit(1);
    if (!run) return null;

    const inRun = eq(outcomeTable.runId, run.runId);
    const [counts, reasons, wouldIssue, oldest] = await Promise.all([
      this.db
        .select({
          module: outcomeTable.module,
          outcome: outcomeTable.outcome,
          count: sql<number>`count(*)::int`,
        })
        .from(outcomeTable)
        .where(inRun)
        .groupBy(outcomeTable.module, outcomeTable.outcome),
      this.db
        .select({
          module: outcomeTable.module,
          outcome: outcomeTable.outcome,
          reason: outcomeTable.reason,
          count: sql<number>`count(*)::int`,
        })
        .from(outcomeTable)
        .where(and(inRun, inArray(outcomeTable.outcome, ["skipped", "hold"])))
        .groupBy(outcomeTable.module, outcomeTable.outcome, outcomeTable.reason)
        .orderBy(sql`count(*) DESC`, asc(outcomeTable.reason)),
      this.db
        .select({
          module: outcomeTable.module,
          zohoRecordId: outcomeTable.zohoRecordId,
          title: outcomeTable.title,
          code: outcomeTable.code,
        })
        .from(outcomeTable)
        .where(and(inRun, eq(outcomeTable.outcome, "create"), isNotNull(outcomeTable.code)))
        .orderBy(asc(outcomeTable.module), asc(outcomeTable.code))
        .limit(WOULD_ISSUE_LIMIT),
      this.db
        .select({ at: sql<Date | null>`min(${outcomeTable.zohoModifiedAt})` })
        .from(outcomeTable)
        .where(and(inRun, eq(outcomeTable.outcome, "hold"))),
    ]);

    const byOutcome: ZohoCatalogueRunSummary["byOutcome"] = {
      Products: emptySummary(),
      Print_Products: emptySummary(),
    };
    for (const row of counts) byOutcome[row.module][row.outcome] = row.count;
    const oldestAt = oldest[0]?.at ?? null;
    return {
      runId: run.runId,
      kind: run.kind,
      mode: run.mode,
      status: run.status,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      readProducts: run.readProducts,
      readPrintProducts: run.readPrintProducts,
      creditsRemaining: run.creditsRemaining,
      byOutcome,
      reasons: reasons.map((row) => ({
        module: row.module,
        outcome: row.outcome as "skipped" | "hold",
        reason: row.reason ?? "unknown",
        count: row.count,
      })),
      wouldIssue: wouldIssue.map((row) => ({ ...row, code: row.code ?? "" })),
      oldestHoldAt: oldestAt === null ? null : new Date(oldestAt),
    };
  }
}
