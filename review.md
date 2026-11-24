# Review: PR #1699 — Jewellery and Handbags & accessories as Bid departments 13 and 14

Reviewed head `635e9675` (base `d79fd5a8`) against `docs/design/bid-home-ux.md` on `main`, section 9 Q1, and the section 8 rules for Q1 ("There are no migrations, unless Q1 needs a category row. In that case use a seed or idempotent data step and follow the migration rules") and "Every PR provides" (screenshots at 1440/768/375/320, light and dark, for every state it touches). The PR body was read only after the code, and only to check its claims.

## Summary

The domain change is correct and small. `jewellery` and `handbags-accessories` are added as departments 13 and 14 with `displayStyle: "product"` and no two-face pairing. Both slugs match the ids in `apps/web/src/lib/marketing/sell-departments.ts` and what the admin category service would generate from the names. Every code consumer of `DEPARTMENTS` still behaves correctly. Tests and lints pass, and the new assertions fail without the change.

Three things stop it shipping as is:

1. Production never gets a `handbags-accessories` category. The spec asks for a seed or an idempotent data step, but the PR only touches the demo and dev seeds, which refuse to run against production.
2. The new 7-column desktop grid only fills evenly when exactly 14 tiles have pictures. In the state this PR's own demo seed produces (12 tiles), and today in production, it leaves a ragged 7 + 5 grid where there used to be two even rows of 6.
3. The screenshots come from a throwaway fixture page that shows a state no seed or environment can produce yet. The phone shots never show tiles 13 and 14, and there is no lot-page shot, although the lot page is the one real visual change (product → `angles-zoom`).

## Findings

1. **No production path for the Handbags & accessories category.** `packages/db/src/seed/demo/demo-full-seed.ts:214-219` and `packages/db/src/seed/dev/legacy-demo-seed.ts:2864-2869` are the only places that create `handbags-accessories`. Both are test- or local-only (`assertDemoSeedDatabase`; the legacy seed wipes the database). Jewellery is already in production through `packages/db/drizzle/0138_buyer_interest_categories.sql` / `0139_…sql` (id `c1000017-…`), but nothing creates Handbags there.
   - **Failure scenario:** after merge, production has department 14 in code but no row behind it. `buildDepartments` silently drops it from the home page (`apps/web/src/lib/home-sections/departments.ts:50-52`). Staff cannot pick it on a lot. Search has no filter for it. The PR body says "categories are admin-managed in production" but gives no exact step. If staff type "Handbags and accessories", `slugifyRecordKey` (`apps/api/src/services/category.service.ts:178`) produces `handbags-and-accessories`. That matches no department, so the department stays dead with no error anywhere. The dev seed also fixes id `c1000020-…`, so a hand-made production row gets a different id from every other environment.
   - **Fix:** add an idempotent data migration following the 0138 precedent, with a matching rollback:
     - `0416_handbags_accessories_category.sql`: `INSERT INTO "category" ("id","name","slug","sort_order") VALUES ('c1000020-0000-4000-8000-000000000020','Handbags & accessories','handbags-accessories',20) ON CONFLICT DO NOTHING;`
     - `0416_rollback.sql`: delete by `(id, slug)` pair, after deleting any `user_category_interest` rows for it, as `0138_rollback.sql` does.
     - Add the journal entry.

     Bare `ON CONFLICT DO NOTHING` also covers a row staff may already have created by hand under that slug. If the team really prefers the admin route, the PR must say exactly what to type: name "Handbags & accessories" in LAX Admin → Categories, giving slug `handbags-accessories`, top level, not archived. It should also say who does it and when. As it stands, the spec's "seed or idempotent data step" is met only for non-production databases.

2. **The `lg:grid-cols-7` grid is only even at exactly 14 tiles.** See `apps/web/src/components/sections/home/sections/home-departments.tsx:24`. Tiles appear only for departments with a category *and* a picture (staff hero image, or a photographed lot).
   - **Failure scenario:** `demo-full-seed.ts:214-219` creates Jewellery and Handbags with no `heroImageKey` and no lots, so the demo/test home page shows 12 tiles in 7 columns: a row of 7 and a row of 5. Before this PR it was two even rows of 6. Production is in the same state until both new departments get pictures (Jewellery has a row but, as far as the repo shows, no hero image). The PR body's "two even rows" holds only for the fixture page.
   - **Fix:** choose the column count from the number of tiles shown, not a constant. For example, a small map in the component: `≤12 → lg:grid-cols-6`, `13–14 → lg:grid-cols-7`, written out as literal class names so Tailwind keeps them. Add a unit or component test for 12 and for 14 tiles.

