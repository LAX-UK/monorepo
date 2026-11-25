# Review: PR #1708, "For you" row (H11 / F3 / F4)

Reviewed head `2f1aad63` (`feat/bid-for-you-row`) against `docs/design/bid-home-ux.md` H11, F3, F4, §6 and §8 on `main`.

## Summary

The behaviour matches H11:

- Only signed-in buyers with saved interests get the row.
- Interests are read in the buyer's own order (the repository sorts by `sort_order`).
- The first interest with 4 or more public scheduled or active lots wins.
- The copy is exact. The F4 label lives in one shared constant.
- "Change interests" goes to `/settings#interests`, the real edit form (`InterestsSettings`, `id="interests"`).
- In every other case nothing renders.

The data side is sound:

- The API reads only the caller's own interests (`/users/me/category-interests` with the caller's session).
- It returns 401 when signed out and allows 30 reads a minute per user.
- Responses are `private, no-store`.
- The lots come from the anonymous public list (`requirePublicParentSale`), so draft or unannounced sales, test sales and unpublished lots are excluded.
- The page keeps `revalidate = 60`, and `getHomeData` is untouched.
- Signed-out visitors fetch nothing and render nothing.

There are two problems:

- The server loader that enforces "public lots only" and "upcoming/live only" has no test. Two mutations to it pass the whole suite (findings 1 and 2).
- The screenshots don't prove the row's placement or the reserved height, and they include dev overlays and a hover state (finding 3).

Neither problem is mechanical enough to fix on the branch for the author.

## Findings

1. **`loadForYouRow` is untested, so the privacy and status rules have no regression guard.** `apps/web/src/lib/home-sections/for-you.server.ts:16-44`
   - The route test mocks `loadForYouRow`, and `for-you.test.ts` tests only `pickForYouRow`. Nothing runs the function that picks the statuses, the category, the anonymous data source and the interest-to-department mapping.
   - **Failure scenario (reproduced):**
     - Changing `statuses: ["active", "scheduled"]` to `["active", "scheduled", "ended"]` leaves all 18 tests green. The row would then fill with finished lots, breaking H11's "upcoming or live".
     - Reordering `state.categoryIds` (for example, sorting it) also leaves all 18 green. That breaks "first interest".
     - A future swap of `fetchHomeLots` for an authed fetch (which could return non-public lots to staff accounts) would also go unnoticed.
   - **Fix:** add `for-you.server.test.ts`, mocking `fetchHomeLots`, `getServerCategoryInterests`, `getPublicCategories`, `getLotMediaTreatments` and `cachedResolveArtistNames`. Assert that:
     - `fetchHomeLots` is called with `{ categoryId, statuses: ["active","scheduled"], limit: 4 }`, in interest order;
     - interests whose category is not in the public list are skipped;
     - the result is `null` with no interests.

2. **The "no room while loading" test does not test that.** `apps/web/src/components/sections/home/sections/home-for-you.test.tsx:72-78`
   - The test is named "keeps no room for a buyer whose last answer was no row". It checks the DOM only after the fetch has already settled, so it never looks at the loading state.
   - **Failure scenario (reproduced):** changing `setExpectRow(Boolean(userId) && readWillShow())` to `setExpectRow(Boolean(userId))` (`home-for-you.tsx:50`) passes every test. With that change, every signed-in buyer, including those with no interests, gets a blank 1000px/790px block during load, then a large shift when it collapses. That is the flash the PR says it prevents.
   - **Fix:** make the fetch never resolve (`new Promise(() => {})`) with the hint unset or `"0"`. Then assert that the container stays empty after the layout effect, as the "room kept" test does in reverse.

3. **The screenshots don't show what the spec and the PR claim.** `docs/design/screenshots/bid-for-you/*.png`
   - I opened all eight.
     - The signed-in images are crops of the row alone, so they don't show it "right after the live or hang section" (H11, §6).
     - The signed-out images show only the first viewport. At 1440 that is the cover alone. At 375 the next band shows with no gap, but no image shows a signed-in buyer without a row.
     - `signed-in-1440-light-row.png` cuts off through the cards' Bid buttons at the bottom edge.
     - The 4th card is in hover state ("Quick look" chip, underlined title).
     - The Next dev indicator shows in all of them. At 375 a floating avatar bubble and the bottom tab bar cover lots 3 and 4.
   - §8 asks for 1440, 768, 375 and 320. 768 and 320 are missing, and the PR says so.
   - **Failure scenario:**
     - The reserved height (`FOR_YOU_RESERVED_HEIGHT = "min-h-[1000px] lg:min-h-[790px]"`, `packages/marketing-ui/src/marketing-for-you-row.tsx:25`) was "measured from the filled row". The 1440 image the measurement came from is 791px tall and clipped mid-button, so the real row is taller (about 800–830px by the card geometry). Below the row, the page jumps by the difference on every load where room is kept.
     - At 768 (two or three columns, below `lg`) the 1000px value was never measured.
   - **Fix:**
     - Retake from a production build (`next build && next start`) without the dev overlay, with no hover.
     - Show full-page or row-in-context screenshots at all four widths, light and dark.
     - Measure the row's bounding box with `element.getBoundingClientRect().height` at 375, 768 and 1440, and set the `min-h` per breakpoint from those numbers.

4. **A stale "will show" hint makes a blank block appear, then collapse.** `apps/web/src/components/sections/home/sections/home-for-you.tsx:15,48-50,61`
   - The hint is one browser-wide key (`bid:for-you:will-show`), not per user and not per interest set.
   - **Failure scenario:** a buyer whose row showed yesterday removes their interests, or their department's lots all end. On a shared device, buyer A had a row and buyer B, with no interests, signs in. On the next home load, a blank 1000px/790px area shows under the hang section, then collapses when the API answers `null`. That is a flash and a large layout shift for a signed-in buyer, and H11 says "Otherwise: nothing shows". Visitors aren't affected.
   - **Fix:**
     - Key the hint by user id (`bid:for-you:will-show:<id>`).
     - Clear it when interests are saved in `AuctionInterestsSettingsForm`.
     - Optionally, render a skeleton of lot cards (`HomeLotGrid` skeleton) rather than an empty `aria-hidden` box, so a kept space at least reads as loading.

