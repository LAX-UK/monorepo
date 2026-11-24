# Review: PR #1697 (Bid: image sitemap for lots; Event JSON-LD for hybrid sales)

Reviewed head `a4d12e5b` against base `main` at `d79fd5a8`. The spec is `docs/design/bid-home-ux.md` on `origin/docs/bid-home-ux-spec`; it is not on `main` yet. The relevant parts are §8 PR 6 (H12, H13) and §5.

## Summary

The image sitemap part (H13) is small and well placed:
- There is one shared helper.
- Each lot carries one absolute `image:loc`.
- The lot set and limits are unchanged.
- The test checks the real XML that Next renders.

Three problems stop this from shipping:

1. **The sitemap XML can be invalid.** Image URLs go into the XML without escaping. One lot image URL containing `&` makes the whole sitemap XML invalid, and Google then rejects the entire file.
2. **Hybrid sales can show a venue that does not exist.** A hybrid sale with no venue now gets a made-up `Place` ("LAX Bid") with an empty address. That claims a physical venue LAX has not entered, and Google requires a real address on a `Place`.
3. **The Rich Results Test was not run.** H12 requires a real sale page to be checked in the Rich Results Test and the result recorded in the PR. The PR says it was not done.

A fourth issue predates this PR: `eventStatus: EventCompleted` is not a valid schema.org value. This PR adds a test that locks it in.

The JSON-LD changes (hybrid sales as mixed attendance, plus a cover image) are not listed in H12, which only asks to keep the ItemList and run the Rich Results check. They are a reasonable fix for the "honest online vs hybrid vs offline" goal. But as written they add finding 1, so they need fixing or dropping before merge.

I could not reach Google's Event documentation or schema.org from this run: both hosts are blocked by the session's network policy, so `developers.google.com` and `schema.org` need to be allowed for a live check. The JSON-LD points below are based on my knowledge of those pages, not a fresh fetch. They should be confirmed in the Rich Results Test (finding 3), which is required anyway.

## Findings

1. **Hybrid sale with no venue gets a made-up `Place` with an empty address.**
   - **Where:** `apps/web/src/lib/seo/jsonld/sale.ts:9-24` and `:35-39`.
   - **Why it happens:** Hybrid sales may have a location but do not need one:
     - `packages/validators/src/sale-mode-policy.ts:57-64` sets `allowsLocation: true` with no requirement.
     - The "needs setup" check only flags onsite sales without a venue (`packages/persistence/src/repositories/drizzle-sale.repository.ts:69-81`, `apps/api/src/services/admin/admin-nav-counts.deps.ts:39`).
   - **Failure scenario:** A hybrid sale with every `location*` field null now outputs this (reproduced with a scratch test):
     ```json
     [{"@type":"Place","name":"LAX Bid","address":{"@type":"PostalAddress","streetAddress":""}},
      {"@type":"VirtualLocation","url":"https://…/sales/…"}]
     ```
     That claims an in-person venue called "LAX Bid" with no address. For offline and mixed events, Google requires `location.address` on the `Place`. The Rich Results Test will flag a missing or empty address. This is the "online vs hybrid honestly" case the spec cares about. Before this PR, the same sale was output as online-only, which was incomplete but not false.
   - **Fix:**
     - Build the `Place` only when there is a usable address: a non-empty `locationAddressLine1`, `locationCity` or `locationPostcode`, or the legacy free-form `locationAddress` as `streetAddress`.
     - Leave out empty strings rather than emitting `streetAddress: ""`.
     - For a hybrid sale without a usable address, output `OnlineEventAttendanceMode` with the `VirtualLocation` only. That is the part that is known.
     - Add a test for "hybrid, no venue" and one for "hybrid, legacy `locationAddress` only".

