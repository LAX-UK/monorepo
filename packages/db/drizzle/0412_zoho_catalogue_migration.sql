-- Zoho catalogue master, migration of existing print runs (design: docs/design/zoho-catalogue-master.md,
-- section 4, PR 3). The report of the one-off cut-over scripts, never the catalogue itself:
--   zoho_catalogue_migration_run      one row per run of zoho:catalogue-master-migrate (dry run or
--                                     apply) or zoho:catalogue-master-revert (dry run or apply): when
--                                     it ran, how it ended and its counts by class.
--   zoho_catalogue_migration_outcome  one row per LAX print run (its class and the Zoho writes it
--                                     planned or made, with Zoho's values before them) and per other
--                                     finding (Zoho records no LAX run claims, ledgers, SKUs). The
--                                     revert reads the apply's "before" values from here.
--   zoho_catalogue_migration_journal  the apply's write-ahead journal: one row per field of every
--                                     Zoho write, with Zoho's value before it, committed BEFORE the
--                                     write is sent and marked written or failed after it. A crash
--                                     between the two leaves the row "planned"; the revert reads
--                                     Zoho to tell whether it landed. The revert restores from here.
--   zoho_catalogue_cutover_worker     each running worker's Zoho print modes as it runs them (the
--                                     print group mirror's effective mode, the fulfilment and the
--                                     inbound catalogue modes), refreshed while it runs. The apply
--                                     and the revert check these, never the operator's own shell.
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
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_migration_journal" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "run_id" text NOT NULL,
  "lax_artwork_id" text NOT NULL,
  "target_kind" text NOT NULL,
  "target_ref" text,
  "field" text NOT NULL,
  "before_value" jsonb NOT NULL,
  "planned_value" jsonb NOT NULL,
  "state" text NOT NULL,
  "error" text,
  "planned_at" timestamp with time zone NOT NULL,
  "settled_at" timestamp with time zone,
  CONSTRAINT "zoho_catalogue_migration_journal_target_kind_check" CHECK (
    "target_kind" IN ('print_run', 'ledger')
  ),
  CONSTRAINT "zoho_catalogue_migration_journal_state_check" CHECK (
    "state" IN ('planned', 'written', 'failed')
  ),
  CONSTRAINT "zoho_catalogue_migration_journal_ledger_ref" CHECK (
    "target_kind" <> 'ledger' OR "target_ref" IS NOT NULL
  ),
  CONSTRAINT "zoho_catalogue_migration_journal_values_object" CHECK (
    jsonb_typeof("before_value") = 'object' AND jsonb_typeof("planned_value") = 'object'
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "zoho_catalogue_migration_journal_run_field_uid"
  ON "zoho_catalogue_migration_journal" ("run_id", "lax_artwork_id", "target_kind", "field");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_migration_journal_planned_idx"
  ON "zoho_catalogue_migration_journal" ("planned_at", "id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_cutover_worker" (
  "instance_id" text PRIMARY KEY NOT NULL,
  "fulfilment_mode" text NOT NULL,
  "group_mode" text NOT NULL,
  "catalogue_mode" text NOT NULL,
  "started_at" timestamp with time zone NOT NULL,
  "seen_at" timestamp with time zone NOT NULL,
  CONSTRAINT "zoho_catalogue_cutover_worker_fulfilment_mode_check" CHECK (
    "fulfilment_mode" IN ('off', 'dry_run', 'live')
  ),
  CONSTRAINT "zoho_catalogue_cutover_worker_group_mode_check" CHECK (
    "group_mode" IN ('off', 'dry_run', 'shadow', 'live')
  ),
  CONSTRAINT "zoho_catalogue_cutover_worker_catalogue_mode_check" CHECK (
    "catalogue_mode" IN ('off', 'dry_run', 'live')
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_cutover_worker_seen_idx"
  ON "zoho_catalogue_cutover_worker" ("seen_at" DESC);
