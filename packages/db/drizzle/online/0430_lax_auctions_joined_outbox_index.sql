CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "identity_lifecycle_outbox_user_lax_auctions_joined_uid"
  ON "identity_lifecycle_outbox" ("aggregate_type", "aggregate_id")
  WHERE event_type = 'user.lax_auctions_joined';