## Nits

- `home-for-you.tsx:56-66`: the 429 path goes through `fetchForYouRow`, which returns `null`, so `rememberWillShow(false)` runs. A rate-limited reload then forgets that this buyer has a row, and the next load shifts. Treat non-OK responses as "unknown" and leave the hint alone.
- `route.ts:27-29`: staff or seller accounts without a Bid profile make `getServerCategoryInterests` throw on every home load, and every one is logged with `console.error`. Make a 403/404 from the interests read answer `null` without the error log.
- `marketing-for-you-row.tsx:22`: the comment says the height was "measured from the filled row", and the PR body says 997px at 375. The constant is 1000px. Fine, but see finding 3.
- `for-you-rate-limit.ts`: the in-memory limiter is per instance, the same as the other web limiters (`contact`, `private-sales`, onsite actions). That's acceptable, but noted: with N instances the effective limit is 30·N.
- `for-you.server.ts:30-42`: `artistNames` is a mutable closure written per interest and read by `toCard`. It's correct today only because `pickForYouRow` returns right after the matching interest's fetch. Returning `{ lots, artistNames }` from `lotsFor` would make that explicit.

## Checked and correct

- **Who:**
  - `HomeForYou` returns `null` and fetches nothing when signed out or while the session is pending (`home-for-you.tsx:53-55,69`). Mutation M7 (removing the guard) is caught.
  - The API returns 401 with no reads when signed out (`route.ts:16-17`). Mutation M2 is caught.
- **Own interests only:**
  - `getServerCategoryInterests` calls `authedServerFetch("/users/me/category-interests")` with the caller's session. No user id comes from the request.
  - The repository orders by `sort_order, category_id` (`drizzle-category-interests.repository.ts:26`), so "first interest" is the buyer's order.
- **Rule:**
  - `pickForYouRow` takes the first interest with `>= 4` lots, caps at 4 and reads lazily.
  - Mutation M1 (`>= 1`) is caught by 2 tests.
- **Public only:**
  - `fetchHomeLots` goes through `catalogueFetch` with no cookies or auth, so the API treats it as anonymous. `listLotsForPublicApi` adds `requirePublicParentSale`: sale status `scheduled/active/ended` (or an ATG-owned draft, the same as the rest of the home page), `is_test = false`, not deleted. Lot statuses are limited to the requested `active,scheduled`.
  - Draft (unannounced) sales, cancelled sales, test sales and draft (unpublished) lots cannot appear.
  - Departments come from `getPublicCategories`, so non-public categories are dropped.
- **Copy:**
  - "From <department>", "Because you chose <department>" and "Change interests" are exact.
  - The label is one exported constant (F4). Mutation M6 (changing the label) is caught.
- **Link:**
  - `bidSettingsHref("interests")` gives `/settings#interests`, and `bid-settings-sections.tsx:97` renders the editable interests form with that id.
  - `/settings/interests` also redirects there. Mutation M5 is caught.
- **Placement:**
  - `<HomeForYou>` sits directly after the live/hang branch and before `HomeSectionsView` in `page.tsx:92`, in every state (§6).
- **Cache:**
  - `revalidate = 60` is kept, and `getHomeData` is unchanged.
  - The row is a client fetch (H11 "Loading").
  - The endpoint answers `Cache-Control: private, no-store` on 200, 401 and 429.
  - (Pre-existing and out of scope: `getHomeData` already reads the session cookie, and the page awaits `searchParams`.)
- **Visitors:**
  - No space is kept and nothing renders. The SSR output and first client render are both `null`, so there's no hydration mismatch.
- **Rate limit:**
  - 30 per minute per user id, 429 with `Retry-After: 60`, using the shared `createInMemorySlidingWindowRateLimiter`.
  - The sibling `/api/me/menu-context` has no limit, so this is stricter than its closest neighbour. Mutation M3 is caught.
- **Cards:**
  - The row uses `HomeLotGrid` with `homeLotCard`, the standard lot cards that go through `CardLink`. Watch state is passed through.
- **F3:**
  - `MarketingForYouRow` is presentation only in `@auction/marketing-ui`, exported at `./marketing-for-you-row`.
  - The product supplies the department, the href, the `Link` and the cards.
  - Web's `globals.css` `@source` covers `packages/marketing-ui/src`, so the `min-h-[…]` classes are generated.
- **Accessibility:**
  - The section is labelled by its `h2`, and the "Change interests" link has an sr-only " for <department>" suffix.
- **Static checks:**
  - Everything listed in "Commands run" passes, including `lint:e2e-tags`.
  - `tsc --noEmit` (web) and `biome check` on the changed files are clean.

## Commands run

