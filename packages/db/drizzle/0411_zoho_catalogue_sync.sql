-- Zoho catalogue master, inbound sync in dry run (design: docs/design/zoho-catalogue-master.md,
-- PR 2). What the sync would do with originals (Products) and print runs (Print_Products), never
-- the catalogue itself: in dry run nothing is written to Zoho or to LAX's catalogue tables.
--   zoho_catalogue_sync_state    the newest Zoho modified time the 15-minute check has read, one
--                                row per Zoho module and mode.
--   zoho_catalogue_sync_outcome  the result for each record in a pass or a notice: create, update,
--                                unchanged, hold, skipped or stale, with the holds and the codes
--                                LAX would issue.
--   zoho_catalogue_sync_run      one row per incremental or nightly pass: how it ended (finished,
--                                stopped at the credit floor, a Zoho scope missing, failed) and
--                                how much it read. LAX Admin's Last check reads it.
--   zoho_catalogue_sync_record   one row per Zoho record the sync has read: the newest Modified_Time
--                                already assessed (a pass or notice that reads the same version
--                                again skips it), when a pass last saw it, and when a nightly pass
--                                found it deleted in Zoho. Bounded by the number of Zoho records.
-- The worker purges outcomes and passes after their retention (zoho.md); its grant to remove rows
-- covers those two tables only.
-- Additive: the running release does not read these tables.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_sync_state" (
  "module" text NOT NULL,
  "mode" text NOT NULL,
  "watermark" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "zoho_catalogue_sync_state_pk" PRIMARY KEY ("module", "mode"),
  CONSTRAINT "zoho_catalogue_sync_state_module_check" CHECK ("module" IN ('Products', 'Print_Products')),
  CONSTRAINT "zoho_catalogue_sync_state_mode_check" CHECK ("mode" IN ('dry_run'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_sync_outcome" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "run_id" text NOT NULL,
  "mode" text NOT NULL,
  "module" text NOT NULL,
  "zoho_record_id" text NOT NULL,
  "code" text,
  "title" text,
  "outcome" text NOT NULL,
  "reason" text,
  "holds" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "zoho_modified_at" timestamp with time zone,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "zoho_catalogue_sync_outcome_mode_check" CHECK ("mode" IN ('dry_run')),
  CONSTRAINT "zoho_catalogue_sync_outcome_module_check" CHECK ("module" IN ('Products', 'Print_Products')),
  CONSTRAINT "zoho_catalogue_sync_outcome_outcome_check" CHECK (
    "outcome" IN ('create', 'update', 'unchanged', 'hold', 'skipped', 'stale')
  ),
  CONSTRAINT "zoho_catalogue_sync_outcome_holds_array" CHECK (jsonb_typeof("holds") = 'array')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "zoho_catalogue_sync_outcome_run_record_uid"
  ON "zoho_catalogue_sync_outcome" ("run_id", "module", "zoho_record_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_sync_outcome_run_outcome_idx"
  ON "zoho_catalogue_sync_outcome" ("run_id", "outcome");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_sync_outcome_recorded_idx"
  ON "zoho_catalogue_sync_outcome" ("recorded_at" DESC, "id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_sync_run" (
  "run_id" text PRIMARY KEY NOT NULL,
  "kind" text NOT NULL,
  "mode" text NOT NULL,
  "status" text NOT NULL,
  "started_at" timestamp with time zone NOT NULL,
  "finished_at" timestamp with time zone,
  "read_products" integer DEFAULT 0 NOT NULL,
  "read_print_products" integer DEFAULT 0 NOT NULL,
  "credits_remaining" integer,
  "detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
  CONSTRAINT "zoho_catalogue_sync_run_kind_check" CHECK ("kind" IN ('incremental', 'nightly')),
  CONSTRAINT "zoho_catalogue_sync_run_mode_check" CHECK ("mode" IN ('dry_run')),
  CONSTRAINT "zoho_catalogue_sync_run_status_check" CHECK (
    "status" IN ('running', 'finished', 'stopped_credit_floor', 'scope_missing', 'failed')
  ),
  CONSTRAINT "zoho_catalogue_sync_run_counts_check" CHECK (
    "read_products" >= 0 AND "read_print_products" >= 0
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_sync_run_kind_started_idx"
  ON "zoho_catalogue_sync_run" ("kind", "started_at" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_sync_record" (
  "mode" text NOT NULL,
  "module" text NOT NULL,
  "zoho_record_id" text NOT NULL,
  "assessed_modified_at" timestamp with time zone,
  "last_seen_at" timestamp with time zone NOT NULL,
  "gone_at" timestamp with time zone,
  "facts" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "zoho_catalogue_sync_record_pk" PRIMARY KEY ("mode", "module", "zoho_record_id"),
  CONSTRAINT "zoho_catalogue_sync_record_mode_check" CHECK ("mode" IN ('dry_run')),
  CONSTRAINT "zoho_catalogue_sync_record_module_check" CHECK ("module" IN ('Products', 'Print_Products')),
  CONSTRAINT "zoho_catalogue_sync_record_facts_object" CHECK (jsonb_typeof("facts") = 'object')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_sync_record_seen_idx"
  ON "zoho_catalogue_sync_record" ("mode", "module", "last_seen_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_sync_run_started_idx"
  ON "zoho_catalogue_sync_run" ("started_at");
