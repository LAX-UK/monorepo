import type { Database } from "@auction/db";
import {
  zohoCatalogueMigrationOutcome as outcomeTable,
  zohoCatalogueMigrationRun as runTable,
} from "@auction/db/schema";
import { asc, desc, eq, sql } from "drizzle-orm";
import type {
  IZohoCatalogueMigrationReport,
  ZohoCatalogueMigrationOutcome,
  ZohoCatalogueMigrationOutcomeInput,
  ZohoCatalogueMigrationRunRow,
  ZohoCatalogueMigrationRunStatus,
  ZohoCatalogueMigrationStep,
} from "../../interfaces/zoho-catalogue-migration.js";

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

  async latestRun(step: ZohoCatalogueMigrationStep): Promise<ZohoCatalogueMigrationRunRow | null> {
    const [row] = await this.db
      .select()
      .from(runTable)
      .where(eq(runTable.step, step))
      .orderBy(desc(runTable.startedAt))
      .limit(1);
    return row ?? null;
  }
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
