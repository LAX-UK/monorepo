import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * The inbound catalogue sync of the Zoho catalogue-master design (originals on `Products`, print
 * runs on `Print_Products`). `dry_run` reports; `live` (0413, the flip) applies. The live path is gated by the mode,
 * and these tables are its report, never the catalogue itself. Constraints are in migration 0411.
 */
export type ZohoCatalogueSyncMode = "dry_run" | "live";
export type ZohoCatalogueModule = "Products" | "Print_Products";
export type ZohoCatalogueOutcomeKind =
  | "create"
  | "update"
  | "unchanged"
  | "hold"
  | "skipped"
  | "stale";
export type ZohoCatalogueRunKind = "incremental" | "nightly";
export type ZohoCatalogueRunStatus =
  | "running"
  | "finished"
  | "stopped_credit_floor"
  | "scope_missing"
  | "failed";

/** How far the incremental check has read, one row per Zoho module and mode. */
export const zohoCatalogueSyncState = pgTable(
  "zoho_catalogue_sync_state",
  {
    module: text("module").$type<ZohoCatalogueModule>().notNull(),
    mode: text("mode").$type<ZohoCatalogueSyncMode>().notNull(),
    watermark: timestamp("watermark", { mode: "date", withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.module, table.mode] })],
);

/** The result for one Zoho record in one pass (or one notice): what LAX would do and why. */
export const zohoCatalogueSyncOutcome = pgTable(
  "zoho_catalogue_sync_outcome",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: text("run_id").notNull(),
    mode: text("mode").$type<ZohoCatalogueSyncMode>().notNull(),
    module: text("module").$type<ZohoCatalogueModule>().notNull(),
    zohoRecordId: text("zoho_record_id").notNull(),
    /** The code the record has or would be given (stock code, or `LAX_Run_Ref` for a run). */
    code: text("code"),
    title: text("title"),
    outcome: text("outcome").$type<ZohoCatalogueOutcomeKind>().notNull(),
    reason: text("reason"),
    holds: jsonb("holds").$type<Record<string, unknown>[]>().notNull().default([]),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    zohoModifiedAt: timestamp("zoho_modified_at", { mode: "date", withTimezone: true }),
    recordedAt: timestamp("recorded_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("zoho_catalogue_sync_outcome_run_record_uid").on(
      table.runId,
      table.module,
      table.zohoRecordId,
    ),
    index("zoho_catalogue_sync_outcome_run_outcome_idx").on(table.runId, table.outcome),
    index("zoho_catalogue_sync_outcome_recorded_idx").on(table.recordedAt.desc(), table.id),
  ],
);

/** One row per incremental or nightly pass: when it ran, how it ended, and how much it read. */
export const zohoCatalogueSyncRun = pgTable(
  "zoho_catalogue_sync_run",
  {
    runId: text("run_id").primaryKey(),
    kind: text("kind").$type<ZohoCatalogueRunKind>().notNull(),
    mode: text("mode").$type<ZohoCatalogueSyncMode>().notNull(),
    status: text("status").$type<ZohoCatalogueRunStatus>().notNull(),
    startedAt: timestamp("started_at", { mode: "date", withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { mode: "date", withTimezone: true }),
    readProducts: integer("read_products").notNull().default(0),
    readPrintProducts: integer("read_print_products").notNull().default(0),
    /** Zoho's `X-API-CREDITS-REMAINING` when the pass ended, when known. */
    creditsRemaining: integer("credits_remaining"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index("zoho_catalogue_sync_run_kind_started_idx").on(table.kind, table.startedAt.desc()),
    index("zoho_catalogue_sync_run_started_idx").on(table.startedAt),
  ],
);

/**
 * One row per Zoho record the sync has read. `assessedModifiedAt` makes a pass or a notice
 * idempotent per record and Modified_Time; `lastSeenAt` and `goneAt` let the nightly pass find
 * records deleted in Zoho. `facts` keeps what a deleted run needs to be judged (its original,
 * role, size and paper).
 */
export const zohoCatalogueSyncRecord = pgTable(
  "zoho_catalogue_sync_record",
  {
    mode: text("mode").$type<ZohoCatalogueSyncMode>().notNull(),
    module: text("module").$type<ZohoCatalogueModule>().notNull(),
    zohoRecordId: text("zoho_record_id").notNull(),
    assessedModifiedAt: timestamp("assessed_modified_at", { mode: "date", withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { mode: "date", withTimezone: true }).notNull(),
    goneAt: timestamp("gone_at", { mode: "date", withTimezone: true }),
    facts: jsonb("facts").$type<Record<string, unknown>>().notNull().default({}),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.mode, table.module, table.zohoRecordId] }),
    index("zoho_catalogue_sync_record_seen_idx").on(table.mode, table.module, table.lastSeenAt),
  ],
);
