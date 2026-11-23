import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * The report of the Zoho catalogue cut-over (design zoho-catalogue-master 4.2 and 4.3): what the
 * migration found and wrote, and what a revert restored. Never the catalogue itself. Constraints
 * are in migration 0412.
 */
export type ZohoCatalogueMigrationStep =
  | "migrate_dry_run"
  | "migrate_apply"
  | "revert_dry_run"
  | "revert_apply";
export type ZohoCatalogueMigrationRunStatus = "running" | "finished" | "refused" | "failed";

/** One row per run of the migrate or revert script. */
export const zohoCatalogueMigrationRun = pgTable(
  "zoho_catalogue_migration_run",
  {
    runId: text("run_id").primaryKey(),
    step: text("step").$type<ZohoCatalogueMigrationStep>().notNull(),
    status: text("status").$type<ZohoCatalogueMigrationRunStatus>().notNull(),
    startedAt: timestamp("started_at", { mode: "date", withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { mode: "date", withTimezone: true }),
    /** Counts by class and finding, and why a run was refused. */
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index("zoho_catalogue_migration_run_step_started_idx").on(table.step, table.startedAt.desc()),
  ],
);

/**
 * One row per subject of a run: a LAX print run (`run:<listing id>`) with its class and planned or
 * made writes (and Zoho's values before them), or a finding (`zoho:<id>`, `ledger:<id>`,
 * `sku-…:<code>`). Unique per run and subject.
 */
export const zohoCatalogueMigrationOutcome = pgTable(
  "zoho_catalogue_migration_outcome",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: text("run_id").notNull(),
    step: text("step").$type<ZohoCatalogueMigrationStep>().notNull(),
    subject: text("subject").notNull(),
    /** The run's class (4.2), or null for a finding that is not a run. */
    class: text("class"),
    finding: text("finding"),
    laxArtworkId: text("lax_artwork_id"),
    zohoRecordId: text("zoho_record_id"),
    /** The run's `LAX_Run_Ref`, or the SKU of a SKU finding. */
    code: text("code"),
    title: text("title"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    /** Why an apply could not write this subject; the rest of the apply went on. */
    error: text("error"),
    recordedAt: timestamp("recorded_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("zoho_catalogue_migration_outcome_run_subject_uid").on(table.runId, table.subject),
    index("zoho_catalogue_migration_outcome_step_recorded_idx").on(
      table.step,
      table.recordedAt,
      table.id,
    ),
  ],
);