2. **`image:loc` values are not XML-escaped, so one lot can make the whole sitemap invalid.**
   - **Where:** `apps/web/src/lib/seo/sitemap-image.ts:10`, used at `apps/web/src/app/sitemap.ts:75`.
   - **Why it happens:** Next 15.5.21's `resolveSitemap` inserts each image into `<image:loc>${image}</image:loc>` with no escaping (`next/dist/build/webpack/loaders/metadata/resolve-route-data.js`). Lot images may be any absolute `http(s)` URL (`packages/validators/src/media.ts:5-14`, `lot/shared-fields.ts:44`), so a query string is allowed.
   - **Failure scenario:** One lot image `https://cdn.example.test/a.jpg?w=1&h=2` produces `<image:loc>https://cdn.example.test/a.jpg?w=1&h=2</image:loc>`. `xmllint` reports `parser error : EntityRef: expecting ';'` and Python's expat reports `not well-formed`. Google drops the whole `sitemap.xml`, including every lot, sale and artist URL. The old code had the same exposure, but this PR claims "valid absolute `image:loc`", so this is the place to close it.
   - **Fix:**
     - In `lotSitemapImages`, normalise with `new URL(main).href`, then XML-escape `&`, `<`, `>`, `"` and `'`.
     - Add a case with `&` to `sitemap.test.ts` and check that the rendered XML parses as well-formed. That test also catches double-escaping if a future Next version starts escaping on its own.
     - Apply the same helper to sale entries (finding 5).

3. **The H12 Rich Results Test was not run or recorded.**
   - **Where:** PR body, "Rich Results Test (H12): not run".
   - **Failure scenario:** Spec §5 H12 says to check a real sale page in Google's Rich Results Test and record the result in the PR. Without it, PR 6 does not meet its own scope. Findings 1 and 4 are the kind of errors that check exists to catch, and the new hybrid and image output has not been checked against Google at all.
   - **Fix:**
     - Run the Rich Results Test on a live online sale page, an onsite one and a hybrid one, after findings 1 and 4 are fixed.
     - Paste the results (eligible or not, with errors and warnings) into the PR body.
     - Keep the PR body's wording that online-only Event results are not promised until the online check passes.

4. **`eventStatus: https://schema.org/EventCompleted` is not a valid value, and the new test locks it in.**
   - **Where:** `apps/web/src/lib/seo/jsonld/sale.ts:55` (code that predates this PR) and `apps/web/src/lib/seo/jsonld/sale.test.ts:68-72` (new test).
   - **Failure scenario:** The schema.org `EventStatusType` values are `EventCancelled`, `EventMovedOnline`, `EventPostponed`, `EventRescheduled` and `EventScheduled`. Google's Event docs list the same set. There is no `EventCompleted`, so every ended sale page and every ended sale in the homepage ItemList outputs an invalid value. Validators report it, and the new test "marks an ended sale completed" now makes the bug part of the expected behaviour.
   - **Fix:**
     - For ended sales, output `EventScheduled`, since Google's guidance is that past events keep their status, or leave `eventStatus` out.
     - Change the test to expect a status from the valid set.
     - This only touches a line this PR already tests, so it is in scope.

5. **Sale sitemap entries can still output a relative `image:loc`.** This predates the PR but is in the same file.
   - **Where:** `apps/web/src/app/sitemap.ts:102` and `:108`.
   - **Failure scenario:** `resolveMediaSrc` passes root-relative paths through unchanged. A sale whose press preview image is `/images/x.jpg` gets `<image:loc>/images/x.jpg</image:loc>`, and Google ignores relative `image:loc` values. The PR fixed this for lots, while the sale rows in the same sitemap still have it.
   - **Fix:** Route `previewImageSrc` through the same absolute-URL and escaping helper as lots (rename `lotSitemapImages` to something like `sitemapImageLocs`). Add a test row with a root-relative preview.

## Nits

- **Duplicated absolute-URL logic.**
  - `image.startsWith("/") ? \`${base}${image}\` : image` appears in both `sale.ts:67` and `sitemap-image.ts:10`.
  - Extract one `absoluteMediaUrl(src, base)` helper next to `resolveMediaSrc` in `lib/media` and use it in both places. That keeps one rule for "crawlable absolute image URL".
  - It would also give the Event `image` the same `data:`/`blob:` filtering the sitemap has. Today `saleEventJsonLd` outputs `data:` covers as-is (reproduced), although the validators make that unlikely.
- **Test imports a Next internal.** `sitemap.test.ts:1` imports `next/dist/build/webpack/loaders/metadata/resolve-route-data`, which can move in any Next minor version. Add a comment saying it is deliberate, since it pins the real XML output, so whoever upgrades Next knows why it broke.
- **Lot with no images is not checked.** `sitemap.test.ts` uses `arrayContaining`, so lot `d` (no images) is never asserted to have no `<image:image>`. Assert the exact count of `image:loc` entries (4) as well.
- **Unneeded optional chaining.** In `src?.trim()` (`sitemap-image.ts:8`, `sale.ts:59`), the elements are typed `string`, so the `?.` is not needed.
- **Video thumbnail uses the raw cover.** `saleRecordingVideoJsonLd` still receives `input.sale.coverImages[0]` raw (`saleroom-page.seo.ts`). That can be a bare key and is not an absolute URL. It is out of scope, but it is now inconsistent with the new Event `image`.
- **Homepage ItemList output changes.** The ItemList keeps its structure, but its items now include `image` and the hybrid location, because `homeUpcomingItemListJsonLd` reuses `saleEventJsonLd`. Mention this in the PR so "ItemList untouched" is not misread.

