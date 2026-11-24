-- Handbags & accessories, LAX Bid department 14 (docs/design/bid-home-ux.md, Q1). Its category row
-- existed only in the dev and demo seeds, which never run in production, so the department had no
-- row behind it: the home page left it out and staff could not pick it on a lot. Jewellery, the
-- other new department, has had its row since 0138.
-- Same id as the dev seed. The slug is the one @auction/domain matches on. A row staff already
-- made by hand under that slug is left as it is.
INSERT INTO "category" ("id", "name", "slug", "sort_order")
VALUES ('c1000020-0000-4000-8000-000000000020', 'Handbags & accessories', 'handbags-accessories', 20)
ON CONFLICT DO NOTHING;
