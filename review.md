Verdict: FIX FIRST

# Review of #1606: Home: lead results and selling bands with the newest sale that sold

Reviewed head `8adaebb0` against its base `d699418f`. The PR branch was not changed.

## Owner rules

- **Results band, between-seasons cover and hang lead with the newest ended sale in the window that sold at least one
  lot. Met.** `packages/domain/src/home-state.ts:186-189` (`homeSaleHasSoldLots`), `:210`
  (`bandWithResults`), `:229` (between-seasons lead falls back to `band[0]` only when no sale sold), `:238`
  (`resultsBandSaleIds`). `home-cover.ts:78,138` and `home-hang.ts:43` read `resultsBandSaleIds`, so the cover and hang
  follow. The web side feeds the count from `resultsSummary` (`apps/web/src/components/sections/home/get-home-data.ts:50-57`):
  final gives `soldCount`, finalising gives `null` (skipped), and missing gives `undefined` (kept, as before). The API's
  sale list does return `resultsSummary` for ended rows (`apps/api/src/services/sale-list-read.service.ts:126`).
- **Selling band uses the same sale, topped up from earlier sales with sold lots. Met.**
  `apps/web/src/lib/home-sections/build-home-sections.ts:96-117` maps every `resultsBandSaleIds` sale through
  `soldOrder`, newest first; `resolveHomeSellingImages` flattens and dedupes up to 2.
- **Fallback chain: coming-up highlights captioned "Coming up at LAX Bid", then the staff still, then the placeholder.
  Met, with finding 2.** `packages/domain/src/home-selling-images.ts:47-58`; caption at
  `apps/web/src/lib/home-sections/selling.ts:9`; admin page `/admin/settings/home-page`.
- **No extra per-request data beyond what's needed, cached. Met.** The staff still is read only when sold and coming-up
  both come up empty (`get-home-data.ts:186-190`, `homeSellingNeedsStaffImage`). It goes through
  `CATALOGUE_FETCH_POLICIES.home` (`home-fetchers.ts:60-75`), and a failure falls back to the placeholder. The selling
  sale joins the existing cached lot reads (`get-home-data.ts:117-127`), and it adds a read only when the results band
  is not already loading the same sale. Top-ups use preview lots already in the `/sales` rows (`lotsOf`,
  `build-home-sections.ts:83-85`). The public `/home/*` route gets the rate limit and the public catalogue cache
  (`apps/api/src/app.ts`).
- **Pure, tested domain logic. Met.** `home-selling-images.ts` is pure (no I/O). `home-selling-images.test.ts` and
  `home-state.test.ts` cover newest-with-sold, finalising skipped, top-up, coming-up, staff and placeholder.

## Findings

1. **Blocking: CI `test` fails because the 0409 rollback leaves its migration-history row.**
   - Where: `packages/db/drizzle/0409_rollback.sql:4-9`.
   - What happens: the job "test", step "Test affected packages", fails `@auction/db#test` with 9 failed tests. They are
     the migration integration tests for 0391, 0393, 0398, 0399-0400, 0401, 0403, 0405, 0406 and 0408, and each fails
     with: `Error: Migration history is missing 1812024000000 before applied timestamp 1813579200000; manual
     reconciliation is required` at `src/migrate-runner.ts:146`.
   - Why: those tests run every later rollback through `laterRollbackSql()` (`packages/db/src/testing/later-rollbacks.ts`),
     then migrate again. Every other rollback ends by deleting its own history row (for example
     `0408_rollback.sql:27`, `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813492800000;`). 0409's only
     drops the table. Its row (`when` 1813579200000) stays behind and the runner sees a gap.
   - Fix: add `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813579200000;` before `COMMIT;`, and assert
     it in `packages/db/src/migration-0409-bid-home-setting.test.ts:45-48`. The PR body also says DB-backed tests were
     not run locally, and this is the gap that left.