## Checked and correct

- **Scope.** The 6 files touched are all sitemap or sale JSON-LD. There is no UI change and no migration. H13 matches the spec. The JSON-LD changes go slightly beyond H12's wording (see Summary).
- **Published lots only.**
  - The lot set is the same `GET /lots` reader with `status: active` and `status: ended`, limit 500 each, unchanged.
  - That reader applies the public lot and sale filters (`publicLotCondition` / `publicSaleCondition`: no test sales, public statuses only).
  - The test checks the call arguments.
- **One main picture per lot:** the first non-blank image only. Lots without one get no `<image:image>`.
- **Absolute URLs.**
  - Bare keys get `NEXT_PUBLIC_MEDIA_BASE_URL` added.
  - Root-relative paths get the site origin added (`getSiteUrl` strips trailing slashes, so there is no `//`).
  - `https` URLs pass through.
  - `data:`/`blob:` sources are dropped.
- **XML structure.** Next declares `xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"` whenever any entry has images and outputs `image:loc` only, with no retired `caption`, `title`, `geo_location` or `license` tags. Both are confirmed in the Next source and in the test.
- **Size limits.**
  - At most 1,000 lot URLs with at most 1 image each, against Google's limit of 1,000 images per URL.
  - The PR adds no URLs, so the 50,000-URL / 50 MB per file limits are not affected.
- **Pictures are real `<img>` elements.** No lot component uses a CSS background image (searched for `backgroundImage` and `bg-[url`).
- **Online and onsite output.**
  - Online and onsite Event output is unchanged apart from the image.
  - Onsite still gets one `Place`. Online still gets a `VirtualLocation` with an absolute `url`.
  - The hybrid output matches Google's mixed-event shape (an array with a `Place` and a `VirtualLocation`) when the sale has a venue.
- **Security.** JSON-LD goes through `jsonLdScript`, which escapes `<` as `<`. No new user input reaches HTML. The new code adds no secrets and no network calls. The only new XML injection risk is the `&` in finding 2.
- **Tests that fail without the change.** I reverted `sitemap.ts` and `sale.ts` to `main` and kept the new tests. 3 of 7 then fail:
  - the sitemap image test;
  - the hybrid test;
  - the image test.

  The other 4 describe existing behaviour and pass on both versions.
- **CI.**
  - `apps/web` vitest picks up `src/**/*.test.{ts,tsx}` and runs in the 8 `web vitest` shards. All 8 passed on the head commit, and `ci-result` is green.
  - `browser-gates` was still running when I checked.
- **PR body claims.** I re-ran the checks it lists. Typecheck, biome and vitest are confirmed clean. My vitest count is higher than the 490 the PR body reports because I also ran `src/lib/media`.
- **Code style.** The new code matches the surrounding idioms: `resolveMediaSrc`, `nonEmpty`, conditional spreads and the `@/lib/seo` layout. The helper is small and has a single responsibility.

## Commands run

```
git fetch origin main docs/bid-home-ux-spec pull/1697/head:pr1697
git diff origin/main...pr1697
corepack pnpm install --frozen-lockfile --filter @auction/web...
corepack pnpm turbo run build --filter='@auction/web^...' --concurrency=2
cd apps/web && npx vitest run --maxWorkers=2 src/app/sitemap.test.ts src/lib/seo src/lib/media src/lib/marketing
  -> 88 files, 529 tests passed
# tests without the change:
git checkout origin/main -- src/app/sitemap.ts src/lib/seo/jsonld/sale.ts
npx vitest run --maxWorkers=2 src/app/sitemap.test.ts src/lib/seo/jsonld/sale.test.ts   -> 3 failed, 4 passed
git checkout pr1697 -- src/app/sitemap.ts src/lib/seo/jsonld/sale.ts
# scratch probe (deleted afterwards): hybrid with no venue, data: cover, '&' in image URL through resolveSitemap
xmllint --noout <sitemap with '&' in image:loc>   -> parser error : EntityRef: expecting ';'
npx biome check <the 6 changed files>              -> clean
npx tsc -p tsconfig.json --noEmit                  -> clean
node scripts/check-test-mocks.mjs | check-undeclared-imports.mjs | check-web-guardrails.mjs | check-datetime.mjs | check-brand-name.mjs -> all pass
GitHub check runs for the PR head                  -> web vitest 1-8 success, ci-result success
WebFetch developers.google.com/.../structured-data/event and schema.org/EventStatusType -> blocked by network policy
```

