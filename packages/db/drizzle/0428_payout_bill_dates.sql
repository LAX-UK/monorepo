-- When a payout's Books bill is dated, and which version of its bill is the live one.
--
-- A payout used to be billed the day it was created. An open payout now keeps taking lines for days
-- and is billed once, when it stops taking them, so its bill is dated that day instead. Three
-- columns, all additive: the previous release neither reads nor writes them, and every row it
-- inserts is valid.
--   * frozen_at: the moment the payout left "scheduled". Set by the release that raises the bill at
--     that moment; empty while the payout is open or when it left before this release.
--   * bill_at_creation: true when the payout's bill was (or will be) dated the day the payout was
--     created, false when it is dated the day it was frozen. Defaults to true, which is what every
--     row the previous release inserts needs and what every row that exists today is, so no bill
--     already registered is ever dated differently when it is rebuilt (a payout paid later rebuilds
--     the same bill). The release that creates payouts for the open-payout model writes false.
--   * bill_version: 1 for a payout's own bill, 2 or more when the earlier bill was cancelled before
--     it was ever sent and the payout is billed again under a new reference. A cancelled reference
--     stays taken in Books, so a new bill needs a new reference; only the reviewed backfill raises
--     the version.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "frozen_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "bill_at_creation" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
-- A payout that is still open and has no bill yet (made after bills moved to the exit) is billed the
-- day it stops taking lines, not the day it was made. Without this an older open payout would be
-- billed with its creation date once the books are switched on. A payout that has a live bill keeps
-- true, so the bill it was registered with is rebuilt identically.
UPDATE "payout" SET "bill_at_creation" = false
 WHERE "status" = 'scheduled'
   AND NOT EXISTS (
     SELECT 1 FROM "accounting_document" d
      WHERE d."product" = 'bid' AND d."kind" = 'bill' AND d."state" <> 'cancelled'
        AND d."lax_reference" = 'LAX-BID-BILL-' || lower("payout"."id"::text));
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "bill_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_bill_version_check";
--> statement-breakpoint
ALTER TABLE "payout" ADD CONSTRAINT "payout_bill_version_check" CHECK ("bill_version" >= 1) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout" VALIDATE CONSTRAINT "payout_bill_version_check";
--> statement-breakpoint
ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_frozen_at_check";
--> statement-breakpoint
ALTER TABLE "payout" ADD CONSTRAINT "payout_frozen_at_check" CHECK ("frozen_at" IS NULL OR "status" <> 'scheduled') NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout" VALIDATE CONSTRAINT "payout_frozen_at_check";
