-- Rollback for 0413_zoho_catalogue_flip. Roll back the application release first: the previous
-- release neither reads nor writes what 0413 adds. Run the revert of the flip first if the inbound
-- print sync was ever live (docs/integrations/zoho.md, "Revert after the flip"): the holds and the
-- frames Zoho offers are lost here, and the live reports are deleted so the dry-run-only checks can
-- come back. The code registries are lost; the dry run derives them from the register again.
BEGIN;

SET LOCAL lock_timeout = '30s';
ALTER TABLE "shop_artwork" DROP COLUMN IF EXISTS "frames_offered";
DROP TABLE IF EXISTS "artwork_code_registry_maker";
DROP TABLE IF EXISTS "artwork_code_registry_collection";
DROP TABLE IF EXISTS "artwork_code_registry_artist";
DROP TABLE IF EXISTS "zoho_catalogue_hold";

-- The report tables of 0411 and 0412 are changed only where they still exist (a rollback past
-- them has already dropped them).
DO $$
BEGIN
  IF to_regclass('public.zoho_catalogue_migration_outcome') IS NOT NULL THEN
    DELETE FROM "zoho_catalogue_migration_outcome" WHERE "step" IN ('copy_back_dry_run', 'copy_back_apply');
    ALTER TABLE "zoho_catalogue_migration_outcome" DROP CONSTRAINT IF EXISTS "zoho_catalogue_migration_outcome_step_check";
    ALTER TABLE "zoho_catalogue_migration_outcome" ADD CONSTRAINT "zoho_catalogue_migration_outcome_step_check" CHECK (
      "step" IN ('migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply')
    );
  END IF;
  IF to_regclass('public.zoho_catalogue_migration_run') IS NOT NULL THEN
    DELETE FROM "zoho_catalogue_migration_run" WHERE "step" IN ('copy_back_dry_run', 'copy_back_apply');
    ALTER TABLE "zoho_catalogue_migration_run" DROP CONSTRAINT IF EXISTS "zoho_catalogue_migration_run_step_check";
    ALTER TABLE "zoho_catalogue_migration_run" ADD CONSTRAINT "zoho_catalogue_migration_run_step_check" CHECK (
      "step" IN ('migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply')
    );
  END IF;
  IF to_regclass('public.zoho_catalogue_sync_outcome') IS NOT NULL THEN
    DELETE FROM "zoho_catalogue_sync_outcome" WHERE "mode" = 'live';
    ALTER TABLE "zoho_catalogue_sync_outcome" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_outcome_mode_check";
    ALTER TABLE "zoho_catalogue_sync_outcome" ADD CONSTRAINT "zoho_catalogue_sync_outcome_mode_check" CHECK ("mode" IN ('dry_run'));
  END IF;
  IF to_regclass('public.zoho_catalogue_sync_run') IS NOT NULL THEN
    DELETE FROM "zoho_catalogue_sync_run" WHERE "mode" = 'live';
    ALTER TABLE "zoho_catalogue_sync_run" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_run_mode_check";
    ALTER TABLE "zoho_catalogue_sync_run" ADD CONSTRAINT "zoho_catalogue_sync_run_mode_check" CHECK ("mode" IN ('dry_run'));
  END IF;
  IF to_regclass('public.zoho_catalogue_sync_record') IS NOT NULL THEN
    DELETE FROM "zoho_catalogue_sync_record" WHERE "mode" = 'live';
    ALTER TABLE "zoho_catalogue_sync_record" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_record_mode_check";
    ALTER TABLE "zoho_catalogue_sync_record" ADD CONSTRAINT "zoho_catalogue_sync_record_mode_check" CHECK ("mode" IN ('dry_run'));
  END IF;
  IF to_regclass('public.zoho_catalogue_sync_state') IS NOT NULL THEN
    DELETE FROM "zoho_catalogue_sync_state" WHERE "mode" = 'live';
    ALTER TABLE "zoho_catalogue_sync_state" DROP CONSTRAINT IF EXISTS "zoho_catalogue_sync_state_mode_check";
    ALTER TABLE "zoho_catalogue_sync_state" ADD CONSTRAINT "zoho_catalogue_sync_state_mode_check" CHECK ("mode" IN ('dry_run'));
  END IF;
END $$;
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813924800000;

COMMIT;