2. **Should fix: a live sale's lots are captioned "Coming up at LAX Bid".**
   - Where: `apps/web/src/lib/home-sections/build-home-sections.ts:88-92` (`leadUpcomingSaleId` returns an `active`
     lead or `liveSaleIds[0]`) and `:104-110` (filters `active` lots).
   - Problem: the owner rule is coming-up highlights. If nothing has sold in the window and a sale is live, the band
     shows that live sale's lots under "Coming up at LAX Bid" (`selling.ts:9`) and the image label of the same name
     (`home-selling-band.tsx:18`). That is wrong copy for a sale that is on now.
   - Fix: take only `scheduled` sales and lots here (`comingUpSaleIds[0]`), or give the live case its own caption. Add a
     builder test for a live-only page.
3. **Note: "highlights" are any open lots, with featured lots first.** `build-home-sections.ts:104-110`. When staff
   set no featured lots, the band shows lot 1 and lot 2 in catalogue order. That fits "featured first", but if the
   owner meant featured-only, it is not that. It does not block.
4. **Note: the just-ended state can still lead with a 0-sold sale.** `home-state.ts:226` (`lead = recent[0]`). This is
   outside the owner's listed rules (results band, between-seasons cover and hang, selling), so it does not block.
   Worth confirming with the owner, since the cover in that state still names the newest sale.
5. **Nit:** `homeSellingImages` runs twice per request (`homeSellingNeedsStaffImage`, then the builder). It is cheap and
   pure. Returning the resolved images from one call would avoid recomputing.
6. **Nit, acknowledged in the PR:** a top-up from older sales only sees their preview lots (first 4 by number), so it
   can find fewer sold works. Acceptable under the "no extra reads" rule.

Migration shape is otherwise fine: additive table, `lock_timeout`, length check, journal idx 401 after 0408 (401
entries, unique idx), and the default grants.

## Verification (run by the reviewer)

- `packages/domain`: `home-selling-images.test.ts` and `home-state.test.ts` (2 files, 56 tests) pass.
- `apps/web`: vitest for `lib/home-sections`, `components/sections/home`, `lib/marketing-cover` and `lib/hang` (36 files,
  238 tests) pass. `tsc --noEmit` and `pnpm lint` pass. All workspace dependencies of web build (33/33). CI `build`,
  all 8 `web vitest` shards and both `api vitest` shards are green. Only `test`, and with it `ci-result`, fail (finding 1).
- Screenshots (Playwright, uncommitted harness route that renders the real `HomeSellingBand` from
  `resolveHomeSellingImages` and `buildSelling`, on `next dev`). Each of the four sources was captured in light and
  dark at 1280px and 375px, 16 shots in all:
  - **sold:** two works, `object-contain` on the paper plate, no caption.
  - **comingUp:** two works with the caption "Coming up at LAX Bid" in Outfit 12px. Caption contrast is 5.95:1 in
    light (`#5b5e5e` on `#f6f4ee`) and 7.13:1 in dark (`#a4a7a7` on `#1a1b1a`), which passes AA.
  - **staff:** one still, `object-cover`, edge to edge. Full width above the copy at 375px.
  - **placeholder:** the hatched "Works at LAX Bid placeholder", unchanged.
  - No horizontal scroll in any case.
  - Not covered by the shots: the full home page with real data, and the Bid admin "Home page" settings page.

## Fixes after review

Pushed to `fix/home-results-selling-sold-sale` as `ab4948bf` (after merging `origin/main`). Owner rules unchanged:
results, cover, hang and selling still lead with the newest sale that sold; fallback chain coming-up highlights → staff
still → placeholder.

1. **Fixed (blocking, CI `test`).** `packages/db/drizzle/0409_rollback.sql` now ends with
   `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813579200000;` before `COMMIT;`, like every other
   rollback. `migration-0409-bid-home-setting.test.ts` asserts it.
2. **Fixed.** The selling band's coming-up source is now only a scheduled sale: the lead when it is `scheduled`, else
   `comingUpSaleIds[0]` (`comingUpSellingSaleId`, `build-home-sections.ts`). A live sale's lots are never captioned
   "Coming up at LAX Bid". With only a live sale and nothing sold, the band goes to staff's still, then the placeholder.
   New builder test: "never shows a live sale's lots as coming up".
3. to 6. Notes and nits left as they are (not blocking).

Verification (local):

- `@auction/db`: full suite against Postgres 16 after `db:migrate`, `db:roles` and `verify-migration-pairs`, as CI does:
  250 files passed, 2 skipped; 1437 tests passed, 82 skipped. The nine migration integration tests (0391 to 0408) pass.
