-- Rollback for 0409_bid_home_setting. Roll back the application release first: the previous
-- release neither reads nor writes the table. The chosen selling picture is dropped with it and
-- the home selling band then shows its placeholder when nothing else can fill it, as before.
BEGIN;

SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "bid_home_setting";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813579200000;

COMMIT;
