-- At most one "joined via LAX Auctions" event per account, so it can only be written once and only
-- when the account is created. Additive: an index on the identity outbox; nothing reads this event
-- type yet and none exists, so the index starts empty. The first DO block below still stops the
-- migration with a clear message if a duplicate is ever found, rather than the bare unique
-- violation of the index build; this migration never deletes outbox rows.
--
-- Building it. The migration runner is transactional, so this is a plain CREATE UNIQUE INDEX. On
-- deploy the migrate job builds it first with CREATE INDEX CONCURRENTLY from
-- drizzle/online/0430_lax_auctions_joined_outbox_index.sql (see docs/runbooks/online-index-builds.md);
-- this migration then finds it and does nothing. The second DO block refuses an INVALID index left
-- by a failed concurrent build (IF NOT EXISTS would otherwise keep it, and nothing would use it):
-- drop it and build again. lock_timeout stops the build queueing every writer behind a long
-- transaction. Grants are unchanged (indexes need none).
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM "identity_lifecycle_outbox"
     WHERE "event_type" = 'user.lax_auctions_joined'
     GROUP BY "aggregate_type", "aggregate_id"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'identity_lifecycle_outbox holds duplicate user.lax_auctions_joined events for one account; resolve them before adding identity_lifecycle_outbox_user_lax_auctions_joined_uid'
      USING ERRCODE = 'unique_violation';
  END IF;
END
$$;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.oid = to_regclass('public.identity_lifecycle_outbox_user_lax_auctions_joined_uid')
       AND NOT i.indisvalid
  ) THEN
    RAISE EXCEPTION 'identity_lifecycle_outbox_user_lax_auctions_joined_uid exists but is INVALID (a failed concurrent build); drop it and build it again'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "identity_lifecycle_outbox_user_lax_auctions_joined_uid"
  ON "identity_lifecycle_outbox" ("aggregate_type", "aggregate_id")
  WHERE event_type = 'user.lax_auctions_joined';
