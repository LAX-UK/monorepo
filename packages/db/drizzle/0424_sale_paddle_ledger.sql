-- One paddle number per bidder in a sale, never passed to anyone else in that sale. Today the
-- number lives only on the registration, so clearing it frees it for the next bidder, and two
-- allocators pick numbers by different rules.
--
-- "sale_paddle" records every number ever held in a sale. Its primary key is what makes "never
-- reused within a sale" a database guarantee; sale_registration.paddle_number stays the current
-- number, so every reader keeps working. A row is released (released_at, released_reason) when its
-- holder gives the number up, and stays. The registration link is set to null if the registration
-- is deleted, so the number still counts as used and the row holds no personal data.
--
-- "sale_registration.origin" says how a registration came to exist: requested (the bidder asked),
-- desk (staff checked the bidder in) or automatic (made for a bidder who needs no registration).
-- Existing rows read "requested". A constant default, so the table is not rewritten.
--
-- A paddle number is 1 to 99999 (the application accepts 100 to 99999). The range is a CHECK on
-- sale_registration.paddle_number and on the ledger. Each is added NOT VALID, then validated in
-- this migration. If a row already holds a number outside the range, that constraint stays NOT
-- VALID and a notice says so: it still refuses any new or changed row outside the range, the old
-- row is left as it is, and an update to that row (for instance checking the bidder in again) is
-- refused until staff give it a number inside the range.
--
-- The ledger is seeded from the paddles registrations hold now. Re-running changes nothing. While
-- the previous release is still running (the migration runs first, and after an image-only
-- rollback) it changes registration paddles without writing the ledger; the allocator in this
-- release reconciles the ledger from the registrations under the sale lock before it picks.
-- Additive: the previous release neither reads nor writes either table. api_app reads, adds and
-- updates ledger rows and never deletes them (db:roles); worker_app has no access.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sale_paddle" (
  "sale_id" uuid NOT NULL,
  "paddle_number" integer NOT NULL,
  "registration_id" uuid,
  "assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
  "released_at" timestamp with time zone,
  "released_reason" text,
  CONSTRAINT "sale_paddle_sale_id_paddle_number_pk" PRIMARY KEY ("sale_id", "paddle_number"),
  CONSTRAINT "sale_paddle_released_check"
    CHECK (("released_at" IS NULL) = ("released_reason" IS NULL)),
  CONSTRAINT "sale_paddle_sale_id_sale_id_fk"
    FOREIGN KEY ("sale_id") REFERENCES "public"."sale"("id") ON DELETE cascade,
  CONSTRAINT "sale_paddle_registration_id_sale_registration_id_fk"
    FOREIGN KEY ("registration_id") REFERENCES "public"."sale_registration"("id") ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sale_paddle_registration_idx" ON "sale_paddle" ("registration_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sale_paddle_held_registration_uidx"
  ON "sale_paddle" ("registration_id")
  WHERE "registration_id" IS NOT NULL AND "released_at" IS NULL;
--> statement-breakpoint
ALTER TABLE "sale_registration" ADD COLUMN IF NOT EXISTS "origin" text DEFAULT 'requested' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sale_registration" DROP CONSTRAINT IF EXISTS "sale_registration_origin_check";
--> statement-breakpoint
ALTER TABLE "sale_registration" ADD CONSTRAINT "sale_registration_origin_check"
  CHECK ("origin" IN ('requested', 'desk', 'automatic')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "sale_registration" VALIDATE CONSTRAINT "sale_registration_origin_check";
--> statement-breakpoint
INSERT INTO "sale_paddle" ("sale_id", "paddle_number", "registration_id", "assigned_at")
SELECT "sale_id", "paddle_number", "id", COALESCE("checked_in_at", "decided_at", "requested_at")
  FROM "sale_registration"
  WHERE "paddle_number" IS NOT NULL
ON CONFLICT ("sale_id", "paddle_number") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "sale_registration" DROP CONSTRAINT IF EXISTS "sale_registration_paddle_number_range_check";
--> statement-breakpoint
ALTER TABLE "sale_registration" ADD CONSTRAINT "sale_registration_paddle_number_range_check"
  CHECK ("paddle_number" IS NULL OR "paddle_number" BETWEEN 1 AND 99999) NOT VALID;
--> statement-breakpoint
ALTER TABLE "sale_paddle" DROP CONSTRAINT IF EXISTS "sale_paddle_number_check";
--> statement-breakpoint
ALTER TABLE "sale_paddle" ADD CONSTRAINT "sale_paddle_number_check"
  CHECK ("paddle_number" BETWEEN 1 AND 99999) NOT VALID;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "sale_registration"
     WHERE "paddle_number" IS NOT NULL AND "paddle_number" NOT BETWEEN 1 AND 99999
  ) THEN
    ALTER TABLE "sale_registration" VALIDATE CONSTRAINT "sale_registration_paddle_number_range_check";
  ELSE
    RAISE NOTICE 'sale_registration holds paddle numbers outside 1-99999; the range check stays NOT VALID';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "sale_paddle" WHERE "paddle_number" NOT BETWEEN 1 AND 99999) THEN
    ALTER TABLE "sale_paddle" VALIDATE CONSTRAINT "sale_paddle_number_check";
  ELSE
    RAISE NOTICE 'sale_paddle holds paddle numbers outside 1-99999; the range check stays NOT VALID';
  END IF;
END $$;