Verdict: FIX FIRST

## Fixes after review

All on PR branch `feat/bid-image-sitemap-event-jsonld`. Evidence for each: the new tests fail with the fix reverted and pass with it. Final run: tsc clean, biome clean, vitest `--maxWorkers=2` on `src/lib/seo`, `src/lib/media`, `src/lib/marketing`, `src/app/sitemap.test.ts` = 90 files, 541 tests pass; the five `check-*` scripts pass.

| # | Finding | Fix commit | Evidence |
|---|---------|-----------|----------|
| 1 | Hybrid sale with no venue got a made-up `Place` | `0cb55949` | Hybrid without usable address is online-only; empty address fields omitted; legacy `locationAddress` used. Tests: "hybrid without a venue address as online only", "legacy free-form address", "never emits an empty streetAddress". |
| 2 | `image:loc` not XML-escaped | `17ddb03d` | `sitemapImageLoc` escapes `& < > " '`. Tests: `sitemapImageLoc` XML-escapes; sitemap test with `&` checks rendered XML has no bare `&`. |
| 3 | Rich Results Test not run | n/a | Not fixable from a cloud job. PR body states it is run on the test site after merge and keeps the wording that online-only Event results are not promised until then. |
| 4 | Invalid `EventCompleted` | `0cb55949` | Ended sales now `EventScheduled`; test changed to "keeps a valid schema.org status for an ended sale". |
| 5 | Relative `image:loc` on sale entries | `17ddb03d` | Sale previews go through `sitemapImageLoc`. Test: root-relative preview becomes `${BASE}/images/x.jpg`. |

Nits:
- Duplicated absolute-URL logic: new `absoluteMediaUrl` in `lib/media` (`17ddb03d`), used by sitemap and Event `image` (which now drops `data:`/`blob:`; test in `sale.test.ts` and `absolute-media-url.test.ts`).
- Next internal import: comment added in `sitemap.test.ts` (`17ddb03d`).
- Lot with no images: test asserts exactly 4 `image:loc` (`17ddb03d`).
- Needless `?.`: removed (`17ddb03d`, `0cb55949`).
- Video thumbnail raw cover: now absolute via `absoluteMediaUrl` (`81f2cae7`); test `saleroom-page.seo.test.ts` fails without it.
- ItemList output change: noted in the PR body.

## Final recheck (head ced31b3e)

Head `ced31b3e` is the fixer's head `81f2cae7` with `origin/main` (`87515672`) merged in. The branch was 2 commits behind main. The merge had no conflicts and touches none of the PR's 10 files. It is a normal merge commit pushed normally: no rebase, no force push.

### Each finding: scenario re-run, then the fix reverted on its own

For each fix I reverted only its source hunk locally and left the new tests in place. I ran `vitest --maxWorkers=2` on `src/app/sitemap.test.ts src/lib/seo src/lib/media src/lib/marketing`, then restored the file. None of this was pushed. With nothing reverted, all 90 files and 541 tests pass.

