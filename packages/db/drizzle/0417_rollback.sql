-- Rollback for 0417_handbags_accessories_category. Removes the row only while nothing uses it: a
-- lot, sale or artist already filed under Handbags & accessories keeps it (their foreign keys
-- would refuse the delete). Buyer interest rows are removed first, as 0138_rollback does.
BEGIN;

DELETE FROM "user_category_interest"
WHERE "category_id" IN (
  SELECT "id" FROM "category"
  WHERE ("id", "slug") = ('c1000020-0000-4000-8000-000000000020', 'handbags-accessories')
);

DELETE FROM "category" c
WHERE (c."id", c."slug") = ('c1000020-0000-4000-8000-000000000020', 'handbags-accessories')
  AND NOT EXISTS (SELECT 1 FROM "lot_categories" WHERE "category_id" = c."id")
  AND NOT EXISTS (SELECT 1 FROM "sale_categories" WHERE "category_id" = c."id")
  AND NOT EXISTS (SELECT 1 FROM "artist_categories" WHERE "category_id" = c."id");

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814270400000;

COMMIT;
