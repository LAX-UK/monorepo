-- A refund Stripe failed could be put back in the queue but never sent again: the retry kept the
-- Stripe refund id (the submission job only picks refunds without one) and Stripe returns the same
-- failed refund for a repeated idempotency key. The generation counts how many times the refund
-- has been re-sent after Stripe failed it; it goes into the Stripe idempotency key and metadata,
-- so each attempt is a new Stripe request and a late event about an older attempt can be told
-- apart. Existing rows start at 0, which keeps the key they were already sent with.
ALTER TABLE "shop_refund" ADD COLUMN IF NOT EXISTS "submit_generation" integer DEFAULT 0 NOT NULL;
ALTER TABLE "shop_refund" ADD CONSTRAINT "shop_refund_submit_generation_nonnegative" CHECK ("submit_generation" >= 0);