| # | Fix reverted locally | Tests that fail | Scenario re-run directly (scratch probe, deleted) |
|---|---|---|---|
| 1 | hybrid `&& hasUsableAddress` gate, and the conditional `address` (empty `streetAddress` restored) | "hybrid sale without a venue address as online only", "never emits an empty streetAddress" (2 of 541) | Hybrid sale with every `location*` field null: `OnlineEventAttendanceMode` with the `VirtualLocation` only, and no made-up "LAX Bid" `Place`. Same result when the city is whitespace only. |
| 1 | `locationAddress` fallback in `saleStreetAddress` | "uses the legacy free-form address as the street line for a hybrid sale" (1) | covered by the test |
| 2 | `escapeXml` in `sitemapImageLoc` | sitemap "escapes & ..." and `sitemapImageLoc` "XML-escapes the URL" (2) | Ran through Next's real `resolveSitemap`. Image URLs `?w=1&h=2&q='x'` and `a b<c>.jpg` came out as `&amp;`, `%27`, `%20`, `%3C` and `%3E`. **`xmllint --noout`: well-formed.** expat parses it back to the original URLs. |
| 3 | n/a | n/a | The PR body states the Rich Results Test is run on the test site after merge, on an online, an onsite and a hybrid sale page, with the result recorded then. It keeps "Event results for online-only sales are not promised until that check passes". Per this recheck's brief, that meets H12. |
| 4 | `EventScheduled` swapped back to the `EventCompleted` ternary | "keeps a valid schema.org status for an ended sale" (1) | The ended sale in the probe outputs `EventScheduled`. |
| 5 | sale preview through `sitemapImageLoc` swapped back to `resolveMediaSrc` | "gives sale entries an absolute image:loc from a root-relative preview" (1) | `/images/x.jpg` becomes `https://bid.example.test/images/x.jpg` in the rendered XML. |
| nit | `data:`/`blob:` filter in `absoluteMediaUrl` | 4 tests across `absolute-media-url`, `sitemap-image` and `sale` | The probe's `data:` cover gives no Event `image`. |
| nit | absolute video thumbnail | "gives the recording video an absolute thumbnail from the cover" (1) | covered by the test |

The other nits are checked in the diff: the comment on the deliberate Next-internal import, the exact count of 4 `image:loc` entries, the removed `?.`, and the ItemList change noted in the PR body.

### Spec (`docs/design/bid-home-ux.md` §5, §8 PR 6)

- **H13: met.** The lot entry carries only `image:loc`, for the first usable picture, absolute and XML-escaped. The lot set is unchanged: the same public reader, `active`/`ended`, 500 each. There is no CSS background use, and no retired image tags are output.
- **H12: met.**
  - The homepage ItemList is kept. Its structure is unchanged; its items now carry `image` and the hybrid location, as noted in the PR body.
  - The Rich Results check is stated as done on the test site after merge, with no Event-results promise for online-only sales.

### Nothing new broken

- On the merged tree:
  - `tsc --noEmit` (apps/web) is clean.
  - `biome check` on the 10 changed files is clean.
  - `check-test-mocks`, `check-undeclared-imports`, `check-web-guardrails`, `check-datetime` and `check-brand-name` all pass.
- **The full `apps/web` vitest suite: 1606 files, 10711 passed, 10 skipped, 0 failed.**
- One residual point, not a blocker. An **onsite** sale with no venue now outputs a `Place` with no `address`; before the PR it output `streetAddress: ""`. Both are equally incomplete for Google. Such sales are already flagged "needs setup" in admin. This predates the PR and is not made worse.

### CI on `ced31b3e`

- Every check run has finished. `ci-result` passed, as did `build`, `static-checks`, web vitest shards 1–8, shop-api vitest 1–4, api vitest 1–2, `test`, the role and identity contracts, `ui-chromium`, the docker images and **`browser-gates`**.
- `shop-v1-phase-smoke`, `art-browser-gates` and `account-browser-gates` were skipped by path filters.
- `browser-gates` also passed on the earlier head `81f2cae7`.

### Merge with main

- `origin/main` `87515672` is an ancestor of `ced31b3e`, so the branch merges cleanly.
- GitHub's `blocked` state only reflects the required review/approval, which is not part of this recheck.

### Commands run

```
git fetch origin main feat/bid-image-sitemap-event-jsonld review-notes-pr1697-review
git checkout -B feat/bid-image-sitemap-event-jsonld origin/feat/bid-image-sitemap-event-jsonld   # 81f2cae7
corepack pnpm install --frozen-lockfile --filter @auction/web... && corepack pnpm turbo run build --filter='@auction/web^...'
npx vitest run --maxWorkers=2 src/app/sitemap.test.ts src/lib/seo src/lib/media src/lib/marketing   -> 90 files, 541 passed
# per-fix local reverts (script, never committed) -> results in the table above; git status clean afterwards
# scratch probe through saleEventJsonLd + resolveSitemap; xmllint --noout -> well-formed
git merge --no-edit origin/main   -> ced31b3e, no conflicts; git push (normal)
npx tsc --noEmit; npx biome check <10 files>; node scripts/check-*.mjs (5)   -> clean / pass
npx vitest run --maxWorkers=4 (all of apps/web)   -> 1606 files, 10711 passed, 10 skipped
GitHub check runs for ced31b3e   -> all success (3 path-skipped), browser-gates success
```

Verdict: SHIP
