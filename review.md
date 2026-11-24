Verdict: FIX FIRST

# Review of PR #1685: formatGbpWhole, formatPriceRange and formatEstimateRange (5.2 PR 6 kit)

Head reviewed: `ee4a5d1cf` (`feat/ui-money-ranges`). It is 4 commits behind `origin/main` and merges into it cleanly.

## Plan and audit match

- Plan: phase 4, group 5.2, PR 6, the kit half ("Money: `formatPriceRange` and `formatEstimateRange` …"). Adoption is split out one app at a time, which the plan allows ("each PR ships on its own").
- CSW-103: `formatPriceRange` gives whole pounds and a spaced en dash, as the row asks. Good.
- CSW-104: the row's fix says "`formatEstimateRange` **drops pence**", and the plan's 5.2 fix says the helpers are "all in whole pounds". This PR deliberately *keeps* pence on any end that isn't whole. See finding 2.

## Findings that block merge

1. **This duplicates an existing money helper, which the owner rules forbid.** `formatGbpWhole` is the same rule as `@auction/shop-portal/vm` `formatGbpPenceForDisplay` (`packages/shop-portal/src/vm/shop-money.presenter.ts:19`). The PR body says so ("This matches Shop's `formatGbpPenceForDisplay` rule"). After this PR, the rule is written twice, and the two copies can drift. `shop-portal` already depends on `@auction/ui` (`packages/shop-portal/package.json`), so the fix is one line in this PR. Make `formatGbpPenceForDisplay` delegate (`return formatGbpWhole(pence)`), or re-export it, and drop its own `GBP_WHOLE` formatter. The shop-portal tests then confirm the two agree. That keeps one implementation and still lets CSW-105 put cards "on `formatGbpPenceForDisplay`" as the plan says.
2. **A range can show its two ends in different forms, and estimates keep pence despite CSW-104.** I checked this against the built package:
   - `formatPriceRange({ minPence: 9_950, maxPence: 15_000 })` and `formatEstimateRange({ lowPence: 9_950, highPence: 15_000 })` both give `"£99.50 – £150"`.
   - The kit's own sibling, `formatStaffMoneyRange` (`packages/staff-ui/src/lib/format.ts:161`), promises that "a range never shows pence differently from the amounts beside it". This PR fixes that contract for every adoption PR in Bid, Shop and lax.art, so settle it now. Either:
     - follow CSW-104 and the plan: whole pounds always for estimates and ranges (as Bid's `formatEstimateRangeWhole` does today), or
     - keep "nothing is rounded away", but format **both** ends to the penny when either end has pence (`"£99.50 – £150.00"`), and record in the JSDoc and the PR body that this departs from the row's wording.
   - Add a test for the mixed case either way.

## Non-blocking notes

- `formatPriceRange` with equal ends gives `"£0 – £0"`, but `formatEstimateRange` collapses equal ends to one figure. Collapsing in both would keep the siblings alike.
- There's no guard on integer input. `formatGbpWhole(1.5)` gives `"£0.02"`, silently rounded. The JSDoc says "integer pence". A `Number.isInteger` assertion (or a test pinning the behaviour) would protect the integer-pence rule.
- Negative amounts print a hyphen-minus (`"-£25.50"`), while staff-ui uses a true minus. That's fine for filters and estimates, which are never negative. A JSDoc line saying "non-negative" would make that clear.
- Naming: `apps/web/src/lib/money/currency.ts:30` already exports a `formatEstimateRange` with a different signature (decimal strings). The Bid adoption PR must delete the local one, so the two never meet in one import list. `lowPence`/`highPence` with `currency: "EUR"` are really minor units, so the name is slightly loose, but it's consistent with the `minor / 100` convention used everywhere else.
- Copy for adoption: lax.art's presets read "Under £1,000" and "Over £25,000", but the kit says "Up to" and "From". The lax.art adoption PR should decide whether "Over £25,000" becomes "From £25,000", which is inclusive. That's a wording and meaning change, so it belongs with the owner's copy rules, not with this kit.

## Owner rules

- Money is in integer pence: yes, as the input contract (see the guard note above).
- No UI, colour, font, logo or copy change in products: correct, since nothing calls these helpers yet. No visible change, so screenshots aren't applicable.
- No duplication with existing helpers: **not met**. See finding 1.

## Code (SOLID / clean)

- The code is small and readable. The `Intl.NumberFormat` instances are cached per currency, and the separator is one exported constant.
- `formatWholeMinor` is a good single place for the rule. Finding 1 asks for shop-portal to use it too.

## Gates I ran on the PR head

- `packages/ui`:
  - `vitest run --maxWorkers=2`: 913/913 pass (100 files).
  - `tsc --noEmit`: pass.
  - `build`: pass.
- `biome check` on the touched paths: clean.
- These lints all pass: `lint:ui-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:deps`, `lint:client-boundary`, `lint:test-mocks`, `lint:datetime`, `lint:web-guardrails`, `lint:layers`, `lint:compositor`, `lint:legal-names`, `lint:bid-public-kit` and `lint:web-barrel-imports`.
- Nothing does `export *` from the `@auction/ui` root, so the new root exports can't collide with app code.

## Conflicts with other open PRs

- No other open PR touches `packages/ui/src/lib/money.ts`, its test, or `packages/ui/src/index.ts`.
- #1686 adds an email-only `formatGbpPence`. It's a separate package with no dependency on `@auction/ui`, so there's no textual conflict. See that review for the overlap in what the two helpers do.

## Fixes after review

Fixed on `feat/ui-money-ranges` at `ec224d45` (after merging `origin/main` in, no rebase).

1. **Duplicates Shop's money helper** (blocking): `formatGbpPenceForDisplay` in `packages/shop-portal/src/vm/shop-money.presenter.ts` now returns `formatGbpWhole(pence)` from `@auction/ui/lib/money`, and its own `GBP_WHOLE` formatter is gone. The rule exists once. A new shop-portal test asserts the two agree across 0, 1, 9950, 34000, 125000 and 99999999 pence. The existing Shop presenter tests still pass, so the output is unchanged.
2. **Range ends in different forms / estimates keep pence** (blocking): took the second option. A private `formatMinorRange` formats **both** ends to the penny when either end has pence (`"£99.50 – £150.00"`), and in whole units otherwise. Both `formatPriceRange` and `formatEstimateRange` use it, so ends always read alike, as `formatStaffMoneyRange` promises. The `formatEstimateRange` JSDoc records the departure from CSW-104's "drops pence": every whole-pound estimate, which is every real one, reads in whole pounds, and only an estimate with pence keeps them on both ends rather than rounding a figure the auction house set. The PR body says the same. Tests were added for the mixed case in both helpers.

Non-blocking notes:

- **Equal ends**: `formatPriceRange` now collapses equal ends to one figure (`"£500"`, `"£0"`), like `formatEstimateRange`. Tested.
- **Integer guard**: no throw, because `formatGbpPenceForDisplay` now delegates and Shop's behaviour must not change. A test pins the behaviour instead (`formatGbpWhole(1.5)` gives `"£0.02"`), and the JSDoc says callers must pass integer pence.
- **Negative amounts**: the JSDoc on all three helpers says "non-negative integer pence".
- **Naming clash with Bid's local `formatEstimateRange`**: no change here. The PR body notes that the Bid adoption PR must delete the local one in `apps/web/src/lib/money/currency.ts`.
- **lax.art "Over £25,000" against "From"**: left for the lax.art adoption PR and the owner's copy rules, as the review says. Noted in the PR body.
- Tidy-up: the two `Intl.NumberFormat` caches are now one, keyed by currency and precision.

Conflicts with other open PRs: still none on `packages/ui/src/lib/money.ts`, its test or `packages/ui/src/index.ts`. The fix touches `packages/shop-portal/src/vm/shop-money.presenter.ts` and its test. #1686's email-only `formatGbpPence` is in a separate package with no `@auction/ui` dependency, so there's still no textual conflict.

Checks after the fixes:

- `vitest run --maxWorkers=2`: `packages/ui` (104 files, 958 tests), `packages/shop-portal` (8 files, 22 tests), and Shop's money-using suites (`src/lib/{presenters,delivery,home,artwork,catalogue}` and `src/components/basket`, 31 files, 266 tests). All pass.
- `tsc --noEmit` passes in `packages/ui`, `packages/shop-portal`, `apps/shop` and `apps/art`. `build` passes in `packages/ui`, `packages/shop-portal`, `apps/shop` and `apps/art`.
- `biome check` and all of these pass: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:test-mocks`, `lint:staff-legacy-shell`.
- No visible change, so no screenshots: Shop's delegated helper gives identical output, and nothing else calls the new helpers yet.

## Final recheck (head ec224d45)

Verdict: SHIP

Rechecked on `feat/ui-money-ranges` at `ec224d45f439cafc50665774aa9a9ee5006eb4e6`. The PR branch was not changed.

Blocking items:

1. **Duplicate of Shop's whole-pounds rule**: fixed. `formatGbpPenceForDisplay` is now `return formatGbpWhole(pence)`, and Shop's own `GBP_WHOLE` formatter is gone. `shop-portal` already declared `@auction/ui` (`workspace:*`), and `@auction/ui/lib/money` is an exported subpath. Output is unchanged, including the edge cases: a fraction of a penny and negative amounts take the same path as before. The new shop-portal test pins the two helpers together, and the built `shop-portal` gives "£340" and "£99.50".
2. **Range ends in different forms**: fixed with the documented second option. Output from the built package:
   - `formatPriceRange`:
     - `{9950, 15000}` gives "£99.50 – £150.00".
     - `{50000, 500000}` gives "£500 – £5,000".
     - Open ends give "From £500" and "Up to £5,000".
     - Equal ends give "£500", and `{0, 0}` gives "£0".
     - Neither end gives `null`.
   - `formatEstimateRange`:
     - `{9950, 15000}` gives "£99.50 – £150.00".
     - `{400000, 600000}` gives "£4,000 – £6,000", and equal ends give "£4,000".
     - With EUR it gives "€4,000 – €6,000".
   - The separator is `" – "`.
   - The JSDoc and the PR body record the departure from CSW-104's "drops pence".
   - The non-blocking notes (equal ends, the integer-pence note, "non-negative", the Bid name clash, lax.art's "Over") are handled or handed to the adoption PRs, as the fixes section says.

Conflicts with other open PRs (resolved, against current `main`):

- #1686 has since **merged** (`e3130660`). Its email-only `formatGbpPence` lives in `packages/email/src/format-money.ts`, a different file in a package with no `@auction/ui` dependency. There's no textual conflict and no duplicate in the kit: the email helper writes to the penny, like `formatGbp`, not the whole-pounds rule.
- The PR merges cleanly into the current `origin/main` (`78286c25`). None of the 15 commits since its base touch `packages/ui/src/lib/money.ts`, its test, `packages/ui/src/index.ts` or `shop-money.presenter.ts`. Only `shop-date.presenter.ts` changed beside them.
- I test-merged it with every open PR: #1669, #1670, #1672, #1677, #1679, #1680, #1687 and #1688. All are clean, and none of them touch those files.

Checks on the head:

- CI: every check run is green, including `browser-gates`, `art-browser-gates`, `account-browser-gates`, `build`, `test`, `static-checks`, `ui-chromium`, web vitest 1–8 and shop-api vitest 1–4. `shop-v1-phase-smoke` was skipped, which is expected.
- `vitest run --maxWorkers=2`:
  - `packages/ui`: 104 files, 958 tests pass.
  - `packages/shop-portal`: 8 files, 22 tests pass.
  - Shop's money-using suites (`src/lib/{presenters,delivery,home,artwork,catalogue}` and `src/components/basket`): 31 files, 266 tests pass.
- `tsc --noEmit` passes in `packages/ui`, `packages/shop-portal`, `apps/shop` and `apps/art`.
- `build` passes in `packages/ui`, `packages/shop-portal`, `apps/shop` (`next build`) and `apps/art` (`next build`).
- `biome check` on the touched paths: clean.
- Lints: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:test-mocks`, `lint:staff-legacy-shell`: all pass.

On `origin/main` (`78286c25`) with #1677, #1679 and #1685 all merged in (a local check only, nothing pushed):

- Tests:
  - `packages/ui` vitest: 107 files, 991 tests pass.
  - `packages/shop-portal` vitest: 8 files, 23 tests pass.
  - `apps/web` `src/lib/pwa`, `src/lib/push` and `src/components/pwa`: 27 tests pass.
- `tsc` passes in `packages/ui`, `packages/shop-portal`, `apps/web` and `apps/shop`.
- `biome check` and all of the lints above pass, including the field text-size guardrail #1667 added.

Screenshots: not applicable. No product renders the new helpers yet, and Shop's delegated helper gives identical output.