```
git fetch origin main feat/bid-for-you-row && git checkout FETCH_HEAD
git diff --stat origin/main...HEAD; git diff origin/main...HEAD -- '*.ts' '*.tsx' '*.json'
pnpm install --frozen-lockfile
pnpm turbo run build --filter=@auction/marketing-ui^... --filter=@auction/web^...
(apps/web) npx vitest run src/lib/home-sections/for-you.test.ts src/app/api/me/for-you/route.test.ts \
  src/components/sections/home/sections/home-for-you.test.tsx            # 15 passed
(packages/marketing-ui) npx vitest run src/marketing-for-you-row.test.tsx # 3 passed
# Mutations (each reverted after its run with `git checkout -- .`):
#  M1 pick >= 1                     -> 2 failed   (caught)
#  M2 drop auth check               -> 1 failed   (caught)
#  M3 drop rate limit               -> 1 failed   (caught)
#  M4 statuses += "ended"           -> all pass   (NOT caught, finding 1)
#  M5 wrong Change interests href   -> 1 failed   (caught)
#  M6 change label text             -> 2 failed   (caught)
#  M7 render/fetch when signed out  -> 1 failed   (caught)
#  M8 reorder interests             -> all pass   (NOT caught, finding 1)
#  M9 always reserve room           -> all pass   (NOT caught, finding 2)
pnpm run lint:e2e-tags lint:e2e-portfolio lint:web-guardrails lint:client-boundary lint:deps lint:layers \
  lint:bid-public-kit lint:route-js-budget lint:compositor lint:client-copy lint:brand-name lint:test-mocks \
  lint:ui-guardrails lint:web-barrel-imports lint:datetime lint:web-hop-links   # all exit 0
(apps/web) npx tsc --noEmit -p .                                              # clean
pnpm biome check <changed source dirs>                                        # clean
python3 (PNG header read) for screenshot sizes; opened screenshots in an image viewer
grep/sed reads of: get-home-data.ts, settings-links.ts, bid-settings-sections.tsx, category-interests.server.ts,
  drizzle-category-interests.repository.ts, home-fetchers.ts, catalogue-fetch.ts, lot-public-api.ts,
  lot-list-filters.ts, catalog-public-visibility.ts, api/me/menu-context/route.ts, globals.css
```

Verdict: FIX FIRST

## Fixes after review

Branch `feat/bid-for-you-row` (merged `origin/main` first, no rebase).

| # | Finding | Fix commit | Evidence |
|---|---|---|---|
| 1 | `loadForYouRow` untested | `0bd6a126` | New `for-you.server.test.ts` (6 tests). Mutations re-run: `statuses += "ended"` and reordered interests each fail 1 test. Also covers the public-category skip, the anonymous `fetchHomeLots` source and per-interest artist names. |
| 2 | "No room while loading" test did not test loading | "keep the room hint per buyer" commit | `home-for-you.test.tsx`: fetch never resolves, with no hint, hint `0`, or only another buyer's hint; container stays empty. Mutation `setExpectRow(userId !== null)` now fails 3 tests. |
| 3 | Screenshots / reserved height | **not done** | Needs a production build against a seeded full stack (DB, Redis, API, signed-in buyer), which this unattended run could not bring up. No screenshots retaken, no heights measured; `FOR_YOU_RESERVED_HEIGHT` unchanged and flagged unverified in the PR body. Still open. |
| 4 | Stale browser-wide hint | "keep the room hint per buyer" commit | Key is `bid:for-you:will-show:<userId>` (`for-you-hint.ts`); `AuctionInterestsSettingsForm` clears all hints on save (new test fails without the call). Skeleton (optional) not done: reserved box stays an empty `aria-hidden` block. |

Nits:
- 429 forgetting the hint: `fetchForYouRow` now throws on non-OK, and the component leaves the hint alone. Test fails with the old behaviour.
- 403/404 logging: route answers `data: null` without `console.error` for `DashboardFetchError` 403/404 (commit "answer no row, unlogged"); 2 new tests fail without it, and a 500 still logs.
- Comment/PR height mismatch: PR body rewritten; the value is unverified (see 3).
- Per-instance limiter: left as is (same as sibling limiters), as the review accepts.
- `artistNames` closure: removed; lots are returned paired with their names.

Checks: `tsc --noEmit` clean, `biome check .` clean, all static-checks lints incl. `lint:e2e-tags` exit 0, affected tests (`--maxWorkers=2`): web 171, marketing-ui 790 passed.

## Final recheck (head 3c076bfa)

Independent recheck of `feat/bid-for-you-row` at `3c076bfa`. I read the full diff `c9dc9a33..3c076bfa` and re-ran everything from a clean install and build. The branch is 1 commit behind `origin/main` (`9cd61ee3`, unrelated), and `git merge-tree` merges it cleanly.

### Findings

| # | Status | Evidence |
|---|---|---|
| 1 `loadForYouRow` untested | **Fixed** | `for-you.server.test.ts` exercises the real loader with its five dependencies mocked. Each mutation below was applied locally, run, then reverted, and each turns a test red. `statuses += "ended"`: 1 fail. Interests reversed before the walk: 1 fail. `limit: 8`: 1 fail. The public-category skip and the no-interests `null` are both asserted. |
| 2 "No room while loading" not tested | **Fixed** | The fetch never resolves, with no hint, with hint `0`, and with only another buyer's hint. `setExpectRow(userId !== null)` (the old M9): 3 fail. |
| 3 Screenshots / reserved height | **Open** | Not touched since the first review: `git diff 2f1aad63 HEAD -- docs/design/screenshots/bid-for-you` is empty. I re-opened `signed-in-1440-light-row.png`. It is still 1440×791, clipped through the Bid buttons, with the 4th card in hover ("Quick look", underlined title) and the dev indicator showing. 768 and 320 are still missing, and there is no in-context or full-page signed-in shot. `FOR_YOU_RESERVED_HEIGHT` is still the unmeasured `min-h-[1000px] lg:min-h-[790px]`. |
| 4 Stale browser-wide hint | **Fixed** (optional skeleton not done) | The hint key is `bid:for-you:will-show:<userId>`. Saving interests clears every `bid:for-you:will-show:*` key and leaves other keys alone. Mutations: one shared key for all users, 2 fail. No clear on save, 1 fail. Clearing every localStorage key, 1 fail. |

### Nits