3. **Screenshots don't show the states the PR touches.** See `docs/pr-screenshots/q1-jewellery-handbags/`, which I opened myself.
   - `departments-*` and `card-*` were taken on an uncommitted fixture page: pastel placeholder squares, and drawn ring and handbag pictures for two departments that have no picture in any seed. So they show the one layout that can't happen yet, and hide the 12-tile layout from finding 2.
   - `departments-375-*` and `departments-320-*` show only Paintings and Sculpture at the start of the phone rail, so tiles 13 and 14 never appear at phone width.
   - `card-*` is correct but shows no change: every display style uses the same card frame (`packages/marketing-ui/src/lot-media/lot-card-media-frame.ts:35-41`, owner decision of 16 Nov).
   - The real visual change, a jewellery or handbag lot page going from `single` to `angles-zoom` with an "Angles" strip (`apps/web/src/lib/lot-page/lot-media-plan.ts:21-27`), has no screenshot at all.
   - **Fix:** retake the shots from the real home page on the demo seed, before and after any fix for finding 2. Scroll the phone rail to its end at 375 and 320. Add lot-page shots of a jewellery and a handbag lot with three or more images at 1440/768/375/320, in light and dark.

## Nits

- `packages/db/src/seed/dev/legacy-demo-seed.ts:2866` names the category "Handbags & Accessories". The domain label and the demo seed use "Handbags & accessories". The home page shows the domain label, but search filters and admin pickers show the database name, so the two environments will differ. Use the domain casing (the older rows' Title Case is a separate, existing inconsistency).
- `demo-full-seed.ts:214-219` inserts with no `archived: false` refresh. The twelve demo departments get `archived: false` re-applied on every run (line 210), but these two don't, so a locally archived Jewellery stays hidden after a reseed. Use `onConflictDoUpdate` on `slug` to set `archived: false` only, as for the twelve. The `sortOrder` written here (12, 13) also differs from 0138's Jewellery value (17); harmless, but untidy.
- `apps/web/src/lib/marketing/sell-departments.ts:139-153`: the two hidden sell entries still hand-copy `id`/`label` instead of `...departmentIdentity("jewellery")` and `...departmentIdentity("handbags-accessories")`. The file's own comment says the sell page "never keeps its own copy". Using the helper would remove the need for the new hidden-entries test, and would give the entries a `slug` ready for wizard pre-select when they are un-hidden.
- `home-departments.tsx:53`: `sizes="(max-width: 768px) 38vw, 14vw"` is too small for 769–1023px, where the grid is 3 across (about 30vw per tile). This was already wrong at 16vw before the PR, but this line is being touched anyway. Suggest `(max-width: 768px) 38vw, (max-width: 1024px) 30vw, 14vw`.
- At 1440 with 7 across, three labels wrap to two lines ("Design & decorative arts", "Books & manuscripts", "Handbags & accessories"), so a row's labels end at different heights. It is acceptable, but worth a look in the retaken screenshots.
- At 375, `card-375-*` truncates the estimate ("Estimate £2,000 –…"). This is existing card behaviour, not this PR's, but it shows on the new evidence.
- The PR body's first two screenshot links are malformed markdown (backticks inside the link target), so they don't render.
- Handbags is not a buyer-interest option (`packages/validators/src/category-interests.ts`). The spec doesn't ask for it, so this is not a defect; recording it so nobody assumes it's covered.

## Checked and correct

- **Domain list** (`packages/domain/src/departments.ts:49-50`): 14 entries with unique slugs. Both new departments are `product`, and neither has `pairsTwoFaces`, so a 2-image jewellery lot is not shown as obverse/reverse.
- **Slugs** match `sell-departments.ts` ids, `sell-department-icons.ts` keys, the 0138/0139 Jewellery row, and `slugifyRecordKey("Handbags & accessories") === "handbags-accessories"`. Neither slug is defined twice or in conflict anywhere: the database has `slug UNIQUE`, and no other category uses `handbags`, `accessories` or `handbags-and-accessories`. Dev id `c1000020-…` is unused elsewhere.
- **Home departments** (`apps/web/src/lib/home-sections/departments.ts`): the cap is raised to 14, so nothing is truncated. Archived categories and departments with no category or picture are still left out (`findDepartmentCategory`, `imageFor`).
- **Lot cards and lot media:** `buildLotMediaTreatmentIndex` picks up both slugs, and every card uses the same frame. On the lot page, product → `angles-zoom` (existing, tested in `lot-media-plan.test.ts`). Search (`app/(marketing)/search/page.tsx`), saleroom, watching, sell "recently sold" and the home lot grid all go through the same index.
- **Sell pages:** both entries stay `hidden`, so the grid, enquiry department options (`lib/private-sales/enquiry-values.ts`) and admin routing rows (`lib/admin/enquiries/enquiry-routing-rows.ts`) are unchanged. `departmentLabel` now resolves the two slugs to proper names. The `/sell/*` tailored pages use none of these slugs.
- **Marketing enquiry validator** (`packages/validators/src/marketing-enquiry.ts:43`) now accepts the two slugs from the API. They are unreachable from the form and route to the fallback rule, so this is harmless.
- **Search filters and admin category pickers** are database-driven (`listWithPublishedLots`, admin category list), so no code change is needed. Footer and mega menu link only to `/sell#departments` and don't list departments.
- **Alerts and interests:** Jewellery's interest id and slug are unchanged, and `user_category_interest` keys on category id. No change needed.
- **Zoho catalogue:** `packages/artwork-register-contracts/src/item-type.ts` keys on item types (`jewellery` → `JWL`), not on category or department slugs, and no code maps item type to category. Unaffected.
- **Seeds:** the changes touch only seed files. No production code path or schema changed. `demo-full-seed` is guarded by `assertDemoSeedDatabase`, and its new insert is `onConflictDoNothing`, so reruns are no-ops. The legacy dev seed wipes before inserting, so the plain insert is safe. Neither seed runs in production; see finding 1.
- **Tests fail without the change.** With `packages/domain/src/departments.ts` reverted to the base and the domain package rebuilt, these fail:
  - `departments.test.ts`: 3 tests (count of 14, jewellery is product, handbags is product).
  - `home-sections/departments.test.ts`: 2 tests.
  - `sell-departments.test.ts`: the hidden-entries test.

  The limit change is covered by "shows all fourteen" (it would cut the list to 12). Nothing tests the seed loop.
- **Card screenshots:** correct for what they claim, at all four widths in light and dark, with readable contrast in dark.

## Commands run

```
git fetch origin main pull/1699/head:pr1699 && git checkout pr1699
pnpm install --frozen-lockfile --prefer-offline
pnpm exec turbo run build --filter='@auction/domain...' --filter='@auction/validators...' --filter='@auction/marketing-ui^...' --filter='@auction/db^...' --filter='@auction/web^...' --concurrency=2
(packages/domain)       pnpm exec vitest run --maxWorkers=2        # 167 files, 3974 passed, 1 skipped
(packages/validators)   pnpm exec vitest run --maxWorkers=2        # 67 files, 711 passed
(packages/marketing-ui) pnpm exec vitest run --maxWorkers=2        # 119 files, 775 passed
(packages/db)           pnpm exec vitest run --maxWorkers=2 src/seed   # 16 passed, 1 skipped (DB integration)
(apps/web)              pnpm exec vitest run --maxWorkers=2 src/lib/home-sections src/lib/marketing src/lib/private-sales src/lib/admin/enquiries src/lib/lot-page src/lib/departments src/lib/onboarding src/components/marketing src/components/sections/home   # 159 files, 1084 passed, 10 skipped
git checkout d79fd5a8 -- packages/domain/src/departments.ts; rebuild domain; rerun domain + web department tests   # 3 + 3 fail, as expected; restored afterwards
pnpm exec biome check <changed .ts/.tsx files>                     # clean
pnpm run typecheck  (packages/domain, packages/db, apps/web)       # clean
(apps/web) pnpm run lint                                           # exit 0
pnpm --filter @auction/domain --filter @auction/db run lint        # exit 0
pnpm run lint:ui-guardrails; pnpm run lint:bid-public-kit          # ok
```

The seed integration test against a real Postgres was not run, because there is no database in this environment. All 20 screenshots are in the PR; I opened departments at 1440 light, 768 dark, 375 light and 320 dark, and cards at 1440 light and 375 dark.

Verdict: FIX FIRST

## Fixes after review

Merged `origin/main` into the PR branch first (no conflicts, merge commit `18eb04bc`). Branch head after the fixes: `11e7cab8`. The first of the two screenshot commits (`a1434e41`) holds only the deletion of the old shots; the new ones are in `11e7cab8`.

| # | Finding | Fix commit | Evidence |
| --- | --- | --- | --- |
| 1 | No production path for the Handbags & accessories category | `3f69c24d` | `0417_handbags_accessories_category.sql` (`INSERT ... ON CONFLICT DO NOTHING`, id `c1000020-…`), `0417_rollback.sql`, journal idx 409. New `migration-0417-handbags-accessories-category.test.ts` (journal, ledger row, exact insert, domain name, dev-seed id and name, rollback order and guards). The full chain through 0417 applies on a clean Postgres 16; the SQL run twice is a no-op; the rollback keeps the row while a lot references it and removes it otherwise. |
| 2 | `lg:grid-cols-7` ragged at 12 tiles | `df8a3dc3` | `departmentGridColumns(count)` in `home-departments.tsx`; new `home-departments.test.tsx` (3, 12, 13, 14 tiles; the 12-tile case fails against the old constant). Screenshots `departments-12-tiles-before-fix-*` (7 + 5) against `departments-12-tiles-*` (6 + 6) and `departments-14-tiles-*` (7 + 7). |
| 3 | Screenshots show states the PR does not touch | `11e7cab8` | 52 new shots plus a README in `docs/pr-screenshots/q1-jewellery-handbags/`, from the real home and lot pages (web and API on a migrated, demo-seeded Postgres), 1440/768/375/320, light and dark. Phone rail shown at its end (`-rail-end`). Lot pages of a jewellery and a handbag lot with three images show the Angles strip. I opened the 12-tile 1440 light, before-fix 1440 dark, 14-tile 1440 light, 768 dark, 375 light and 320 dark rail ends, and the 1440 and 375 lot pages. |

Nits:

| Nit | Fix commit | Evidence |
| --- | --- | --- |
| Dev seed name "Handbags & Accessories" | `2cc63040` | Now "Handbags & accessories"; asserted in the 0417 test against the domain label. |
| Demo seed: no `archived: false` refresh | `2cc63040` | `onConflictDoUpdate` on slug, setting `archived: false` only. `ensureDepartments` is exported and covered by `demo-full-seed.departments.test.ts` with a recording db. `sortOrder` (domain index 12, 13) left as is: harmless, and keeps the demo in domain order. |
| Hidden sell entries hand-copy id and label | `2cc63040` | `...departmentIdentity(...)`. The hidden-entries test now also asserts `slug`, which fails without the change. I kept a test rather than dropping it, because the slug is the new behaviour. |
| `sizes` too small for 769–1023px | `df8a3dc3` | `(max-width: 768px) 38vw, (max-width: 1024px) 30vw, 14vw`. |
| Labels wrap at 1440 | none | Seen in `departments-14-tiles-1440-*`: three labels wrap, tiles stay aligned. Left as is. |
| Estimate truncated at 375 | none | Existing card behaviour. The card shots are dropped, as they showed no change. |
| Malformed screenshot links in the PR body | PR body | Rewritten; the body lists the new shots. |
| Handbags not a buyer-interest option | none | Recorded only, as the review said. |

Differences from the review's proposal: migration number is `0417` (0416 is taken by `0416_zoho_bid_items` on main). The rollback also keeps the category while a lot, sale or artist uses it, since their foreign keys would otherwise refuse the delete and fail the rollback (0416's rollback keeps its category for the same reason). Finding 2 follows the review's `≤12 → 6`, `13–14 → 7` map exactly.

