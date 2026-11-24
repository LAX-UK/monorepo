# Review of PR #1700: Notable results, Departments in upcoming, artists work-first (spec section 8, PR 5)

Reviewed against `docs/design/bid-home-ux.md` on `main` (3fd6a5bf): H7, H8, H9, H10, section 6 and PR 5 in section 8, plus the "Rules that do not change". PR head: `68d90ccf`, base `d79fd5a8`. I checked the code myself and did not rely on the PR body.

## Summary

Section order matches section 6 in all five states. The Notable results copy is word for word. The 4 / one row / two rows rule is right, the section joins the lot pool so no lot repeats, and the shared `MarketingNotableResults` is presentational and lives in `@auction/marketing-ui`. Artists now show a work first. The new tests fail on the base code and pass on the PR. Typecheck and lint are clean.

Two of H7's data rules are not met reliably, though:

- **"By hammer price" is not guaranteed.** Each sale is read as the 100 most recently created lots, not the highest priced, so the top results of a large sale can be missed.
- **"At most 2 per department" counts the wrong thing.** It counts the lot's primary category id, not the department the Departments section uses.

Both are small fixes. There is also an unacknowledged visible effect on Recent results between seasons, and the screenshots skip several cases the spec asks for.

## Findings

1. **Notable results can miss the year's highest prices in any sale with more than 100 lots.**
   - **Where:** `apps/web/src/components/sections/home/get-home-hang.ts:8` and `:24`, used for Notable results from `apps/web/src/components/sections/home/get-home-data.ts:121-158`.
   - **Problem:** `getHomeHangSales` reads each sale with `limit: 100` and no `sort`, so the API uses its default `createdDesc` (`packages/persistence/src/repositories/lot/lot-list-filters.ts`, `listOrderBy` default). `notableOrder` then ranks by hammer only within those 100.
   - **Failure scenario:** a 180-lot sale whose two top lots (say £60,000 and £45,000) were catalogued first, so they are among the oldest by `created_at`. They are never read. Notable results shows lower prices under the heading "The highest prices at LAX Bid in the last 12 months", which is wrong, and the Results page (sorted `hammerDesc`) contradicts the homepage.
   - **Background:** the Recent results band already had this latent problem for the last sale. Notable results makes it matter for every sale in the year.
   - **Fix:** read ended sales with `sort: "hammerDesc"`, the sort the Results page already uses (`apps/web/src/lib/archive/build-archive-params.ts:51`). One way is to pass `sort` through `getHomeHangSales` when `row.sale.status === "ended"`; `soldOrder` and `notableOrder` re-sort anyway, so nothing else changes. Add a test that the notable read asks for `hammerDesc`.

2. **The per-department cap uses the deprecated primary `categoryId`, not the department.**
   - **Where:** `apps/web/src/lib/home-sections/lot-order.ts:48-49`.
   - **Problem:** lots have several categories (`lot.categoryIds`, ordered by `lot_categories.sort_order`). `categoryId` is marked `@deprecated` in `packages/types/src/lot.ts` and is only the first of them. The Departments section maps a lot to a department by matching any of `categoryIds` against the 12 `DEPARTMENTS` slugs (`apps/web/src/lib/home-sections/departments.ts:8-11`, `findDepartmentCategory`).
   - **Failure scenario:** three paintings whose categories are `[oil-on-canvas, paintings]`, `[paintings]` and `[works-on-paper, paintings]` count as three different "departments". All three appear in Notable results, which breaks "at most 2 per department while others have results", while the Departments tile counts them all as Paintings. A lot whose primary category is archived or is not a department is also counted on its own.
   - **Fix:** key the cap on the department: the `DEPARTMENTS` entry whose category is in `lot.categoryIds`, falling back to `categoryId` only when none matches. Share that lookup with `departments.ts` instead of writing a second one. Add a test with multi-category lots.