- **429 path: fixed.** `fetchForYouRow` now throws on any non-OK response, and the component leaves the hint alone. Returning `null` on non-OK again: 1 fail.
- **403/404 logging: fixed.** Those statuses answer `data: null` with no log, and a 500 still logs. Making the check always false: 2 fail.
- **`artistNames` closure: fixed.** Each lot is now paired with its names, covered by the "names each card's artist" test.

### Regressions

- None found.
- The original mutations are still caught: M1 (`>= 1`) fails 5 tests, M7 (fetching when signed out) fails 1. The 401 path, rate limit, placement, copy and link code is unchanged from the first review.
- The 401 and 429 bodies now go through the throw path. Both are covered, and both still render nothing.

### Checks run on `3c076bfa`

- `pnpm install --frozen-lockfile`, then `turbo build` of the web and marketing-ui dependencies: OK.
- PR test files (5 files, `--maxWorkers=2`): 34/34 pass.
- Affected web directories (`lib/home-sections`, `api/me`, `components/sections/home`, `components/dashboard`, `(marketing)/(home)`), `--maxWorkers=2`: 84 files, 439 tests, all pass.
- marketing-ui, full suite: 790/790 pass.
- `tsc --noEmit` for web and for marketing-ui: clean.
- `biome check .`: 0 errors. The 3 warnings are pre-existing, in `packages/staff-ui/.../changes-table.contrast.test.ts`, which this PR doesn't touch. The changed files alone are clean.
- Every static-checks script in `ci.yml` exits 0: `lint:e2e-tags`, `lint:e2e-portfolio`, `ui-guardrails`, `client-boundary`, `admin-capability-drift`, `brand-name`, `client-copy`, `compositor`, `datetime`, `deps`, `legal-names`, `lib-admin-boundaries`, `route-js-budget`, `seller-commission`, `staff-legacy-shell`, `bid-public-kit`, `web-barrel-imports`, `staff-route-composition`, `staff-list-template`, `test-mocks`, `web-guardrails`, `web-hop-links`, `z-schema-transform`, `layers`, plus `lint-queue-registry`.

### Remaining items

1. **Finding 3 (not mechanical, so not fixed here).** This needs a production build (`next build && next start`) against a seeded stack with a signed-in buyer:
   - Measure the filled row's `getBoundingClientRect().height` at 375, 768 and 1440.
   - Set `FOR_YOU_RESERVED_HEIGHT` per breakpoint from those numbers. 768 is currently covered by the 1000px value, which was never measured.
   - Retake the screenshots without the dev overlay or a hover, at 1440, 768, 375 and 320, light and dark.
   - Show the row in context below the live or hang section, plus a signed-in buyer with no row.

   Until then, a buyer whose row was kept gets a layout shift of unknown size when it loads, and the §8 screenshot requirement is unmet.
2. Optional, from finding 4: a lot-card skeleton instead of the empty `aria-hidden` box.

Verdict: FIX FIRST. The code is ready to ship. Only finding 3 remains: the reserved height has not been measured, and the §8 screenshots are missing.

## Fixes after recheck

Finding 3 is addressed on `feat/bid-for-you-row` in commit `a468c88cd` (after merging `origin/main` in `68572a136`, no rebase).

### Measured heights

Production build (`next build`, `next start`) of `apps/web` against a local seeded stack (Postgres, Redis, auth, API), signed in as a seeded buyer with one interest (Contemporary, 4 lots). The filled row is `[data-testid="home-for-you"]`, `getBoundingClientRect().height`:

| Width | Grid | Height (px) |
|---|---|---|
| 320 | 2 col | 1006.5 |
| 375 | 2 col | 1055.25 |
| 414 | 2 col | 1054 |
| 600 | 2 col | 1286.5 |
| 767 | 2 col | 1495.25 |
| 768 | 3 col | 1225.3 |
| 900 | 3 col | 1335.3 |
| 1024 | 3 col | 1398.6 |
| 1279 | 3 col | 1611.1 |
| 1280 | 4 col | 766.5 |
| 1440 | 4 col | 816.5 |
| 1920 | 4 col | 816.5 |

The old `min-h-[1000px] lg:min-h-[790px]` was wrong: the grid is 2 columns below 768, 3 from `md` to 1279 (4 lots wrap to two rows) and 4 only from `xl` (1280). At 1024 the row is about 1400px against a reserved 790px.

A single number per breakpoint cannot hold within a range, because the cards scale with the width. `FOR_YOU_RESERVED_HEIGHT` is now a line through the measured points per range (phone: about 1055px at 375 to 414 and 1.25px per px above; md: 75.5vw + 645px; xl: 31.25vw + 366.5px, capped at 817px).

Placeholder versus filled row, measured in the browser with the API delayed, as the shift of the section below when the row fills (13 widths): 0.0 to 0.7px at 320, 375, 414, 600, 767, 768, 1279, 1280, 1350, 1440 and 1920; +10.8px at 900 and -19.5px at 1024.

Test: `marketing-for-you-row.test.tsx` evaluates the class string and pins it to `FOR_YOU_MEASURED_HEIGHTS` (within 10px at 375, 768 and 1440, within 60px at every measured width).

### Screenshots (`docs/design/screenshots/bid-for-you/`)

`signed-in-{320,375,768,1440}-{light,dark}-in-context.png` (the row between Live now and Recent results, tall viewport so the sticky header and tab bar sit where a person sees them) and `signed-in-{320,375,768,1440}-{light,dark}-page.png` (full page). Production build, so no dev indicator; cookie banner dismissed; the pointer is never moved, so no hover. The old `signed-in-*-row.png` files are removed. I opened every image.

### New observations (not fixed, outside this finding)

