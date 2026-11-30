import type { Database } from "@auction/db";
import {
  zohoCatalogueSyncOutcome as outcomeTable,
  zohoCatalogueSyncRecord as recordTable,
  zohoCatalogueSyncRun as runTable,
  zohoCatalogueSyncState as stateTable,
} from "@auction/db/schema";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type {
  IZohoCatalogueSyncRecordLedger,
  IZohoCatalogueSyncReport,
  IZohoCatalogueSyncRunReader,
  IZohoCatalogueSyncWatermark,
  ZohoCatalogueEndedPass,
  ZohoCatalogueModule,
  ZohoCatalogueOutcome,
  ZohoCatalogueOutcomeInput,
  ZohoCataloguePassFigures,
  ZohoCatalogueRecordFacts,
  ZohoCatalogueRetention,
  ZohoCatalogueRunEnd,
  ZohoCatalogueRunKind,
  ZohoCatalogueRunStart,
  ZohoCatalogueRunSummary,
  ZohoCatalogueSeenRecord,
  ZohoCatalogueSummary,
  ZohoCatalogueSyncMode,
  ZohoCatalogueUnseenPage,
  ZohoCatalogueUnseenRecord,
} from "../../interfaces/zoho-catalogue-sync.js";

const emptySummary = (): ZohoCatalogueSummary => ({
  create: 0,
  update: 0,
  unchanged: 0,
  hold: 0,
  skipped: 0,
  stale: 0,
});

/**
 * What a live pass recorded for the integration owner's attention (its `detail`): records refused
 * because the flags are out of order, and the allow-list's full pass waiting after failed ones.
 */
function runAttention(
  detail: Record<string, unknown>,
): Pick<ZohoCatalogueRunSummary, "flagsOutOfOrder" | "fullPassPending"> {
  const out: Pick<ZohoCatalogueRunSummary, "flagsOutOfOrder" | "fullPassPending"> = {};
  const flags = detail.flagsOutOfOrder;
  if (typeof flags === "number" && flags > 0) out.flagsOutOfOrder = flags;
  const pending = detail.fullPassPending as { failures?: unknown; retryAt?: unknown } | undefined;
  if (
    pending &&
    typeof pending.failures === "number" &&
    typeof pending.retryAt === "string" &&
    !Number.isNaN(Date.parse(pending.retryAt))
  ) {
    out.fullPassPending = { failures: pending.failures, retryAt: new Date(pending.retryAt) };
  }
  return out;
}

/** The most "would issue" codes Last check lists for one pass. */
const WOULD_ISSUE_LIMIT = 50;

/**
 * The bookkeeping of the Zoho catalogue sync: its watermarks per module, its per-record results,
 * its passes and its ledger of records read. It writes only its own four tables.
 */