3. **Between seasons, Recent results routinely loses its four lot cards, and the PR does not say so.**
   - **Where:** `apps/web/src/components/sections/home/get-home-data.lot-pool.ts` (the notable slot is placed before results) and `apps/web/src/lib/home-sections/results-band.ts:76`.
   - **Problem:** Notable takes up to 8 of the year's best sold lots before the results band is filled. When the year's best come mostly from the last sale, fewer than 4 of that sale's sold lots are left, and the band drops its lot row. Only the figures strip remains.
   - **Evidence:** the PR's own `between-1440-light.png` shows exactly this. Notable takes Lots 1, 2, 5, 6, 7, 8, 9 and 10 of "Autumn Modern British", with 10 of 30 sold. Recent results then shows the figures only.
   - **Why it matters:** spec section 1 says Recent results keeps "figures strip, then the 4 top sold lots". This follows from the lot-pool rule plus the H10 order, so it is a product decision, not a coding slip. It is still a visible change to a section outside H7.
   - **Fix:** either record the decision in the PR and the spec ("between seasons, Recent results may show figures only"), or keep the last sale's top 4 out of the notable candidates. Whichever is chosen, add a lot-pool test that pins the behaviour.

4. **The artist work-image query changed with no test, and the change also reaches the /artists directory.**
   - **Where:** `packages/persistence/src/repositories/artist-public-lot-count.sql.ts:121-124`.
   - **Problem:** the new `order by` (upcoming, then `winner_id is not null`, then `end_time desc`) has no test. Reverting it leaves every test green.
   - **Directory side effect:** the same subquery feeds `drizzle-artist-profile-directory.reader.ts:48`, so cards for artists without a portrait on `/artists` now change image too (most recently ended sold lot instead of most recently created lot). That is a visible change outside this PR's scope.
   - **Spec mismatch:** when an artist has neither an upcoming nor a sold lot, the query falls through to any ended lot (unsold ones included). The homepage then shows that image ahead of the portrait, but H9 lists only "an upcoming lot, else the most recent sold lot", with the portrait as the fallback.
   - **Smaller details:** among upcoming lots the tie-break `end_time desc` picks the one closing last, not the next one. `winner_id is not null` also counts a result-pending (re-offered) lot as sold.
   - **Fix:**
     - Add a persistence test for the ordering: upcoming beats sold, newer sold beats older sold, and sold beats unsold.
     - Either accept and note the `/artists` change, or give the homepage its own expression that returns `null` when there is no upcoming or sold lot, so the portrait is used.
     - Order upcoming lots by `end_time asc`.

5. **The screenshots do not prove what the spec asks of this PR.**
   - **Where:** `docs/design/screenshots/bid-home-notable-results/`.
   - **What I opened:** all 16 PNGs (1440, 768, 375 and 320, light and dark). Two states are shown, `between` and `upcoming`.
   - **What is right:**
     - Order is Notable → Recent results → Selling → Departments → Artists.
     - The copy is exact and 8 lots fill two rows of 4.
     - Departments sit right after Coming up in upcoming.
     - Three artists show works and one falls back to a portrait.
     - Dark mode is correct, and nothing scrolls sideways at 320.
   - **What is missing:**
     - **"No results in 12 months"** (section 7). Notable results should disappear; this is the one edge case that belongs to H7.
     - **4–7 lots showing one row of 4.**
     - **Press, the last item of H10.** It is not drawn, so the full between-seasons order is not proven.
     - **The cover and live/hang.** They are not drawn, so "right after the cover" is not shown.
     - **The keyboard and screen reader walk** that section 8 requires of every PR.
   - **Upcoming screenshots:** they have no Highlights rail and no Recent results lots, which suggests the harness fixtures are thin rather than showing what production would.
   - **Reproducibility:** the harness is not committed, so the images cannot be regenerated.
   - **Fix:** add the missing states, add the walk notes, and commit the harness script or say where it lives.