1. At 320px the heading "From Contemporary" runs into the "Change interests" link (the long word overflows its box into the gap; no space between them). 375 and wider are fine.
2. From 768 to 1279 the grid is 3 columns, so 4 lots leave one card alone on a second row (also visible in Recent results). Consider 3 lots or 4 columns from `md` for this row.
3. In the full-page shots of the mobile widths the fixed tab bar shows mid-page: an artifact of full-page capture; the in-context shots are clean.
4. In the 1440 dark full page the live hang strip is missing and the 1440 light one shows broken thumbnails (seed data has no media). Neither is in the For you row.

### Checks

`tsc --noEmit` (web, marketing-ui) clean; `biome check` clean on the changed and affected paths; every static-checks guard listed above incl. `lint:e2e-tags` exits 0; marketing-ui 793/793, web home-sections and home components 157/157 (`--maxWorkers=2`).

## Final recheck (head a468c88c)

Independent recheck of `feat/bid-for-you-row` at `a468c88c` ("Bid home: reserve the For you row at its measured height, retake screenshots"). Only finding 3 was open. Everything else was re-run, not re-reviewed: `a468c88c` touches only `marketing-for-you-row.{tsx,test.tsx}` and the screenshots. The branch is 7 commits behind `origin/main`, and `git merge-tree` merges it cleanly.

### Reserved height: verified

I brought up my own production stack:
- Postgres 16 and Redis.
- `db:migrate`, `db:seed:local`, `db:roles` and `db:configure-oidc-clients`, with the env from `e2e-pr.yml`.
- `turbo build` of api, auth-app and web.
- `start` for api and auth, and `scripts/ci/start-e2e-web.mjs` for web (the standalone production server, so no dev overlay).

I signed in as the seeded complete client through the repo's `setup-client` Playwright project. That buyer got one interest, Contemporary, which is the only seeded department with 4 or more public active or scheduled lots (7).

I used my own script, not the fixer's. Each width runs in a fresh context:
1. Load `/` and wait for `[data-testid="home-for-you"]`, then `document.fonts.ready`. Read `getBoundingClientRect().height`.
2. Reload with `/api/me/for-you` held, so the hint `bid:for-you:will-show:<id>=1` keeps the placeholder. Read the placeholder height and the next section's page offset.
3. Release the request, then read the offset again. The difference is the shift.

| Width | Filled (mine) | Filled (PR) | Placeholder | Shift below on fill |
|---|---|---|---|---|
| 320 | 1006.5 | 1006.5 | 1005.8 | +0.7 |
| 375 | 1055.25 | 1055.25 | 1054.75 | +0.5 |
| 414 | 1054 | 1054 | 1055 | −1.0 |
| 500 | 1161.5 | 1161.5 | 1161 | +0.5 |
| 600 | 1286.5 | 1286.5 | 1286 | +0.5 |
| 767 | 1495.25 | 1495.25 | 1494.75 | +0.5 |
| 768 | 1225.31 | 1225.31 | 1224.83 | +0.5 |
| 900 | 1335.33 | 1335.33 | 1324.5 | +10.8 |
| 1024 | 1398.64 | 1398.64 | 1418.11 | −19.5 |
| 1279 | 1611.14 | 1611.14 | 1610.64 | +0.5 |
| 1280 | 766.5 | 766.5 | 766.5 | 0 |
| 1300–1400 | = PR | = PR | = filled | 0 |
| 1440 | 816.5 | 816.5 | 816.5 | 0 |
| 1920 | 816.5 | 816.5 | 817 | −0.5 |

- Every `FOR_YOU_MEASURED_HEIGHTS` value reproduces to the pixel.
- At 375, 768 and 1440 the shift is at most 0.5px, so there is no layout shift when the row fills.
- The fitted lines are worst at 1024 (−19.5px) and 900 (+10.8px). That is acceptable.
- The old `lg:min-h-[790px]` would have been about 610px short at 1024.

**Pin test.** `marketing-for-you-row.test.tsx` evaluates the class string per range. I changed each range one at a time:
- md offset 645 → 700px: 2 tests fail.
- xl range set back to `790px`: 1 test fails.
- Phone range set to `1000px`: 2 tests fail.
- Each change was reverted afterwards.

**Caveats (nits, not blocking):**
- The measurements use Playwright's default hidden scrollbars, where `100vw` equals the content width. With a classic 15px scrollbar (desktop Windows/Linux), the placeholder runs taller than the row. I measured that by launching without `--hide-scrollbars`:
  - 768: −12px
  - 1024: −32px
  - 1279: −12px
  - 1280 and 1440: −4.7px

  All of these are within the test's 60px band, and the shift is upward (the page below moves up).
- The heights come from one department, "Contemporary", whose heading wraps to two lines at 375 and below. A shorter or longer department name changes the row by one heading line, about 30px.
- The test compares the constant with a table in the same file, so a future edit can change both without re-measuring. The doc comment says to re-measure, and that's the only guard.

### Screenshots: opened all 20

I opened every file. For the 8 `*-page.png` I tiled each tall image into strips so I could see it at full width.

The 16 new signed-in shots (`{320,375,768,1440}-{light,dark}-{in-context,page}`):
- Production build: no Next dev indicator anywhere and no hover state.
- Placement matches H11/§6: the row sits directly below the live section or hang, and above Recent results.
- None of them is clipped.
- 768 is the 3-column layout, with the 4th card alone on a second row.

**Still open:**

1. **The signed-out shots were not retaken.** `signed-out-{375,1440}-{light,dark}-page.png` are unchanged since `2f1aad63`.
   - All four still show the Next dev indicator ("N" bubble, bottom left).
   - The 375 shots also show the floating dev avatar bubble.
   - They are first-viewport only, and 768 and 320 are missing.
   - Finding 3 asked for these to be retaken from a production build at all four widths, light and dark.
