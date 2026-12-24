-- The "closing soon" email covers several lots in one message, but the email outbox holds one
-- once-only key per email (the lead lot's). Until now the other lots relied on a 3-day cache
-- ledger, so a cache flush could email a listed lot a second time. This keeps one durable row per
-- person and lot the email has covered, whether it led the email or sat in its list.
--
-- One new table, nothing existing changes, so the running release is unaffected. Rows go with
-- their person or lot (ON DELETE CASCADE).
--
-- Roles (db:roles): api_app (which builds and queues the email) adds and reads rows and never
-- changes or deletes one. worker_app has no access: it only stages the alert rows.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "closing_soon_email_lot" (
  "user_id" text NOT NULL,
  "lot_id" uuid NOT NULL,
  "email_key" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "closing_soon_email_lot_pk" PRIMARY KEY ("user_id", "lot_id"),
  CONSTRAINT "closing_soon_email_lot_user_id_user_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade,
  CONSTRAINT "closing_soon_email_lot_lot_id_lot_id_fk"
    FOREIGN KEY ("lot_id") REFERENCES "public"."lot"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "closing_soon_email_lot_lot_idx" ON "closing_soon_email_lot" ("lot_id");
