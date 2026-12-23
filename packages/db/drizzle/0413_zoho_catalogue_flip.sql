-- Zoho catalogue master, the flip (design: docs/design/zoho-catalogue-master.md, sections 3.1 to
-- 3.3 and 4.3, PR 3b). Additive: the running release neither reads nor writes what is new here,
-- and every new behaviour is behind ZOHO_PRINT_CATALOGUE_MODE (default off) and
-- PRINT_CATALOGUE_MASTER (default lax).
--   zoho_catalogue_sync_*             the inbound sync's reports, watermarks and ledger accept the
--                                     `live` mode as well as `dry_run`.
--   zoho_catalogue_migration_*        the revert's copy-back after the flip (4.3, "after step 9")
--                                     records its runs as copy_back_dry_run / copy_back_apply.
--   zoho_catalogue_hold               the hold store (3.3): one row per record, field, reason and
--                                     Zoho value LAX could not apply, with what it waits for. Open
--                                     while closed_at is null; closed rows are the record's history.
--   artwork_code_registry_*           LAX's artist, collection and maker code registries (10.2),
--                                     append-only: never updated or deleted. Backfilled from the
--                                     codes already issued by zoho:code-registry-backfill.
--   shop_artwork.frames_offered       the frames Zoho offers for a prints listing (Frames_Offered),
--                                     as applied by LAX; null until Zoho is the catalogue master.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_state" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_state_mode_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_state" ADD CONSTRAINT "zoho_catalogue_sync_state_mode_check" CHECK ("mode" IN ('dry_run', 'live'));
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_outcome" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_outcome_mode_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_outcome" ADD CONSTRAINT "zoho_catalogue_sync_outcome_mode_check" CHECK ("mode" IN ('dry_run', 'live'));
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_run" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_run_mode_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_run" ADD CONSTRAINT "zoho_catalogue_sync_run_mode_check" CHECK ("mode" IN ('dry_run', 'live'));
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_record" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_record_mode_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_sync_record" ADD CONSTRAINT "zoho_catalogue_sync_record_mode_check" CHECK ("mode" IN ('dry_run', 'live'));
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_migration_run" DROP CONSTRAINT IF EXISTS "zoho_catalogue_migration_run_step_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_migration_run" ADD CONSTRAINT "zoho_catalogue_migration_run_step_check" CHECK (
  "step" IN ('migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply', 'copy_back_dry_run', 'copy_back_apply')
);
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_migration_outcome" DROP CONSTRAINT IF EXISTS "zoho_catalogue_migration_outcome_step_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_migration_outcome" ADD CONSTRAINT "zoho_catalogue_migration_outcome_step_check" CHECK (
  "step" IN ('migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply', 'copy_back_dry_run', 'copy_back_apply')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "zoho_catalogue_hold" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "module" text NOT NULL,
  "zoho_record_id" text NOT NULL,
  "hold_key" text NOT NULL,
  "field" text NOT NULL,
  "reason" text NOT NULL,
  "zoho_value" jsonb,
  "lax_value" jsonb,
  "waits_for" text NOT NULL,
  "message" text NOT NULL,
  "scope_ref" text,
  "zoho_modified_at" timestamp with time zone,
  "opened_at" timestamp with time zone NOT NULL,
  "checked_at" timestamp with time zone NOT NULL,
  "closed_at" timestamp with time zone,
  "closed_by" text,
  CONSTRAINT "zoho_catalogue_hold_module_check" CHECK ("module" IN ('Products', 'Print_Products')),
  CONSTRAINT "zoho_catalogue_hold_waits_for_check" CHECK (
    "waits_for" IN ('zoho_edit', 'basket_closed', 'original_in_register', 'reservation_done')
  ),
  CONSTRAINT "zoho_catalogue_hold_closed_by_check" CHECK (
    ("closed_at" IS NULL AND "closed_by" IS NULL) OR
    ("closed_at" IS NOT NULL AND "closed_by" IN ('recheck_zoho', 'recheck_lax', 'record_gone'))
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "zoho_catalogue_hold_open_uid"
  ON "zoho_catalogue_hold" ("module", "zoho_record_id", "hold_key") WHERE "closed_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_hold_record_idx"
  ON "zoho_catalogue_hold" ("module", "zoho_record_id", "opened_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "zoho_catalogue_hold_waiting_idx"
  ON "zoho_catalogue_hold" ("waits_for", "scope_ref", "zoho_record_id") WHERE "closed_at" IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "artwork_code_registry_artist" (
  "code" text PRIMARY KEY NOT NULL,
  "zoho_artist_id" text NOT NULL,
  "name" text NOT NULL,
  "added_by" text NOT NULL,
  "added_at" timestamp with time zone NOT NULL,
  CONSTRAINT "artwork_code_registry_artist_code_check" CHECK ("code" ~ '^[A-Z]{2,3}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "artwork_code_registry_artist_zoho_uid"
  ON "artwork_code_registry_artist" ("zoho_artist_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "artwork_code_registry_collection" (
  "artist_code" text NOT NULL REFERENCES "artwork_code_registry_artist" ("code") ON DELETE RESTRICT,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "added_by" text NOT NULL,
  "added_at" timestamp with time zone NOT NULL,
  CONSTRAINT "artwork_code_registry_collection_pk" PRIMARY KEY ("artist_code", "code"),
  CONSTRAINT "artwork_code_registry_collection_code_check" CHECK ("code" ~ '^[A-Z0-9]{2,4}$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "artwork_code_registry_maker" (
  "code" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "added_by" text NOT NULL,
  "added_at" timestamp with time zone NOT NULL,
  CONSTRAINT "artwork_code_registry_maker_code_check" CHECK ("code" ~ '^[A-Z0-9]{2,4}$' AND "code" <> 'GEN')
);
--> statement-breakpoint
ALTER TABLE "shop_artwork" ADD COLUMN IF NOT EXISTS "frames_offered" text[];