2. **No "signed-in buyer with no interests" shot.** §7 lists this state, and finding 3 asked for it. The PR's guarantee is that this buyer sees no row and no gap, but no shot shows that.
3. **At 320 the heading collides with "Change interests"** (`signed-in-320-{light,dark}-{in-context,page}.png`). This is a defect in the new row at a width §8 requires, and the fixer's notes already flag it.
   - "Contemporary" is one long word. It overflows the `min-w-0` heading box and runs into the link, with no space between them.
   - Fixing it (stacking or wrapping the action below 375, or `overflow-wrap` on the heading) changes the row's height at 320. That means re-measuring the 320 point and retaking the 320 shots, so it is not a mechanical fix.

**Observation, not this PR:** every card in the row reads "Not sold" above a "Bid" button. The seeded lots are `active` or `scheduled`, but their closing times ("Closes 4 Sep 13:00") have passed, so the cards show the closed wording. Nothing in this PR causes it, but the screenshots aren't clean evidence of an "upcoming or live" row. A reseed with future dates would fix them.

### Checks run on `a468c88c`

- `pnpm install --frozen-lockfile`, then `turbo build` of api, auth-app and web (includes `@auction/web:typecheck`): OK.
- `tsc --noEmit` for web and for marketing-ui: clean.
- `pnpm exec biome check .`: 0 errors. The 3 warnings are the known pre-existing ones in staff-ui.
- Every static-checks guard in `ci.yml` exits 0: `lint:e2e-tags`, `lint:e2e-portfolio`, `ui-guardrails`, `client-boundary`, `admin-capability-drift`, `brand-name`, `client-copy`, `compositor`, `datetime`, `deps`, `legal-names`, `lib-admin-boundaries`, `route-js-budget`, `seller-commission`, `staff-legacy-shell`, `bid-public-kit`, `web-barrel-imports`, `staff-route-composition`, `staff-list-template`, `test-mocks`, `web-guardrails`, `web-hop-links`, `z-schema-transform`, `layers`, plus `lint-queue-registry`, `ci:shop-architecture`, `ci:seo-migration`, `ci:docker-patches` and `ci:identity-exit-criteria`.
- marketing-ui, full suite, `--maxWorkers=2`: 122 files, 793/793 pass.
- web affected directories (`lib/home-sections`, `api/me`, `components/sections/home`, `components/dashboard`, `(marketing)/(home)`), `--maxWorkers=2`: 84 files, 439/439 pass.
- Integration: `packages/persistence` `drizzle-category-interests.repository.integration.test.ts` against the migrated Postgres, `--maxWorkers=2`: 1/1 pass. This is the only integration suite on the row's data path, and the PR changes no API or persistence code.
- Live end-to-end on the production stack:
  - The row renders for the buyer with an interest.
  - The hint is stored per user id.
  - The placeholder is kept on reload and swapped for the row with no measurable shift at 375, 768 and 1440.

### Remaining items

1. Fix the 320 heading and "Change interests" collision in `MarketingForYouRow`, re-measure 320 (and 375 if the header changes there), and update `FOR_YOU_MEASURED_HEIGHTS` and the 320 screenshots.
2. Retake the signed-out shots from a production build at 1440, 768, 375 and 320, light and dark, with no dev indicator. Add a signed-in buyer with no interests (no row, no gap) at the same widths.
3. Optional: reseed or shift lot dates so the row's cards read as live or upcoming in the evidence. Check the md range with a classic scrollbar.

None of these is a trivial mechanical fix, so nothing was pushed to the PR branch.

Verdict: FIX FIRST. The reserved height is now real: measured, reproduced independently to the pixel, and pinned by tests. The code is otherwise ready. What's left is finding 3's screenshot half: the signed-out shots still carry the dev overlay and miss two widths, the signed-in no-row state has no shot, and the 320 shots show the new row's heading running into its link.

## Fixes after recheck 2

All three "Still open" items from the final recheck (head `a468c88c`) are addressed on `feat/bid-for-you-row`. `origin/main` was merged first (`2c22e376d`, no rebase); the fixes are in `ea58e98f3`.

### 1. 320 heading collision

`MarketingSectionHeader` gets an opt-in `stackActionOnNarrow` prop (used only by `MarketingForYouRow`). Below 375px the "Change interests" link stacks under the heading (`flex-col`, back to a row at `min-[375px]`), and the heading box has `[overflow-wrap:anywhere]` so a long one-word department cannot overflow. 375 and wider are unchanged. A unit test pins both classes.

Measured on a production build (`next build`, standalone `start-e2e-web.mjs`) against a local seeded stack, signed in as the seeded client `user1@lax.bid` with one interest, "Watches & Clocks" (4 lots). The heading and link boxes no longer overlap at any width (checked by bounding boxes), and the page has no horizontal overflow.

Filled row `[data-home-section="forYou"]` height, `getBoundingClientRect().height`, and the shift of the next section when the placeholder (API held, hint kept) is swapped for the row:

| Width | Filled (px) | Placeholder (px) | Shift on fill (px) |
|---|---|---|---|
| 320 | 1061 | 1060.6 | +0.4 |
| 375 | 1103.75 | 1103.4 | +0.4 |
| 414 | 1112.5 | 1112 | +0.5 |
| 500 | 1151.5 | 1151.5 | 0 |
| 600 | 1276.5 | 1260 | +16.5 |
| 767 | 1441.25 | 1441.2 | +0.1 |
| 768 | 1247.31 | 1247.3 | 0 |
| 900 | 1333.31 | 1326.5 | +6.8 |
| 1024 | 1352.63 | 1400.9 | −48.3 |
| 1279 | 1565.13 | 1553.9 | +11.2 |
| 1280 | 788.5 | 775 | +13.5 |
| 1300 | 794.75 | — | — |
| 1350 | 788.38 | — | — |
| 1400 | 804 | — | — |
| 1440 | 816.5 | 817 | −0.5 |
| 1920 | 816.5 | 817 | −0.5 |

