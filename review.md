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