6. **Between seasons, Departments now sees lots from up to 12 sales instead of 1.**
   - **Where:** `apps/web/src/components/sections/home/get-home-data.ts:132` puts every sale in the results band into `lotsBySale`, and `apps/web/src/lib/home-sections/build-home-sections.ts:158` passes all of `lotsBySale` to `buildDepartments`.
   - **Failure scenario:** a department with no staff image, which was hidden before (no picture among the last sale's lots), now appears. Its tile shows a sold lot from a sale up to a year old, and other tiles' pictures change.
   - **Why it matters:** it is arguably closer to the tile rule ("the latest sold lot"), but it is an undocumented visible change in a section this PR only reorders.
   - **Fix:** say so in the PR, or pass `buildDepartments` the same sales it saw before.

## Nits

- **Performance:** between seasons the page now makes up to 12 parallel `/lots?limit=100` reads (up to 1,200 lots in memory per render) instead of about 1. They are cached for 60s through `CATALOGUE_FETCH_POLICIES.home`, so the cost is acceptable. With finding 1 fixed, a smaller per-sale limit (for example 24 with `hammerDesc`) would cut it further.
- **Hidden cap on the year:** `endedRows` is capped at 12 sales (`get-home-data.ts:98`), so "the last 365 days" really means "the 12 newest ended sales". This is fine at today's cadence, but worth a comment.
- **Rules applied twice:**
  - `notableOrder` re-sorts `soldOrder`'s output, which is already sorted by hammer (`lot-order.ts:41-43`).
  - `buildNotableResults` sorts by hammer again and recomputes the whole-row count (`notable-results.ts:24-31`) after the lot pool has already rounded.

  The rules live in two places. Keep one; the builder can trust `placed.notable`.
- **Image size hint:** `MarketingNotableResults` sets `md:grid-cols-4` (`marketing-notable-results.tsx:49`), which is right for the "row of 4". But `HomeLot` keeps `sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw"`, so images are oversized between 768 and 1279px, and the grid differs from the other rails (3 columns at md).
- **Duplicated markup:** `MarketingNotableResults` copies the h2 classes and spacing of `apps/web/src/components/marketing/marketing-section.tsx`. Moving `MarketingSection`'s presentational part into marketing-ui, or reusing one heading-class constant, would stop the two drifting apart.
- **Exported internal:** `HomeLot` is now exported from `home-lot-grid.tsx` only to be reused. That is fine, but a small `home-lot.tsx` would read more clearly.
- **Photo filter not in the spec:** the notable pool silently drops sold lots without a photo. That is sensible (no placeholders), but the spec does not say it; add it to the comment or the spec.

## Checked and correct

- **Section order:** `HOME_SECTION_ORDER` (`packages/domain/src/home-state.ts`) matches section 6 for all five states, with forYou not built yet (PR 7):
  - live: inThisSale · comingUp · recentResults · departments · selling · alerts
  - justEnded: comingUp · departments · artists · selling · alerts
  - upcoming: highlightsFromNextSale · comingUp · **departments** · recentResults · selling · alerts
  - recentResults: topLotsOfSale · selling · departments · artists · alerts
  - betweenSeasons: **notableResults** · recentResults · selling · departments · artists · fromLaxAndPress
- **Notable results only between seasons:** `notableSaleIds` is empty in every other state.
- **Copy, exact:**
  - heading "Notable results";
  - subtitle "The highest prices at LAX Bid in the last 12 months";
  - action "All results" to `/results`, through the shared `MarketingViewAllLink` (F4).
- **Counts:** 8 at most, shown only with 4 or more, 4–7 as one row of 4, 8 as two rows. This holds in both the lot pool (`notableRow: 4`) and the builder, and leftovers go back to the pool for the sections after it.
- **Data sources:**
  - Sold lots only: `soldOrder` uses `lotWasSold`, which excludes result-pending lots.
  - From sales ended within `resultsBandDays` (365) whose results are final: `resultsBandSaleIds` keeps only sales with a final, non-zero sold count.
- **Never shown (same filters as the Results page):** the lots come from the public `/lots` API, the same source the Results page uses through `lotReader.list`, and the sales from the public `/sales` list. So unannounced and private sales, unpublished lots and pending results are excluded. Settling sales are excluded too, which is stricter than the Results page.
- **Department cap ordering:** "while others have results" is right. Lots over the cap come after every lot within it, and allocation takes a prefix. The only problem is the department key (finding 2).
- **Each lot once:** the notable slot sits in `allocateHomeLots` after hero, hang and rail, and before results. The hero's lot is skipped.
- **Shared component:** `MarketingNotableResults` is presentational, exported from `@auction/marketing-ui` (`package.json` exports), has no data and no client code (H16), and takes the product's cards as children (F3).
- **Lot cards:** the section uses the existing `LotCard` through `HomeLot` and the `LotCardMediaFrame` one-frame look, confirmed in the screenshots: 4:5 on the mat, whole picture, never cropped.
- **Artists, component side:** work first and portrait as the fallback, with a test. The work image is `alt=""` and the portrait is "Portrait of <name>", as before.
- **Departments in upcoming:** placed after Coming up, with the tile rules unchanged.
- **Empty and edge cases:** with no sale in the band, or fewer than 4 lots, the section returns `null` and is pruned, never shown empty. Other states never read the extra sales.
- **Untouched:** the cover, header, footer, Lenis and motion are not touched. The cover reads by sale id, so the larger `lotsBySale` does not change it.
- **Tests fail without the change:** I reverted `home-state.ts`, `lot-order.ts`, `get-home-data.lot-pool.ts` and `home-artists.tsx` to the base, kept the new tests, and 8 tests failed:
  - 2 in `home-state.test.ts`;
  - 3 in `get-home-data.lot-pool.test.ts`;
  - 2 in `lot-order.test.ts`;
  - 1 in `home-artists.test.tsx`.

  The SQL change is the exception (finding 4).

## Commands run

```
git fetch origin main pull/1700/head:pr1700 && git checkout pr1700
git diff d79fd5a8 pr1700
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/web^...' --concurrency=2
(apps/web) npx vitest run --maxWorkers=2 src/components/sections/home src/lib/home-sections src/components/sections/artists   -> 25 files, 120 tests passed
(packages/domain) npx vitest run --maxWorkers=2 src/home-state.test.ts                         -> 50 passed
(packages/marketing-ui) npx vitest run --maxWorkers=2 src/marketing-notable-results.test.tsx   -> 2 passed
git checkout d79fd5a8 -- <4 source files>; re-ran the new tests                               -> 8 failed (as expected); restored
(apps/web, marketing-ui, domain, persistence) npx tsc -p tsconfig.json --noEmit                -> clean
npx biome check <changed files>                                                                -> clean
pnpm --filter @auction/web lint; pnpm --filter @auction/marketing-ui lint                     -> clean
pnpm lint:deps / lint:layers / lint:web-guardrails / lint:bid-public-kit / lint:web-barrel-imports / lint:client-boundary; scripts/check-ui-guardrails.sh -> all pass
Opened all 16 screenshots (cropped with Playwright for viewing)
```

Verdict: FIX FIRST

## Fixes after review

All on branch `feat/bid-home-notable-results` (merged with `origin/main` first, no conflicts). Test and lint results are in the PR body.

| # | Finding | Fix commit | Evidence |
|---|---|---|---|
| 1 | Top prices missed in sales over 100 lots | `689efc62` | Ended sales are read with `sort: "hammerDesc"`. `get-home-hang.test.ts` fails without it. `lot-hammer-order.integration.test.ts` (local Postgres) builds a 180-lot sale whose top two lots are the oldest: the default order misses both, `hammerDesc` returns them first. `get-home-data.test.ts` (`df637602`) checks the read for every ended sale. |
| 2 | Cap used `categoryId`, not the department | `ba5a170b` | `departmentKeyOf(categories)` in `departments.ts`, the same lookup the tiles use; `notableOrder` takes it. Tests in `departments.test.ts` (multi-category lots, archived department, no list) and an end-to-end case in `get-home-data.test.ts` that fails if the cap uses `categoryId`. |
| 3 | Recent results lost its four lots | `ba5a170b` | Took the review's second option: the results band is allocated before Notable results. Pinned in `get-home-data.lot-pool.test.ts` (fails on the old slot order) and `get-home-data.test.ts` (between seasons: results 4, notable 8, no lot repeated with the hang). Cost: the last sale's best four are not in Notable results. |
| 4 | Artist work image: no test, /artists changed, unsold fall-through, tie-break | `48b5fb50` | Directory ordering reverted. Homepage has its own `artistFeaturedWorkImageSubquery` (next-closing upcoming, else latest sold, else `null`; result-pending excluded via `lotResultPendingSql`) exposed as `featuredWorkImageUrl`. `artist-public-work-image.integration.test.ts` fails if the `end_time asc` tie-break is removed; it also covers sold-beats-older, sold-beats-unsold, unsold-only gives null, and the directory fallback unchanged. `artists.test.ts` covers the builder. Not covered: a re-offered lot with a winner (needs bid and consent rows). |
| 5 | Screenshots did not prove the spec | `1f80a34f` | Harness committed (`harness/run.mjs`, README says how to run). It runs the real `getHomeData` and page components. New states: `between-few` (one row of four), `between-none` (no results in 12 months), cover and hang drawn, press drawn, fuller `upcoming`. `walk.txt` has the keyboard and screen reader walk. I opened all 32 images; no sideways scroll. The live and just-ended states are not drawn (not touched by this PR). |
| 6 | Departments saw lots from up to 12 sales | `df637602` | `lotsBySale` keeps only the sales the page read before; notable-only sales are in a separate map. Before this PR the departments saw the cover, hang and results sales (two sales between seasons, not one as the review said). `get-home-data.test.ts` fails without it (a Drawings tile appeared from a notable-only sale). |

Nits (`ba5a170b`, `28f08813`):

- Rules applied twice: `notableOrder` no longer re-sorts; the builder trusts the pool's lots and rows and only orders cards by price (a comment says why).
- Image size hint: `HomeLot` takes `sizes`; the four-across grid uses `(max-width: 768px) 50vw, 25vw`. Test in `home-notable-results.test.tsx`.
- Duplicated markup: heading, subtitle and spacing classes are shared constants in `marketing-section-header.tsx`, used by `MarketingSection` and `MarketingNotableResults`.
- Exported internal: `HomeLot` moved to `home-lot.tsx`.
- Hidden cap on the year and the photo filter: both now explained in comments.
- Performance: per-sale limit left at 100 on purpose. With `hammerDesc` the page holds the top prices, and the same read feeds the departments' pictures and the hang, so a smaller limit would change those.

Seen while checking, outside this PR: the Recent results figures strip runs two values together at 320 and 375px, and the alerts band text is squeezed at 768px.

## Final recheck (head 1f80a34f)

Verdict: SHIP

Rechecked on 2026-11-24 against `docs/design/bid-home-ux.md` on `main` (H7–H10, section 6). PR head `1f80a34f`, which already contains `origin/main` (`87515672`). GitHub reports the PR as mergeable (`clean`), and `git merge-tree` with `origin/main` shows no conflicts. No merge was needed, and I pushed nothing to the PR branch.

### Each finding: rerun the scenario, then revert only the fix

For each fix I reverted only that source hunk in my local checkout, ran the tests, and restored the file. Nothing was pushed.

| # | Scenario rerun | Fix reverted → result |
|---|---|---|
| 1 | Ran `lot-hammer-order.integration.test.ts` against a local Postgres 16 with all migrations. It passes at 180 lots. I also raised it to **300 lots** locally, with the top two lots catalogued first: the default order still misses both, and `hammerDesc` still returns them first. Passes. | Removed `sort: "hammerDesc"` from `get-home-hang.ts`: **2 tests fail**, `get-home-hang.test.ts` (reads an ended sale dearest first) and `get-home-data.test.ts` (reads every ended sale dearest first). |
| 2 | Wrote a temporary test (not committed): 300 sold lots across 5 departments, where the 120 dearest are all Paintings. Two thirds of them have a non-department sub-category (`oil-on-canvas`, `works-on-paper`) as their primary category. The top 8 were Paintings ×2, Sculpture ×2, Photography ×2, Digital art ×1, Mixed media ×1, all dearest first. Keying on `categoryId` instead gave **6 Paintings** in the 8. | Keyed `notableOrder` on `lot.categoryId` again: **2 tests fail**, `departments.test.ts` (caps by department, not by primary category) and `get-home-data.test.ts` (two paintings, each in two categories). |
| 3 | `between` screenshot: Recent results shows its figures and 4 lot cards, and none of them appear in Notable results. | Moved the `notable` slot back before `results` in `get-home-data.lot-pool.ts`: **1 test fails**, `get-home-data.lot-pool.test.ts` (leaves the results band its lots). |
| 4 | `artist-public-work-image.integration.test.ts` passes on local Postgres. The `/artists` directory subquery `artistRepresentativeWorkImageSubquery` is byte-identical to base `d79fd5a8`, so the directory does not change. | (a) Removed the `end_time asc` tie-break: **fails** (`closes-last.jpg` instead of `closes-next.jpg`). (b) Removed the on-sale/sold filter: **fails** (`unsold-newest.jpg` instead of `sold-new.jpg`). (c) Pointed `buildHomeArtists` at `workImageUrl`: **`artists.test.ts` fails**. |
| 5 | Opened `between`, `between-few` and `between-none` at 1440 light, `upcoming` at 1440 dark, and `between` at 320 dark, cutting each page into tiles so I saw it from top to bottom. Also read `walk.txt` and the README. | n/a (documentation) |
| 6 | Covered by the page-level test. | Fed `lotsBySale` all the sales again, including those read only for Notable results: **1 test fails**, `get-home-data.test.ts` (a department appears that only a notable-only sale had a picture for). |

The nits are also in. `notableOrder` no longer re-sorts. The tablet `sizes` hint is pinned by `home-notable-results.test.tsx`. `HomeLot` is in its own file, the heading classes are shared, and the comments are there.

### Screenshots, checked myself

- **`between`:** cover, Recently sold hang, **Notable results** (two rows of 4, at most 2 per department: Roadster ×2, Chronograph ×2, Bronze ×2, Lounge chair ×2), Recent results (figures plus **4 lot cards**), Selling, Departments, **Artists** (3 works, 1 portrait), **In the press**. This is the full H10 order. The copy is exact.
- **`between-few`:** Notable results shows **one row of 4**.
- **`between-none`:** **no Notable results and no Recent results**. The order is cover, Selling, Departments, Artists, Press. No empty section is shown.
- **`upcoming`:** Departments comes right after Coming up.
- No page scrolls sideways at 320.

### Guards and CI

I ran every static-checks step locally on the head, and each exited 0:

`biome check .`, `lint-queue-registry`, `lint:ui-guardrails`, `lint:client-boundary`, `lint:admin-capability-drift`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:bid-public-kit`, `lint:web-barrel-imports`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:datetime`, `lint:e2e-portfolio`, `lint:e2e-tags`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:seller-commission`, `lint:compositor`, `lint:route-js-budget`, `lint:legal-names`, `lint:deps`, `lint:layers`.

Local tests with `--maxWorkers=2`:

- web `src/components/sections/home`, `src/lib/home-sections`, `src/components/sections/artists` and `src/components/marketing`: 338 passed. 10 were skipped; those are DB-gated suites.
- marketing-ui: 777 passed.
- Both new persistence integration tests passed against Postgres.

CI on `1f80a34f`: all 41 check runs completed with `success`, including `static-checks`, `build`, `test`, all 8 web vitest shards, `browser-gates` and `ci-result`.

### Notes (not blocking)

- **The hang takes the year's best before Notable results does.** Each lot appears once, the hang takes up to 12 works and goes first, and the results band now takes 4 before Notable results. So when one or two sales dominate the year, Notable results shows lower prices than the sections around it. In `between-few` it shows £6,063 and less, under "The highest prices at LAX Bid in the last 12 months", while the "Recently sold" hang above it shows £46,875 and more. The spec rules require this, and with a normal year of several sales it matters less. Product may want to look at the subtitle or the pool order in a later PR.
- **One branch has no integration test.** The re-offered (result-pending) lot in the artists' featured work is excluded through the shared `lotResultPendingSql`, but no integration test builds one. The PR body says so.
- **Harness not rerun.** I did not regenerate the screenshots with the harness. I checked the committed images and the harness README.
- **Outside this PR:** the Recent results figures run together at 320 and 375px, and the alerts band is squeezed at 768px. Both are listed in the screenshot README.

### Commands run

```
git checkout -B feat/bid-home-notable-results origin/feat/bid-home-notable-results   # 1f80a34f
git merge-base --is-ancestor origin/main HEAD; git merge-tree --write-tree HEAD origin/main   # up to date, clean
pnpm install --frozen-lockfile; pnpm turbo run build --filter='@auction/web^...' --concurrency=2
<every static-checks step listed above>                                              # all exit 0
(apps/web) npx vitest run --maxWorkers=2 src/components/sections/home src/lib/home-sections src/components/sections/artists src/components/marketing
(packages/marketing-ui) npx vitest run --maxWorkers=2
service postgresql start; (packages/db) DATABASE_URL=... pnpm db:migrate
(packages/persistence) npx vitest run lot-hammer-order.integration.test.ts artist-public-work-image.integration.test.ts   # also at LOTS=300
per finding: revert only the fix hunk locally -> run its tests -> git checkout -- <file>
```
