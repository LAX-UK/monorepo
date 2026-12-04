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
-- The ledger is seeded from the paddles registrations hold now. Re-running changes nothing.
-- Additive: the running release neither reads nor writes either. api_app reads, adds and updates
-- ledger rows and never deletes them (db:roles); worker_app has no access.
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
  CONSTRAINT "sale_paddle_number_check" CHECK ("paddle_number" > 0),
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
  CHECK ("origin" IN ('requested', 'desk', 'automatic'));
--> statement-breakpoint
INSERT INTO "sale_paddle" ("sale_id", "paddle_number", "registration_id", "assigned_at")
SELECT "sale_id", "paddle_number", "id", COALESCE("checked_in_at", "decided_at", "requested_at")
  FROM "sale_registration"
  WHERE "paddle_number" IS NOT NULL
ON CONFLICT ("sale_id", "paddle_number") DO NOTHING;
