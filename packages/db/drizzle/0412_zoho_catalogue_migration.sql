-- Zoho catalogue master, migration of existing print runs (design: docs/design/zoho-catalogue-master.md,
-- section 4, PR 3). The report of the one-off cut-over scripts, never the catalogue itself:
--   zoho_catalogue_migration_run      one row per run of zoho:catalogue-master-migrate (dry run or
--                                     apply) or zoho:catalogue-master-revert (dry run or apply): when
--                                     it ran, how it ended and its counts by class.
--   zoho_catalogue_migration_outcome  one row per LAX print run (its class and the Zoho writes it
--                                     planned or made, with Zoho's values before them) and per other
--                                     finding (Zoho records no LAX run claims, ledgers, SKUs). The
--                                     revert reads the apply's "before" values from here.
-- Only the worker writes them; nothing is purged (the cut-over is kept as its own record).
-- Additive: the running release does not read these tables.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_migration_run" (
  "run_id" text PRIMARY KEY NOT NULL,
  "step" text NOT NULL,
  "status" text NOT NULL,
  "started_at" timestamp with time zone NOT NULL,
  "finished_at" timestamp with time zone,
  "summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
  CONSTRAINT "zoho_catalogue_migration_run_step_check" CHECK (
    "step" IN ('migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply')
  ),
  CONSTRAINT "zoho_catalogue_migration_run_status_check" CHECK (
    "status" IN ('running', 'finished', 'refused', 'failed')
  ),
  CONSTRAINT "zoho_catalogue_migration_run_summary_object" CHECK (jsonb_typeof("summary") = 'object')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_migration_run_step_started_idx"
  ON "zoho_catalogue_migration_run" ("step", "started_at" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_migration_outcome" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "run_id" text NOT NULL,
  "step" text NOT NULL,
  "subject" text NOT NULL,
  "class" text,
  "finding" text,
  "lax_artwork_id" text,
  "zoho_record_id" text,
  "code" text,
  "title" text,
  "detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "error" text,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "zoho_catalogue_migration_outcome_step_check" CHECK (
    "step" IN ('migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply')
  ),
  CONSTRAINT "zoho_catalogue_migration_outcome_class_check" CHECK (
    "class" IS NULL OR "class" IN (
      'matched', 'matched_fill', 'matched_open_convert', 'matched_differs',
      'lax_only', 'zoho_only', 'ambiguous', 'blocked'
    )
  ),
  CONSTRAINT "zoho_catalogue_migration_outcome_class_or_finding" CHECK (
    "class" IS NOT NULL OR "finding" IS NOT NULL
  ),
  CONSTRAINT "zoho_catalogue_migration_outcome_detail_object" CHECK (jsonb_typeof("detail") = 'object')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "zoho_catalogue_migration_outcome_run_subject_uid"
  ON "zoho_catalogue_migration_outcome" ("run_id", "subject");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_migration_outcome_step_recorded_idx"
  ON "zoho_catalogue_migration_outcome" ("step", "recorded_at", "id");
