-- Who connected a Zoho Books organisation, when, for which legal entity, and a counter that changes
-- with every write to the connection. Additive: every new column is nullable or has a default, so
-- the running release (which neither reads nor writes the table) is unaffected, and no token column
-- changes. One organisation per legal entity: a partial unique index refuses a second connection
-- for the same entity (rows with no entity, such as those the token store creates, are exempt). `row_version` is the compare-and-set version of the token store: a refresh that began
-- before a reconnect cannot overwrite the new connection.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "zoho_books_connection"
  ADD COLUMN IF NOT EXISTS "organization_name" text,
  ADD COLUMN IF NOT EXISTS "legal_entity" text,
  ADD COLUMN IF NOT EXISTS "connected_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "connected_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "last_refreshed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "row_version" bigint DEFAULT 1 NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "zoho_books_connection"
    ADD CONSTRAINT "zoho_books_connection_legal_entity_chk"
    CHECK ("legal_entity" IS NULL OR "legal_entity" IN ('london_auction_xchange', 'london_art_exchange'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "zoho_books_connection_legal_entity_uq"
  ON "zoho_books_connection" ("legal_entity")
  WHERE "legal_entity" IS NOT NULL;
