-- Bid's record of who has used LAX Auctions: one row per person, keyed by the Identity subject id,
-- with when their account was created during a LAX Auctions sign-in and the first and latest time
-- LAX Account signed them in there. Nothing else about the person is stored.
--
-- Additive: a new table that the previous release neither reads nor writes. No foreign key, because
-- the joined event can arrive before Bid has provisioned the profile; the row is deleted explicitly
-- when the account is erased or merged away.
--
-- Checks: a row states at least one fact; first and last sign-in are set together; last is never
-- before first.
--
-- Roles (db:roles): api_app inserts, reads and updates (the sign-in route); worker_app inserts,
-- reads, updates and deletes (the joined projector, merges and erasure). No other role has access.
--
-- The table is new and empty, so its indexes are built here rather than through the online index
-- step.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lax_auctions_use" (
  "subject_id" text PRIMARY KEY NOT NULL,
  "joined_at" timestamp with time zone,
  "first_signed_in_at" timestamp with time zone,
  "last_signed_in_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "lax_auctions_use_has_fact" CHECK ("joined_at" IS NOT NULL OR "first_signed_in_at" IS NOT NULL),
  CONSTRAINT "lax_auctions_use_sign_ins_together" CHECK (("first_signed_in_at" IS NULL) = ("last_signed_in_at" IS NULL)),
  CONSTRAINT "lax_auctions_use_sign_in_order" CHECK ("first_signed_in_at" IS NULL OR "last_signed_in_at" >= "first_signed_in_at")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lax_auctions_use_joined_idx" ON "lax_auctions_use" USING btree ("joined_at") WHERE "joined_at" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lax_auctions_use_first_signed_in_idx" ON "lax_auctions_use" USING btree ("first_signed_in_at") WHERE "first_signed_in_at" IS NOT NULL;
