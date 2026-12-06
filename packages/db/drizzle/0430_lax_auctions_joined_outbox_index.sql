-- At most one "joined via LAX Auctions" event per account, so it can only be written once and only
-- when the account is created. Additive: an index on the identity outbox; nothing reads this event
-- type yet. The collapse keeps the earliest event if a duplicate ever existed.
DELETE FROM "identity_lifecycle_outbox" o
USING "identity_lifecycle_outbox" keep
WHERE o.event_type = 'user.lax_auctions_joined'
  AND keep.event_type = 'user.lax_auctions_joined'
  AND o.aggregate_type = keep.aggregate_type
  AND o.aggregate_id = keep.aggregate_id
  AND o.id > keep.id;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "identity_lifecycle_outbox_user_lax_auctions_joined_uid"
  ON "identity_lifecycle_outbox" ("aggregate_type", "aggregate_id")
  WHERE event_type = 'user.lax_auctions_joined';
