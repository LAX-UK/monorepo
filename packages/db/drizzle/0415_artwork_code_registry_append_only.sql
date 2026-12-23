-- LAX's code registries (0413) are append-only for every role, the owner included: an artist,
-- collection or maker code is never renamed, moved or removed once added, because stock codes
-- are, or may be, issued under it (design zoho-catalogue-master 10.2). The application roles
-- already have no UPDATE or DELETE (migrate-roles); these triggers keep that true even if a
-- grant is ever widened, and refuse TRUNCATE too. Adding (INSERT) is unchanged.
CREATE OR REPLACE FUNCTION artwork_code_registry_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: a code is never renamed or removed (% refused)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "artwork_code_registry_artist_append_only" ON "artwork_code_registry_artist";
--> statement-breakpoint
CREATE TRIGGER "artwork_code_registry_artist_append_only"
  BEFORE UPDATE OR DELETE ON "artwork_code_registry_artist"
  FOR EACH ROW EXECUTE FUNCTION artwork_code_registry_append_only();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "artwork_code_registry_artist_no_truncate" ON "artwork_code_registry_artist";
--> statement-breakpoint
CREATE TRIGGER "artwork_code_registry_artist_no_truncate"
  BEFORE TRUNCATE ON "artwork_code_registry_artist"
  FOR EACH STATEMENT EXECUTE FUNCTION artwork_code_registry_append_only();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "artwork_code_registry_collection_append_only" ON "artwork_code_registry_collection";
--> statement-breakpoint
CREATE TRIGGER "artwork_code_registry_collection_append_only"
  BEFORE UPDATE OR DELETE ON "artwork_code_registry_collection"
  FOR EACH ROW EXECUTE FUNCTION artwork_code_registry_append_only();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "artwork_code_registry_collection_no_truncate" ON "artwork_code_registry_collection";
--> statement-breakpoint
CREATE TRIGGER "artwork_code_registry_collection_no_truncate"
  BEFORE TRUNCATE ON "artwork_code_registry_collection"
  FOR EACH STATEMENT EXECUTE FUNCTION artwork_code_registry_append_only();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "artwork_code_registry_maker_append_only" ON "artwork_code_registry_maker";
--> statement-breakpoint
CREATE TRIGGER "artwork_code_registry_maker_append_only"
  BEFORE UPDATE OR DELETE ON "artwork_code_registry_maker"
  FOR EACH ROW EXECUTE FUNCTION artwork_code_registry_append_only();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "artwork_code_registry_maker_no_truncate" ON "artwork_code_registry_maker";
--> statement-breakpoint
CREATE TRIGGER "artwork_code_registry_maker_no_truncate"
  BEFORE TRUNCATE ON "artwork_code_registry_maker"
  FOR EACH STATEMENT EXECUTE FUNCTION artwork_code_registry_append_only();