- `apps/web`: vitest for `lib/home-sections`, `components/sections/home`, `lib/marketing-cover`, `lib/hang`: 36 files,
  239 tests pass. `tsc --noEmit` passes for web and db. `pnpm lint` (web) and `lint:web-guardrails` pass. `turbo build`
  for `@auction/web` passes (35/35).
- Screenshots (Playwright, uncommitted harness route rendering `HomeSellingBand` from `homeSellingImages` and
  `buildSelling`, on `next dev`), light and dark at 1280px and 375px, 12 shots: a scheduled sale gives `comingUp` with the
  caption; a live-only page gives `placeholder` (no staff still) or `staff` (with one), with no "Coming up" caption. No
  horizontal scroll in any case. Not committed.

## Final recheck

Verdict: SHIP

Rechecked head `ab4948bf` on 2026-11-23. The PR branch was not changed.

Blocking findings:

- **Finding 1 (blocking, CI `test`): fixed.** `packages/db/drizzle/0409_rollback.sql` now runs
  `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813579200000;` before `COMMIT;`. That timestamp
  matches the journal entry for `0409_bid_home_setting` (`when` 1813579200000).
  `migration-0409-bid-home-setting.test.ts` asserts the delete. CI `test` passes on this head (job 137462424472), and
  so does `ci-result`.
- **Finding 2 (should fix, live sale captioned "Coming up"): fixed.** `comingUpSellingSaleId`
  (`build-home-sections.ts`) takes the lead only when it is `scheduled`, otherwise `comingUpSaleIds[0]`. It never takes a
  live sale. The new builder test "never shows a live sale's lots as coming up" covers a live-only page: the band goes
  to `placeholder`, or to `staff` when a still is set.
- Notes 3 to 6 are unchanged and were not blocking.

Owner rules still hold. Results, cover and hang lead with the newest ended sale that sold. The selling band uses that
sale's sold works and tops up from earlier sales that sold. The fallback chain is coming-up highlights ("Coming up at
LAX Bid"), then the staff still from Bid admin, then the placeholder.

CI on `ab4948bf`: every check is green. That includes `test`, `build`, `ci-result`, `browser-gates`,
`account-browser-gates`, web vitest 1 to 8, api vitest 1 and 2, shop-api vitest 1 to 4, and the smoke and contract
jobs. `art-browser-gates` was skipped by its path filter. The PR is merge-blocked only on review, not on checks. It
merges cleanly into the current `origin/main` (`6a13f289`), and main has no migration 0409 of its own.

Verification (run by me, clean worktree at `ab4948bf`):

- `turbo run build --filter=@auction/web`: 35/35 tasks pass.
- `packages/domain`: `vitest run`, 167 files, 3972 passed, 1 skipped. `biome check` is clean.
- `apps/web`: `tsc --noEmit` passes, and `pnpm lint` passes (biome and the web lint scripts).
- `apps/web` vitest for `lib/home-sections`, `components/sections/home`, `lib/marketing-cover`, `lib/hang`,
  `app/admin/settings` and `components/admin`: 195 files, 1599 tests pass.
- Screenshots, taken myself with Playwright against `next dev`. The harness is an uncommitted route that renders the real
  `HomeSellingBand` from `resolveHomeSellingImages` and `buildSelling`. Dark mode is set by the `lax_theme` cookie, and
  `html.dark` was confirmed. I took 16 shots: each of the four sources in light and dark, at 1280px and 375px.
  - **sold:** two works with no caption.
  - **comingUp:** two works with the "Coming up at LAX Bid" caption, readable in light and in dark.
  - **staff:** one still, edge to edge. At 375px it is full width above the copy.
  - **placeholder:** the hatched "Works at LAX Bid" panel, unchanged.
  - No case scrolls sideways.
  - Not covered: the full home page with real data, and the Bid admin "Home page" page (CI `browser-gates` passed).

Nit, not blocking: the doc comment on `HomeSellingImagesInput.comingUp` (`packages/domain/src/home-selling-images.ts`)
still says "the lead live or scheduled sale". Since fix 2 it should say scheduled only.
