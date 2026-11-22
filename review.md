Verdict: SHIP

# Review: #1604, sales calendar price slider reads "£500 – £5,000"

Plan: 5.2 PR 1 (CSW-102). This PR closes CSW-102.

## What it does

- `apps/web/src/lib/marketing/sales-calendar-params.ts:280-282`: `calendarPriceSliderLabel` formats both ends with `formatWholeMoney(…, "GBP")` (symbol first, no pennies) and joins them with a spaced en dash.
- The slider values are whole pounds from the URL, not pence, so whole-unit formatting is right here. No pence arithmetic is involved.
- `sales-price-slider.tsx:46-48` renders one `<p>` with `tabular-nums`, so the label no longer jumps while dragging.
- The browser check shows "£500 – £5,000" in light and dark, at 1280px and 375px.

## Findings

No blocking findings.

- Note: the slider's chip (`calendarPriceRangeLabel`, line 265) still reads "£500.00–£5,000.00", unspaced with pennies. That belongs to 5.2 PR 6 (CSW-103), not this row.

## Tests

There is a unit test for the formatter and a render test for both states.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