`FOR_YOU_MEASURED_HEIGHTS` and `FOR_YOU_RESERVED_HEIGHT` were refit to these (phone `max(min(1112px, 77.7vw+812px), 108.5vw+609px)`, md `60vw+786.5px`, xl `min(817px, 31.25vw+375px)`); the pin test still requires within 10px at 375, 768, 1440 and 60px everywhere (largest miss 48px at 1024).

Caveat: the numbers differ from the earlier table (Contemporary) because the department changed. Card content, not the row, moved the numbers: 375 was 1055 and is now 1104 with this department's lots. 1024 is the worst fit (the three-column cards here have shorter titles than before). Heights follow the department's card text, as the earlier notes said.

### 2. Dates

The seed's lot closing times were in September. Following the repo's clock-relative seeders, I ran `db:seed:demo-topup` and `db:seed:demo-full` (both build from `Date.now()`), which added sales and lots relative to today. "Watches & Clocks" has only future lots, so the cards read "1d 18h left", "Opens in 4d 3h" and "Opens Mon 11 Jan 2027". No data was hand-edited. The only direct write was the buyer's interest row (what the interests page writes).

### 3. Screenshots (`docs/design/screenshots/bid-for-you/`)

All from the production build, light and dark, 320/375/768/1440:
- `signed-in-{w}-{light,dark}-in-context.png` and `-page.png` (16, retaken: the row changed height and 320 changed layout).
- `signed-out-{w}-{light,dark}-page.png` (8, full page, no dev indicator or dev avatar).
- `signed-in-no-interests-{w}-{light,dark}-page.png` (8, seeded buyer `collector@lax.bid` with no interests: Live now is followed directly by Coming up, no row, no gap).

I opened all 32. Three (no-interests 320 light, signed-out 768 light, signed-out 1440 dark) first came out with the Live now strip not loaded, so they were retaken with a longer settle and now match their light/dark partners in height.

Not part of this change, seen in the shots:
- At 320 two cards' "Opens Mon 11 Jan 2027" lines touch ("2027Opens"); shared lot card.
- At 768 the "Hear about new sales first" block squeezes its text into a narrow column (signed-out).
- In the full-page mobile shots the fixed tab bar shows mid-page (full-page capture artifact); in-context shots are clean.
- Sale thumbnails are broken because the sandbox has no network for media.

### Checks

- `tsc --noEmit` (web, marketing-ui): clean. `biome check .`: 0 errors (3 pre-existing warnings).
- All guards exit 0: ui-guardrails, client-boundary, admin-capability-drift, deps, layers, web-guardrails, web-hop-links, lib-admin-boundaries, staff-legacy-shell, bid-public-kit, web-barrel-imports, datetime, staff-route-composition, staff-list-template, z-schema-transform, e2e-portfolio, e2e-tags, test-mocks, client-copy, brand-name, seller-commission, compositor, legal-names.
- marketing-ui full suite, `--maxWorkers=2`: 123 files, 802/802. web `lib/home-sections` and `components/sections/home`: 32 files, 187/187.

## Final recheck 3 (head e7eb46a2)

Independent recheck of `feat/bid-for-you-row` after "Fixes after recheck 2". The PR head was `ea58e98f`. It merges `origin/main` cleanly (`git merge-tree`, 6 commits behind), so nothing was merged. I pushed one small fix on top as `e7eb46a2` (see 2 and 3 below).

### Stack

I brought up my own production stack:
- Postgres 16 and Redis.
- `db:migrate`, `db:seed:local`, `db:roles` and `db:configure-oidc-clients`, with the env from `e2e-pr.yml`.
- `db:seed:demo-topup` and `db:seed:demo-full`.
- `turbo build` of api, auth-app and web.
- `start` for api and auth, and `scripts/ci/start-e2e-web.mjs` for web (the standalone server, so no dev overlay).

Accounts:
- `user1@lax.bid` signed in through the repo's `setup-client` project, with one interest row, Watches & Clocks.
- `collector@lax.bid` signed in the same way; it has no interests.

I used my own measuring script, not the fixer's.

### 1. 320 heading and "Change interests": fixed

I checked bounding boxes at 320, 340, 360, 374, 375, 414, 500, 600, 767, 768, 900, 1024, 1279, 1280, 1300, 1350, 1400, 1440 and 1920:
- The heading box and the link never overlap.
- `documentElement.scrollWidth − clientWidth` is 0 at every width, so there is no horizontal overflow.
- The `h2` never overflows its box. The largest difference is 0.5px at md, which is sub-pixel rounding.
- From 320 to 374 the link sits under the heading. From 375 up it is back beside the heading.

The two alignment classes conflict, and the stacked layout still resolves correctly:
- `tailwind-merge` 2.6 does not recognise `items-baseline-last`, so `cn` keeps both it and `items-start`.
- In the built CSS `.items-start` comes after `.items-baseline-last`, so `flex-start` wins below 375 and the link is left-aligned. The 320 shots show this.

### 2. `stackActionOnNarrow` changes nothing for other callers: fixed in `e7eb46a2`

At `ea58e98f` the heading box carried `[overflow-wrap:anywhere]` for every `MarketingSectionHeader`, not only behind the new prop. That changed how long words break for every other caller:
- web `MarketingSection` and the saleroom and press headers
- notable results
- product doors
- `ShopSection` and `ArtSection`

The class now applies only when `stackActionOnNarrow` is set. A new test pins the default row and heading classes exactly. It fails when the old code is restored.

Without the prop, the header renders exactly what `origin/main` renders (`cn(base, false)` returns `base`). With the prop, the For you row's classes are unchanged, so the measurements below still hold. The doc comment now names the opt-in exception.

