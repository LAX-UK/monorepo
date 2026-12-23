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
  | "revert_apply"
  /** The revert after the flip (0413): copies Zoho's print fields back into LAX Shop first. */
  | "copy_back_dry_run"
  | "copy_back_apply";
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

/** What a journalled field is written to: a `Print_Products` record or an `Edition_Ledgers` one. */
export type ZohoCatalogueJournalTargetKind = "print_run" | "ledger";
/** `planned` until the write was answered: then `written`, or `failed` with Zoho's error. */
export type ZohoCatalogueJournalState = "planned" | "written" | "failed";
/** A Zoho field value as written: a lookup by id, a multi-select as a list, blank as null. */
export type ZohoCatalogueJournalValue = { value: string | number | boolean | null | string[] };

/**
 * The apply's write-ahead journal (design 4.3, rollback): one row per field of every Zoho write,
 * with Zoho's value before it, committed before the write is sent, then marked `written` or
 * `failed`. A row left `planned` (the process died between the two) is read against Zoho by the
 * revert. `target_ref` is the `Print_Products` record id, or the ledger's `LAX_Mirror_Key`; null
 * only for a record being created, until Zoho has given it an id.
 */
export const zohoCatalogueMigrationJournal = pgTable(
  "zoho_catalogue_migration_journal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: text("run_id").notNull(),
    laxArtworkId: text("lax_artwork_id").notNull(),
    targetKind: text("target_kind").$type<ZohoCatalogueJournalTargetKind>().notNull(),
    targetRef: text("target_ref"),
    field: text("field").notNull(),
    beforeValue: jsonb("before_value").$type<ZohoCatalogueJournalValue>().notNull(),
    plannedValue: jsonb("planned_value").$type<ZohoCatalogueJournalValue>().notNull(),
    state: text("state").$type<ZohoCatalogueJournalState>().notNull(),
    error: text("error"),
    plannedAt: timestamp("planned_at", { mode: "date", withTimezone: true }).notNull(),
    settledAt: timestamp("settled_at", { mode: "date", withTimezone: true }),
  },
  (table) => [
    uniqueIndex("zoho_catalogue_migration_journal_run_field_uid").on(
      table.runId,
      table.laxArtworkId,
      table.targetKind,
      table.field,
    ),
    index("zoho_catalogue_migration_journal_planned_idx").on(table.plannedAt, table.id),
  ],
);

export type ZohoCutoverFulfilmentMode = "off" | "dry_run" | "live";
/** The print group mirror's effective mode; `shadow` is the cut-over's (4.3 step 3). */
export type ZohoCutoverGroupMode = "off" | "dry_run" | "shadow" | "live";
export type ZohoCutoverCatalogueMode = "off" | "dry_run" | "live";

/**
 * Each running worker's Zoho print modes, as it runs them, refreshed while it runs (`seen_at`).
 * The cut-over scripts check these, never the operator's shell, before they write to Zoho.
 */
export const zohoCatalogueCutoverWorker = pgTable(
  "zoho_catalogue_cutover_worker",
  {
    instanceId: text("instance_id").primaryKey(),
    fulfilmentMode: text("fulfilment_mode").$type<ZohoCutoverFulfilmentMode>().notNull(),
    groupMode: text("group_mode").$type<ZohoCutoverGroupMode>().notNull(),
    catalogueMode: text("catalogue_mode").$type<ZohoCutoverCatalogueMode>().notNull(),
    startedAt: timestamp("started_at", { mode: "date", withTimezone: true }).notNull(),
    seenAt: timestamp("seen_at", { mode: "date", withTimezone: true }).notNull(),
  },
  (table) => [index("zoho_catalogue_cutover_worker_seen_idx").on(table.seenAt.desc())],
);
