# Review: PR #1706, lot preview strip on Coming up cards (spec PR 4: H6, H15)

Reviewed head `082d6fb9` (branch `feat/home-lot-preview-strip`) against `docs/design/bid-home-ux.md` on `main` (`8b428be1`), sections H6 and H15 and section 8 row 4. The brief also listed H13, H18 and H19. H13 is the image sitemap, which is PR 6, not this PR. H18 and H19 are not in the spec at all (it ends at H16), so there was nothing to check for them. The PR body makes the same mistake: it lists "H6, H13, H15, H18, H19".

## Summary

The strip is well built. The presentational component is shared from `@auction/marketing-ui`. Selection is a pure function in `apps/web/src/lib/home-sections/lot-strip.ts`. The data comes from one bounded parallel read with no per-card fetch. The new tests fail without the change. Typecheck, biome and every static guard I ran pass. The H6 layout rules are met: 4 thumbs plus "+N" on row cards, 5 on feature cards from 768px, 1:1 mat boxes, 6px gap, under the meta line, lazy, the exact `sizes`, fixed ratio and no placeholders. H15 is met too: `alt=""` inside the card link.

It cannot merge as it stands:

1. It conflicts with `main`. GitHub reports `mergeable_state: dirty`, with three files in conflict.
2. PR 5 (#1700) has since added a Notable results section, and its lots are not in the strip's claimed pool.
3. The "at most 2 per department" cap is keyed on a lot's first category id, not its department.

Fixing these means re-doing the wiring in `get-home-data.ts`, which has no test today. That is more than a mechanical fix, so I have not changed the PR branch.

## Findings

1. **The PR conflicts with `main` and is no longer correct against it.** The conflicts are in `apps/web/src/components/sections/home/get-home-data.ts:117-200`, `apps/web/src/lib/home-sections/build-home-sections.ts:29-35,145-152` and `build-home-sections.test.ts`. They come from #1700 (Bid home spec PR 5), which merged after this branch was cut.
   - **Failure scenario:** the PR cannot merge. A naive resolution keeps `claimedLotIds` as `cover + hang + rail + results` (`get-home-data.ts:193-197`) and leaves out `allocated.notable`. #1700 reads every results-band sale into `allLots` and places notable lots. Today the strip only takes `active`/`scheduled` lots and Notable results only `ended` ones, so the two cannot collide yet. But the claimed pool would silently stop being "every lot the page placed". It is the only guard for the "each lot appears once" rule, and the next section to place open lots would break that rule unseen.
   - **Fix:** merge or rebase onto `main`. Build `claimedLotIds` from every slot `allocateHomePageLots` returns, including `notable`. Better, have `allocateHomePageLots` return the claimed set itself, so a new section cannot be forgotten. Keep `stripSaleIds` out of both `lotsBySale` and `allLots`, so departments and Notable results see the same sales they do on `main`.

2. **The department cap counts categories, not departments.** See `apps/web/src/lib/home-sections/lot-strip.ts:19-21` (`departmentOf = lot.categoryIds?.[0] ?? lot.categoryId`). Categories are hierarchical (`Category.parentId`), and a lot can carry several `categoryIds`, with the department not necessarily first. The test at `lot-strip.test.ts:112` writes this behaviour in.
   - **Failure scenario:** a mixed sale has lots with `categoryIds` `["impressionism","paintings"]`, `["old-masters","paintings"]` and `["modern","paintings"]`, plus a watch and a car with lower estimates. All three paintings take strip slots while the watch and car are available. That breaks H6's "at most 2 per department while others are available". The same thing happens to any lot whose first id is a style or tag category.
   - **Fix:** after the merge, use `departmentKeyOf(extras.categories)` from `apps/web/src/lib/home-sections/departments.ts` on `main`. It maps any of a lot's categories to one of the department slugs, as Notable results does. Pass the key function into `buildLotStrip` (for example `departmentOf: (lot) => string` on `StripInput`). Change the test to cover a lot whose first category is not its department.

3. **The data wiring has no test, so the "each lot once" rule is unguarded.** I restored `get-home-data.ts` to the merge base while keeping the rest of the PR, and all 125 tests in `src/components/sections/home` and `src/lib/home-sections` still passed.
   - **Failure scenario:** someone drops `claimedLotIds`, leaves out a slot (as in finding 1), or stops reading the coming-up sales. The strip then repeats rail or hang lots, or silently disappears, and CI stays green.
   - **Fix:** pull the read plan and the claimed set out of `getHomeData` into a small pure helper (for example `planComingUpStripReads(homeState, pageSaleIds)` and `claimedLotIds(allocated, cover)`), next to `get-home-data.lot-pool.ts`. Unit-test both: strip sales are read only when `comingUp` shows, never twice, at most `comingUp.max`, and every allocated slot is claimed.

4. **When a strip sale's read fails, the strip quietly falls back to the 4-lot sales-list preview.** See `apps/web/src/lib/home-sections/coming-up.ts:119` (`pool.lotsBySale?.get(sale.id) ?? row.lots`). `getHomeHangSales` skips a sale whose read throws.
   - **Failure scenario:** the lots read for "Winter Evening Sale" times out. The card then shows whichever 4 lots the sales list previews, ranked only among themselves. The featured and highest-estimate lots are missing, against H6's "featured first, then highest low estimate". When the strip has no proper read, H6 says to show no strip.
   - **Fix:** build a strip only from a full read. Return `null` when `lotsBySale` has no entry for the sale, and drop the `row.lots` fallback.

5. **Minor: department tiles can repeat a strip lot.** See `buildDepartments` (`build-home-sections.ts`, the `departments` builder), which falls back to "the latest lot's" picture from `lotsBySale` and ignores the claimed pool.
   - **Failure scenario:** in the upcoming state (Departments right after Coming up, on `main` since #1700), a department with no staff image and no sold lot on the page takes the picture of an unclaimed scheduled lot from the next sale. That is often the very lot that sale's strip shows a few hundred pixels above. This was partly true before this PR for rail lots, but the strip makes the clash much more likely in the state where the two sections sit next to each other.
   - **Fix:** pass the strip lot ids into the departments builder and skip them when choosing a lot picture. Or record the decision as an accepted exception in the spec.

## Nits

- `lot-strip.ts:97` checks `lot.images.length > 0`, but line 108 drops an empty `images[0]`. A lot whose first image is `""` counts toward the minimum of 4 and then vanishes, leaving a strip of 3. Filter on `Boolean(lot.images[0])` instead, as `departments.ts` does.
- `lot-preview-strip.tsx:35,65` hard-codes `marketing-work-mat` and `p-[7%]`, copying the one-frame values. The spec names `lot-card-media-frame.ts` as the source of truth for the frame. Read its `inset` and mat classes, so a change to the frame reaches the strip too.
- At 768px and up, a feature card whose sale has exactly 4 eligible lots gets a 5-column grid with an empty last column. A 5th is only drawn when there are 5 eligible lots. Use `md:grid-cols-5` only when `items.length >= 5`.
- `LOTS_PER_SALE = 100` (`get-home-hang.ts`). For a sale with more than 100 lots, "highest low estimate" is ranked over the first 100 the API returns. This is already true for the rails, but worth a line in the PR's residual risks.
- Spec section 7 asks for "a sale of only cars". The one-department scenario (`strip3`) is a prints-only sale. It proves the same rule, but the named case is missing. The fixtures also reuse one painting SVG twice in the `strip1` feature card, which reads like a duplicate lot in the screenshot.
- The PR body cites H13, H18 and H19. Only H6 and H15 apply, and the commit title says so correctly.

## Checked and correct

- **When it shows:** only for `scheduled`/`active` sales that pass `isPublicCatalogSale`, so no test sales and no drafts. Lots must be `active`/`scheduled` and pass `isPublicCatalogLot`, so no draft, withdrawn, voided or sold lots. Each must have a photo and must not be claimed. A strip needs at least 4 candidates and otherwise returns `null`, so there is never a placeholder or an empty gap (`under4-*` screenshots). Coming up only lists `scheduled` sales (`home-state.ts:237`), so there are no private or unannounced sales.
- **Ordering:** featured lots first, in staff order, then highest low estimate, then lot number. The department cap tops up in rank order when one department is all there is.
- **Layout:**
  - A row card shows 4 thumbs plus "+N", where N is lot count − 4, and no tile when N is 0.
  - A feature card shows 4 below 768px and 5 from 768px. The hidden 5th is `display:none` and lazy, so it is not fetched on mobile.
  - Thumbs are 1:1 `aspect-square` boxes on the mat with the picture whole (`object-contain`), a 6px gap, and sit after the meta and time lines.
  - Images use `loading="lazy"`, `decoding="async"` and exactly `sizes="(min-width:1024px) 7vw, (min-width:640px) 12vw, 22vw"`.
  - The ratio is fixed, so loading does not shift the layout.
  - Card hover zoom on the thumbs comes from the existing `lax-card-media` token, so there is no new motion.
- **Accessibility and H15:** the strip sits inside the card, under the stretched `CardLink` `::after` layer. It has no `<a>` of its own, is `aria-hidden` and uses `alt=""`. The card still has one link.
- **No N+1:** at most `comingUp.max` (3) extra lot reads, joined into the existing `Promise.all` in `getHomeHangSales`. They happen only when `comingUp` shows and skip sales already read. There is no per-card fetch and no client JavaScript (H16).
- **Isolation:** strip-only sales are kept out of `lotsBySale`, so the hang, cover, live tabs and departments see the same sales as before.
- **Shared component:** `LotPreviewStrip` is exported from `@auction/marketing-ui` (subpath export and barrel). It is purely presentational and does no data work. The app picks lots, as F3 asks. Dependency direction is right, and `/dev/coming-up` stays behind `isCoverFixtureReviewAvailable`.
- **Tests fail without the change:** with the implementation files reverted and the tests kept, 7 web tests failed and 2 suites failed to load (`lot-strip.test.ts`, `lot-preview-strip.test.tsx`). Finding 3 covers the gap in this.
- **Screenshots:** all 40 are present, for 5 scenarios at 1440, 768, 375 and 320px, light and dark. I opened `strip1-768-dark`, `strip2-1440-light`, `strip3-1440-light`, `mixed-320-dark` and `under4-375-light`. They match the rules: +36, a 4-lot card with no tile, a one-department sale with +2, 5 thumbs on the feature card at 768, no strip and no gap under 4, and a 320px row that fits with no overflow.

## Commands run

```
git fetch origin main pull/1706/head:pr1706 && git checkout pr1706
git merge-tree --write-tree --name-only origin/main pr1706       # 3 conflicts
pnpm install --frozen-lockfile
pnpm turbo run build --filter=@auction/web^...                   # 33/33
(apps/web) npx vitest run --maxWorkers=2 src/lib/home-sections src/components/sections/home src/app   # 76 files, 455 passed
(packages/marketing-ui) npx vitest run --maxWorkers=2 src/lot-media src/card-link                     # 3 files, 18 passed
# implementation files reverted to merge base, tests kept:
(apps/web) npx vitest run --maxWorkers=2 src/lib/home-sections src/components/sections/home/sections/home-sale-card.test.tsx   # 7 failed + lot-strip suite fails to load
(packages/marketing-ui) npx vitest run --maxWorkers=2 src/lot-media                                   # lot-preview-strip suite fails to load
# only get-home-data.ts reverted:
(apps/web) npx vitest run --maxWorkers=2 src/components/sections/home src/lib/home-sections           # 125 passed (finding 3)
(apps/web, packages/marketing-ui) npx tsc --noEmit -p .                                               # clean
every ci:verify step except turbo typecheck/build and the full test suite, one by one:
  biome check, lint:ui-guardrails, lint:client-boundary, lint:admin-capability-drift, lint:deps,
  lint:layers, lint:web-guardrails, lint:web-hop-links, lint:lib-admin-boundaries,
  lint:staff-legacy-shell, lint:bid-public-kit, lint:web-barrel-imports, lint:datetime,
  lint:staff-route-composition, lint:z-schema-transform, lint:e2e-portfolio, lint:e2e-tags,
  lint:test-mocks, lint:client-copy, lint:brand-name, lint:seller-commission, lint:compositor,
  lint:route-js-budget, lint-queue-registry, ci:shop-architecture, ci:seo-migration,
  ci:docker-patches, ci:identity-boundary, ci:identity-extractability, ci:identity-exit-criteria,
  pnpm turbo run lint                                              # all exit 0
```

Not run: Playwright e2e, axe, visual regression and Lighthouse CI (no seeded API here, and H14 is a separate PR).

Verdict: FIX FIRST

## Fixes after review

All fixes are on `feat/home-lot-preview-strip`: merge commit `895df0772` (origin/main merged in, no rebase, with the fixes below in the same commit) and screenshots commit `32c094631`. The PR body is updated. Each new test was run against the code without its fix and failed.

1. **Conflicts with `main` and the claimed pool (finding 1).** Resolved the three conflicts keeping #1700's notable-results wiring. `claimedLotIds(placed, coverLots)` in `get-home-data.lot-pool.ts` reads every slot off the `allocateHomePageLots` result (`Object.values`), so `notable` is claimed and a future slot is too. Strip-only sales are kept out of `lotsBySale` and `allLots`. Test: `get-home-data.lot-pool.test.ts` "claims the cover's lots and every slot the allocation filled, the notable results too".
2. **Department cap (finding 2).** `buildLotStrip` takes `departmentOf`, wired to `departmentKeyOf(source.categories)` in the Coming up builder. Test: `lot-strip.test.ts` "caps by department, not by a lot's first category" (three paintings whose first category is a style, plus a watch and a car; fails with the old first-category rule).
3. **Wiring untested (finding 3).** Pulled out `planComingUpStripReads(state, alreadyRead)` next to `claimedLotIds`. Tests in `get-home-data.lot-pool.test.ts`: reads only while Coming up shows, at most `comingUp.max`, never a sale already read, a sale once. I did not add a test that drives `getHomeData` itself, which is server-only and calls the API. The two helpers hold the decisions, and `getHomeData` just calls them.
4. **Failed read fell back to the 4-lot preview (finding 4).** `coming-up.ts` now builds a strip only when `lotsBySale` has the sale, and the `row.lots` fallback is gone. Test: `coming-up.test.ts` "shows no strip when the sale's lot read is missing...".
5. **Departments repeat a strip lot (finding 5).** Fixed rather than recorded as an exception. The Departments builder skips lots shown on a strip (`stripLotIds`) when it picks a lot picture. Test: `build-home-sections.test.ts` "does not repeat a strip's lot as a department's picture".

Nits:

- Empty first picture: the candidate filter uses `Boolean(lot.images[0])`. Test: "counts a lot with an empty first picture as having none".
- Frame values: a different fix from the one proposed. `lot-card-media-frame.ts` gains `lotCardMediaGroundClass(style)`. The strip uses it and `lotCardMediaFrame("wall").inset`, not `lotCardMediaClasses`, because that also brings the 4:5 ratio and wall shadow, which the 1:1 thumbs must not have. Test: `lot-preview-strip.test.tsx` swaps the frame table's `wall` entry and checks the strip follows.
- Empty fifth column: `md:grid-cols-5` only with five pictures. Test: "keeps a feature card with four pictures four columns wide...".
- `LOTS_PER_SALE = 100`: added to the PR's residual risks.
- Cars-only sale and duplicate picture: `strip3` is now cars-only, and `MIXED` leads with five different pictures (the cover jpg is the fifth), so the `strip1` feature card has no repeat. This is a fixture change with no unit test; the screenshots show it.
- PR body: H13, H18 and H19 removed; only H6 and H15.

Evidence:

- Screenshots: all 40 retaken from `/dev/coming-up` (dev server, `COVER_FIXTURE_REVIEW=1`) at 1440, 768, 375 and 320px, light and dark, with no horizontal overflow reported. I opened `strip1-768-dark` (five different pictures), `strip3-1440-light` (cars only, +36, +8 and +2), `under4-375-light` (no strip, no gap) and `mixed-320-dark` (a row that fits). The cookie banner overlays part of the 375 and 320px shots, as it did before.
- `tsc --noEmit` clean in `apps/web` (apart from `@auction/exports` and `@auction/api/app`, which this sandbox cannot resolve) and `packages/marketing-ui`.
- `pnpm exec biome check .` clean. `pnpm turbo run lint typecheck` for web and marketing-ui: 37/37 tasks pass.
- Every `ci:verify` lint guard, including `lint:e2e-tags`, passes, one by one.
- `vitest --maxWorkers=2`: web `src/lib/home-sections`, `src/components/sections/home`, `src/app`: 83 files, 494 passed. marketing-ui `lot-media`, `card-link`: 3 files, 20 passed.
- Not run: Playwright e2e, axe, visual regression, Lighthouse CI, and the full test suite and turbo build (the marketing-ui build now passes; a first turbo build failed on a type error in my new test, which I fixed before committing).

## Final recheck (head 003c1f84)

I rechecked from `32c09463`, the head after the fixes. It merges cleanly into `main` (`8b428be1`): `git merge-tree` reports no conflicts. I added one test commit, `003c1f84`, described under "Fixed in this recheck". The product code is unchanged from `32c09463`.

**Each finding, checked by undoing its fix locally.** For each fix I undid it in the working tree, ran the affected suites, confirmed a named test failed, then restored the file. None of these reverts was committed or pushed.

| Finding | Fix undone | Test that fails |
|---|---|---|
| 1 | `claimedLotIds` lists hang, rail and results but not `notable` | `get-home-data.lot-pool.test.ts` "claims the cover's lots and every slot the allocation filled, the notable results too" |
| 2 | `capByDepartment` keys on `categoryIds[0]` | `lot-strip.test.ts` "caps by department, not by a lot's first category" |
| 2 (wiring) | Coming up builder passes a first-category `departmentOf`, or none | **No test failed at `32c09463`.** The new test in `003c1f84` fails under both. |
| 3 | `planComingUpStripReads` drops the section check, the `comingUp.max` slice, the already-read filter, or the dedupe | One `planComingUpStripReads` test fails for each |
| 4 | `?? row.lots` fallback put back | `coming-up.test.ts` "shows no strip when the sale's lot read is missing…" |
| 5 | Departments builder stops filtering out strip lots | `build-home-sections.test.ts` "does not repeat a strip's lot as a department's picture" |
| Nit: empty picture | `lot.images.length > 0` put back | "counts a lot with an empty first picture as having none" |
| Nit: frame | inset hard-coded to `p-[7%]` | `lot-preview-strip.test.tsx` "takes its ground and inset from the lot card frame…" |
| Nit: fifth column | always `md:grid-cols-5` | "keeps a feature card with four pictures four columns wide…" |

**Fixed in this recheck (`003c1f84`, test only).** The finding 2 tests passed a hand-written `departmentOf` straight into `buildLotStrip`. Nothing checked that the Coming up builder actually passes `departmentKeyOf(source.categories)`. Changing that line back to the first-category rule, or deleting it so the `lot.categoryId` default applies, left every test green. That would bring finding 2 back without CI noticing. I added `build-home-sections.test.ts` "caps a strip by the lots' departments, read from the page's categories". It drives `buildHomeSections` with three paintings whose first category is a style, plus lower-ranked lots from three other departments. The sale has a feature card, so it shows five pictures, and the test expects the third painting to be left out. It passes on the PR code and fails under both wiring reverts. The fix was mechanical, so I pushed it to the PR branch without force.

**No regressions.**
- The data wiring in `get-home-data.ts` reads correctly:
  - Strip-only sales join the one `Promise.all` read. They are then filtered out of `loaded`, `allLots`, `lotsBySale` and `planHomeHang`, so the hang, cover, departments and Notable results see the same sales they do on `main`.
  - `claimedLotIds(allocated, cover.lots)` takes the whole allocation result.
- The Departments builder calls the Coming up builder a second time, to get the strip lot ids. That costs a second pure run but makes no extra read.
- The one remaining unguarded part is the glue in `getHomeData` that calls the two helpers. It is server-only and calls the API. The fixer said they left it untested, and I accept that.

**Checks (head `003c1f84`).**
- `pnpm install --frozen-lockfile`, then `pnpm turbo run build --filter=@auction/web^...`: 33/33.
- `tsc --noEmit` in `apps/web` and `packages/marketing-ui`: 0 errors.
- `pnpm exec biome check .`: clean.
- Every `ci:verify` guard before `turbo lint`, run one by one, exits 0. That is 30 steps, from `lint:ui-guardrails` through `ci:identity-exit-criteria`, including `lint:e2e-tags` and `lint:test-mocks`.
- `pnpm turbo run lint typecheck --filter=@auction/web --filter=@auction/marketing-ui`: 37/37.
- `vitest --maxWorkers=2`:
  - web `src/lib/home-sections`, `src/components/sections/home` and `src/app`: 83 files, 495 passed.
  - marketing-ui `src/lot-media` and `src/card-link`: 3 files, 20 passed.
- The pre-commit hook ran on the commit; I did not skip it.

**Screenshots.** No UI changed in this recheck. I opened three of the 40 committed shots:
- `strip1-768-light`: feature card with five different pictures and no "+N" tile.
- `strip3-1440-dark`: row cards with +36 and +8, and a cars-only strip with +2.
- `under4-320-light`: no strip and no gap under four photos, and the next card's row fits at 320px.

All three match H6 and H15.

**Remaining, not blocking.**
- The third sale in `/dev/coming-up` scenario `strip3` is still titled "Prints & Multiples", but its strip is now cars only. This is a dev fixture label and does not affect the product.
- Not run: Playwright e2e, axe, visual regression, Lighthouse CI, the full `run-test-suite` and the full turbo build. This sandbox has no seeded API.

Verdict: SHIP