export class DrizzleZohoCatalogueSyncStore
  implements
    IZohoCatalogueSyncWatermark,
    IZohoCatalogueSyncReport,
    IZohoCatalogueSyncRunReader,
    IZohoCatalogueSyncRecordLedger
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
      .values({ ...run, detail: run.detail ?? {}, status: "running" })
      .onConflictDoUpdate({
        target: runTable.runId,
        set: {
          status: "running",
          startedAt: run.startedAt,
          finishedAt: null,
          detail: run.detail ?? {},
        },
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

  /**
   * When the inbound sync last decided a record live (the flip): the newest live result. The
   * revert reads it to know whether Zoho's edits must be copied into LAX first.
   */
  async lastLiveActivityAt(): Promise<Date | null> {
    const [row] = await this.db
      .select({ recordedAt: outcomeTable.recordedAt })
      .from(outcomeTable)
      .where(eq(outcomeTable.mode, "live"))
      .orderBy(desc(outcomeTable.recordedAt))
      .limit(1);
    // Passes outlive their results (the newest of each kind is never purged).
    const [pass] = await this.db
      .select({ startedAt: runTable.startedAt })
      .from(runTable)
      .where(eq(runTable.mode, "live"))
      .orderBy(desc(runTable.startedAt))
      .limit(1);
    const times = [row?.recordedAt, pass?.startedAt].filter((t): t is Date => t instanceof Date);
    return times.length === 0 ? null : new Date(Math.max(...times.map((t) => t.getTime())));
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

  async lastFinishedFullPassDetail(
    mode: ZohoCatalogueSyncMode,
  ): Promise<Record<string, unknown> | null> {
    const [row] = await this.db
      .select({ detail: runTable.detail })
      .from(runTable)
      .where(
        and(eq(runTable.kind, "nightly"), eq(runTable.mode, mode), eq(runTable.status, "finished")),
      )
      .orderBy(desc(runTable.startedAt))
      .limit(1);
    return row?.detail ?? null;
  }

  async recentFullPasses(
    mode: ZohoCatalogueSyncMode,
    limit: number,
    abandonedBefore: Date,
  ): Promise<ZohoCatalogueEndedPass[]> {
    const rows = await this.db
      .select({
        runId: runTable.runId,
        status: runTable.status,
        startedAt: runTable.startedAt,
        detail: runTable.detail,
      })
      .from(runTable)
      .where(
        and(
          eq(runTable.kind, "nightly"),
          eq(runTable.mode, mode),
          or(ne(runTable.status, "running"), lt(runTable.startedAt, abandonedBefore)),
        ),
      )
      .orderBy(desc(runTable.startedAt))
      .limit(limit);
    return rows.map((row) =>
      row.status === "running"
        ? {
            runId: row.runId,
            status: "failed" as const,
            startedAt: row.startedAt,
            detail: { ...(row.detail ?? {}), abandoned: true },
          }
        : {
            runId: row.runId,
            status: row.status as ZohoCatalogueEndedPass["status"],
            startedAt: row.startedAt,
            detail: row.detail ?? {},
          },
    );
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
      ...runAttention(run.detail ?? {}),
    };
  }
  async passFigures(runId: string): Promise<ZohoCataloguePassFigures> {
    const inRun = eq(outcomeTable.runId, runId);
    const [counts, oldest] = await Promise.all([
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
        .select({ at: sql<Date | null>`min(${outcomeTable.zohoModifiedAt})` })
        .from(outcomeTable)
        .where(and(inRun, eq(outcomeTable.outcome, "hold"))),
    ]);
    const byModule: ZohoCataloguePassFigures["byModule"] = {
      Products: emptySummary(),
      Print_Products: emptySummary(),
    };
    for (const row of counts) byModule[row.module][row.outcome] = row.count;
    const at = oldest[0]?.at ?? null;
    return { byModule, oldestHoldAt: at === null ? null : new Date(at) };
  }

  async purgeExpired(policy: ZohoCatalogueRetention): Promise<{ outcomes: number; runs: number }> {
    // The newest pass of each kind stays, with its results, whatever its age (Last check shows it).
    const newestRuns = () =>
      this.db
        .selectDistinctOn([runTable.kind], { runId: runTable.runId })
        .from(runTable)
        .orderBy(runTable.kind, desc(runTable.startedAt));
    let outcomes = 0;
    let runs = 0;
    for (let batch = 0; batch < policy.maxBatches; batch += 1) {
      const expired = this.db
        .select({ id: outcomeTable.id })
        .from(outcomeTable)
        .where(
          and(
            lt(outcomeTable.recordedAt, policy.outcomesBefore),
            notInArray(outcomeTable.runId, newestRuns()),
          ),
        )
        .limit(policy.batchSize);
      const deleted = await this.db
        .delete(outcomeTable)
        .where(inArray(outcomeTable.id, expired))
        .returning({ id: outcomeTable.id });
      outcomes += deleted.length;
      if (deleted.length < policy.batchSize) break;
    }
    for (let batch = 0; batch < policy.maxBatches; batch += 1) {
      const expired = this.db
        .select({ runId: runTable.runId })
        .from(runTable)
        .where(
          and(lt(runTable.startedAt, policy.runsBefore), notInArray(runTable.runId, newestRuns())),
        )
        .limit(policy.batchSize);
      const deleted = await this.db
        .delete(runTable)
        .where(inArray(runTable.runId, expired))
        .returning({ runId: runTable.runId });
      runs += deleted.length;
      if (deleted.length < policy.batchSize) break;
    }
    return { outcomes, runs };
  }

  async find(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    id: string,
  ): Promise<ZohoCatalogueUnseenRecord | null> {
    const [row] = await this.db
      .select({
        zohoRecordId: recordTable.zohoRecordId,
        facts: recordTable.facts,
        goneAt: recordTable.goneAt,
      })
      .from(recordTable)
      .where(
        and(
          eq(recordTable.mode, mode),
          eq(recordTable.module, module),
          eq(recordTable.zohoRecordId, id),
        ),
      )
      .limit(1);
    return row
      ? {
          zohoRecordId: row.zohoRecordId,
          facts: row.facts as ZohoCatalogueRecordFacts,
          goneAt: row.goneAt,
        }
      : null;
  }

  async assessedVersions(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    ids: readonly string[],
  ): Promise<Map<string, Date>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .select({ id: recordTable.zohoRecordId, at: recordTable.assessedModifiedAt })
      .from(recordTable)
      .where(
        and(
          eq(recordTable.mode, mode),
          eq(recordTable.module, module),
          inArray(recordTable.zohoRecordId, [...ids]),
          isNotNull(recordTable.assessedModifiedAt),
        ),
      );
    return new Map(rows.flatMap((row) => (row.at ? [[row.id, row.at] as const] : [])));
  }

  async markSeen(
    mode: ZohoCatalogueSyncMode,
    records: readonly ZohoCatalogueSeenRecord[],
    now: Date,
  ): Promise<void> {
    if (records.length === 0) return;
    // One row per record: a page can hold the same record twice only in a broken read.
    const unique = new Map(records.map((r) => [`${r.module}|${r.zohoRecordId}`, r]));
    await this.db
      .insert(recordTable)
      .values(
        [...unique.values()].map((r) => ({
          mode,
          module: r.module,
          zohoRecordId: r.zohoRecordId,
          assessedModifiedAt: r.assessedModifiedAt,
          lastSeenAt: now,
          goneAt: null,
          facts: { ...r.facts },
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [recordTable.mode, recordTable.module, recordTable.zohoRecordId],
        set: {
          // GREATEST ignores nulls, so a read that assessed nothing keeps the assessed time.
          assessedModifiedAt: sql`GREATEST(${recordTable.assessedModifiedAt}, excluded.assessed_modified_at)`,
          lastSeenAt: sql`GREATEST(${recordTable.lastSeenAt}, excluded.last_seen_at)`,
          goneAt: null,
          facts: sql`excluded.facts`,
          updatedAt: now,
        },
      });
  }

  async notSeenSince(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    since: Date,
    page: ZohoCatalogueUnseenPage,
  ): Promise<ZohoCatalogueUnseenRecord[]> {
    const rows = await this.db
      .select({
        zohoRecordId: recordTable.zohoRecordId,
        facts: recordTable.facts,
        goneAt: recordTable.goneAt,
      })
      .from(recordTable)
      .where(
        and(
          eq(recordTable.mode, mode),
          eq(recordTable.module, module),
          lt(recordTable.lastSeenAt, since),
          page.gone ? isNotNull(recordTable.goneAt) : isNull(recordTable.goneAt),
          page.afterId === null ? undefined : gt(recordTable.zohoRecordId, page.afterId),
        ),
      )
      .orderBy(asc(recordTable.zohoRecordId))
      .limit(page.limit);
    return rows.map((row) => ({
      zohoRecordId: row.zohoRecordId,
      facts: row.facts as ZohoCatalogueRecordFacts,
      goneAt: row.goneAt,
    }));
  }

  async markGone(
    mode: ZohoCatalogueSyncMode,
    module: ZohoCatalogueModule,
    ids: readonly string[],
    now: Date,
  ): Promise<void> {
    if (ids.length === 0) return;
    await this.db
      .update(recordTable)
      .set({ goneAt: sql`COALESCE(${recordTable.goneAt}, ${now})`, updatedAt: now })
      .where(
        and(
          eq(recordTable.mode, mode),
          eq(recordTable.module, module),
          inArray(recordTable.zohoRecordId, [...ids]),
        ),
      );
  }
}