Limits: the demo pictures live on a CDN the build environment cannot reach, so the shots use generated stand-in images (the README says so), and the lot pages' live bidding panel shows as loading because the websocket service was not run. The Postgres integration tests were not run.

Checks run: `tsc` (web, db, domain), `biome check` on all changed files, `apps/web` lint, `lint:ui-guardrails`, `lint:bid-public-kit`, domain and db lints; vitest `--maxWorkers=2` for domain (3974 passed), db (seed, migrations 0414–0417, journal) and web (home-sections, marketing, lot-page, home components: 104 files, 700 passed). `verify-migration-pairs` needs a database and covers only 0137–0161, so 0417 is outside it.

## Final recheck (head 11e7cab8)

Rechecked head `11e7cab81ac1e5fcc402d6c4460d216e71e8aa80` against the findings above and `docs/design/bid-home-ux.md` on `main` (section 8: "use a seed or idempotent data step and follow the migration rules"; "Every PR provides").

**Branch state.** The head already contains `origin/main` (`87515672`, the PR's base). `git merge-tree origin/main 11e7cab8` is clean, so no merge was needed and nothing was pushed to the PR branch.

**CI.** All 41 check runs on `11e7cab8` have finished. 40 passed, including `test` (migrate, `db:roles`, `verify-migration-pairs`), `build`, `static-checks`, `browser-gates`, all `web`/`api`/`shop-api` vitest shards and the role-contract jobs. `art-browser-gates` was skipped because its paths are unaffected.

### Each finding: scenario re-run, then the fix reverted locally (never pushed)

| # | Scenario re-run | Fix's source hunk reverted (`git show <c> -- <file> \| git apply -R`) |
| --- | --- | --- |
| 1 | On a fresh Postgres 16, `db:migrate` creates `c1000020-…`, "Handbags & accessories", `handbags-accessories`, sort 20, not archived. Jewellery `c1000017-…` is unchanged. | Journal hunk reverted: `migration-journal` "registers every migration SQL file" and the 0417 "is journalled…" test fail. 0417 SQL reverted: `migration-journal` "has no journal entries without a matching SQL file" and the 0417 test file fail. Rollback reverted: the 0417 test file fails. |
| 2 | `home-departments.test.tsx` renders 12 tiles and gets `lg:grid-cols-6` (6 tests pass). | `home-departments.tsx` hunk of `df8a3dc3` reverted: 5 of 6 fail, including "lays 12 tiles out in lg:grid-cols-6, with no ragged last row". |
| 3 | Screenshots opened myself (see below). | n/a (evidence) |
| nit | Dev seed name, demo seed `archived`, sell entries via `departmentIdentity`. | Each reverted separately. The 0417 test "uses the id and name the dev seed gives…" fails, `demo-full-seed.departments.test.ts` fails, and the `sell-departments.test.ts` hidden-entries test fails. |

The tree was restored after each revert (`git status` clean).

### Migration 0417 on a fresh database

Postgres 16, empty `auction_ci` database, env as the CI `test` job:

- `pnpm --filter @auction/db db:migrate`: "Migrations applied." Then `tsx scripts/seed-worker-role-contract-probes.ts`: "worker role contract probes seeded". Then `db:roles`: "Application role grants applied."
- **Rollback, then re-migrate.** `0417_rollback.sql` removes the row and the ledger row `created_at = 1814270400000`. `db:migrate` then re-applies 0417: one row with the same id, and the ledger row is back. Running `db:migrate` again is a no-op.
- **Idempotent.** The raw 0417 SQL run twice more still leaves one row.
- **Slug already taken.** I rolled back, inserted a hand-made row (`handbags-accessories`, random id, name "Handbags & Accessories (staff)"), then ran `db:migrate`. It succeeded: the hand-made row was left untouched and 0417 was recorded in the ledger. The rollback then left the hand-made row alone, because its id differs.
- **Row in use.** With an `artist_categories` row pointing at `c1000020-…`, the rollback commits, keeps the category and removes only the ledger row. Re-migrating is a no-op on the data.
- **Seeds on top.** `db:seed:dev` succeeded, giving `c1000020-…` "Handbags & accessories". Next I archived Jewellery and Handbags by hand and ran `db:seed:demo-full`, which succeeded: both rows are un-archived and there is still exactly one `handbags-accessories` row.
- **Numbering.** `origin/main`'s last journal entry is idx 408, `0416_zoho_bid_items`, `when` 1814184000000. The PR adds idx 409, `0417_handbags_accessories_category`, `when` 1814270400000. That is the next number and the next index, and `when` increases. The rollback deletes exactly that `created_at`.
- **Tests.** `node scripts/ci/verify-migration-pairs.mjs` exits 0. vitest `src/migration-journal.test.ts src/migration-0417-handbags-accessories-category.test.ts src/seed/demo/demo-full-seed.departments.test.ts`: 3 files, 8 tests passed.

### Screenshots (opened myself)

- `departments-12-tiles-before-fix-1440-light`: 7 + 5 ragged. `departments-12-tiles-1440-dark`: 6 + 6. `departments-14-tiles-1440-light` and `-1440-dark`: 7 + 7, with Jewellery and Handbags tiles. `departments-14-tiles-768-dark`: 3 across.
- `departments-14-tiles-375-light` (start) shows Jewellery and Handbags. `-375-light-rail-end` and `-320-dark-rail-end` show the rail's end.
- `lot-jewellery-1440-light`, `lot-handbag-1440-dark`, `lot-handbag-768-light` and `lot-handbag-375-dark` each show the main image, Zoom and a three-image angles strip.
- The finding is resolved: the real home and lot pages are shown, including the 12-tile state and phone widths with tiles 13 and 14.

Non-blocking notes:

- **Tile order.** In the 14-tile shots, Jewellery and Handbags sort *first* in five of them: 1440 dark, 768 and the phones. They have open lots, and `buildDepartments` puts departments with open lots first. In 1440 light they sort last. That is existing ordering, not a defect. Two consequences: the README's "rail-end … so tiles 13 and 14 are covered" is inaccurate, since the new tiles are in the *start* shots and the rail end shows Fine prints and Books. And the 1440 light and dark shots were taken in different data states.
- **Lot pages at 1440.** Both 1440 lot shots have an empty right column: no title, maker or bid panel. At 768 and 375 they appear, with the bidding panel loading. The PR changes no lot-page code, and the angles strip, which is what these shots exist to show, is visible.
- **Duplicate shots.** The `before-fix` shots at 768/375/320 are byte-identical to the after-fix ones, as expected, since only `lg:` changed.

### Other notes (non-blocking)

- When the category is kept because it is in use, `0417_rollback.sql` still deletes its `user_category_interest` rows. That matters nothing today, because Handbags is not a buyer-interest option, so nothing can be lost.
- The spec's "keyboard and screen reader walk" is not evidenced in the PR. The tiles remain the same link elements with text labels, and only the column class changes, so there is nothing new to walk. This was not raised in the original review either.

### Commands run

```
git fetch origin pull/1699/head:pr1699 && git checkout pr1699      # 11e7cab8
service postgresql start; createdb auction_ci
pnpm install --frozen-lockfile --prefer-offline
pnpm exec turbo run build --filter=@auction/db... ; pnpm exec turbo run build --filter='@auction/web^...'
(packages/db) db:migrate; tsx scripts/seed-worker-role-contract-probes.ts; db:roles
psql -f drizzle/0417_rollback.sql; db:migrate (x2); psql -f drizzle/0417_handbags_accessories_category.sql (x2)
hand-made slug row -> db:migrate -> rollback; artist_categories row -> rollback -> db:migrate
db:seed:dev; mark-demo-target local recheck --existing-local-database; db:seed:demo-full
node scripts/ci/verify-migration-pairs.mjs                       # exit 0
(packages/db) vitest run src/migration-journal.test.ts src/migration-0417-*.test.ts src/seed/demo/demo-full-seed.departments.test.ts
(apps/web) vitest run src/components/sections/home/sections/home-departments.test.tsx src/lib/marketing/sell-departments.test.ts
per-fix: git show <commit> -- <source file> | git apply -R ; rerun test ; git checkout -- .
git merge-tree --write-tree origin/main pr1699                    # clean
```

Verdict: SHIP