### 3. Measured heights: reproduce to the pixel; pin test tightened in `e7eb46a2`

Filled row and placeholder heights, and the shift of the next section on fill:

| Width | Filled | Placeholder | Shift on fill |
|---|---|---|---|
| 320 | 1061 | 1060.6 | +0.4 |
| 375 | 1103.75 | 1103.4 | +0.4 |
| 414 | 1112.5 | 1112 | +0.5 |
| 600 | 1276.5 | 1260 | +16.5 |
| 768 | 1247.31 | 1247.3 | 0 |
| 1024 | 1352.63 | 1400.9 | −48.3 |
| 1280 | 788.5 | 775 | +13.5 |
| 1440 | 816.5 | 817 | −0.5 |
| 1920 | 816.5 | 817 | −0.5 |

Every `FOR_YOU_MEASURED_HEIGHTS` entry reproduces exactly, including 340, 360 and 374, which I added. The worst shifts on fill are 1024 (−48) and 600 (+16.5). That is acceptable.

I changed one range at a time to see whether the pin test catches it:
- **Caught:** phone `108.5vw+609` → `+680`, md offset → `+840`, the xl cap → `790px`, xl offset → `330`, phone cap → `1080`.
- **Missed:** phone `77.7vw+812px` → `+850` or `+880`. At 320 that reserved 1112px against 1061 measured, a 51px jump, but it stayed inside the 60px band.

The fix (`e7eb46a2`) adds 320 to the strict list, so 320, 375, 768 and 1440 must now be within 10px. The current fit at 320 is 0.4px. Both missed mutations now fail.

One gap remains: raising the xl offset by about 45px is absorbed by the 817px cap, and the test does not catch it. That is a nit.

### 4. Screenshots: opened all 32

The 16 `*-page.png` files are tall, so I tiled them into strips and read every strip.

**Build:** every shot is from the production build. None has the Next dev indicator or the floating dev avatar.

**Coverage:** signed-in (in-context and page), signed-out (page) and signed-in-no-interests (page), each at 320, 375, 768 and 1440, light and dark. Light and dark pairs have identical pixel heights.

**Signed-in:**
- The row sits between the Live now hang and Coming up.
- At 320 "Change interests" stacks under "From Watches & Clocks".
- From 375 up the link sits on the heading's last baseline.
- Cards read "1d 18h left", "Opens in 4d 3h" and "Opens Mon 11 Jan 2027". None is clipped.

**No interests:**
- The shots show Live now followed directly by Coming up.
- Live on the production server, `collector@lax.bid` gets no `[data-home-section="forYou"]` element, not even the placeholder.
- The gap from the bottom of the live section to the Coming up heading is 64px at 320 and 375, and 96px at 768 and 1440. Those are the same as for a signed-out visitor at each width, so there is no extra gap.
- The browser makes exactly one `/api/me/for-you` request.

**Signed-out:** the browser makes no `/api/me/for-you` request, and the page shows no row.

**Nits (not blocking):**
- In `signed-in-{320,375}-{light,dark}-page.png` lot 7 in the row shows its hover state: a "Quick look" pill and an underlined title. The pointer sat over it during the full-page capture. The in-context shots, which are the placement evidence, are clean.
- The fixed tab bar shows mid-page in the mobile full-page shots. This is a capture artifact.
- Outside this PR:
  - At 768 the signed-out "Hear about new sales first" band squeezes its copy into a one-word column that runs into the consent text. That comes from `home-alerts-band.tsx`, which this PR does not touch.
  - At 320 two lot-card date lines touch ("2027Opens"). That is the shared lot card.

### Checks on `e7eb46a2`

- **tsc:** `tsc --noEmit` is clean for web and marketing-ui. `turbo run typecheck` passes for shop, art and marketing-ui (20/20).
- **biome:** `biome check .` reports 0 errors. The 3 warnings are the known pre-existing ones.
- **Guards:** every static-checks guard in `ci.yml` exits 0:
  - `lint-queue-registry`, `ui-guardrails`, `client-boundary`, `admin-capability-drift`
  - `web-guardrails`, `web-hop-links`, `lib-admin-boundaries`, `staff-legacy-shell`, `bid-public-kit`
  - `web-barrel-imports`, `staff-route-composition`, `staff-list-template`, `datetime`
  - `e2e-portfolio`, `e2e-tags`, `z-schema-transform`, `test-mocks`, `client-copy`, `brand-name`
  - `seller-commission`, `compositor`, `route-js-budget`, `legal-names`, `deps`
  - `check-layers`, `check-shop-api-layers`
  - `ci:shop-architecture`, `ci:seo-migration`, `ci:docker-patches`, `ci:identity-exit-criteria`
  - `verify-terraform-prod-var-parity`
- **marketing-ui**, full suite, `--maxWorkers=2`: 123 files, 803/803 pass.
- **web** affected directories, `--maxWorkers=2`: 156 files, 852 pass and 10 skipped. The directories:
  - `lib/home-sections`, `app/api/me`, `components/sections/home`, `components/dashboard`, `(marketing)/(home)`
  - the callers of the shared header: `components/marketing`, `sections/saleroom`, `sections/press`
- **art** `components/layout`: 16/16 pass. shop has no tests in that directory.

### Items

None blocking. Two small mechanical issues were found and fixed on the PR branch in `e7eb46a2` (pushed normally):
1. `[overflow-wrap:anywhere]` leaked to every caller of the shared section header. It is now behind `stackActionOnNarrow`, and a test pins the default classes.
2. The pin test missed phone-range changes of up to about 70px at 320. 320 is now held to 10px.

Nits, not blocking: the xl offset is shielded by the 817px cap in the pin test, and there is hover on lot 7 in the four mobile full-page signed-in shots.

Verdict: SHIP
