Verdict: FIX FIRST

# Review: #1591, warnings and status chips on shared tones that pass AA

Plan: 3.1 PR 1 (TCM-2, TCM-3). It should close both broken rows.

## What it does

- Lot ribbon (`lot-onsite-marketing-layout.tsx:98`): moves to `bg-lax-warning-bg text-lax-warning-fg`, 6.7:1 in light. Good.
- Compliance strip warning pill (`compliance-status-strip.tsx:42`): also moves to the shared warning tone.
- Sale-format chip (`sale-format-icon.tsx`): now neutral (`bg-surface-container text-on-surface-variant`). That drops amber and the undefined `brand-600`, so Bid keeps one accent.
- `CompareDelta` positive (`packages/ui/src/components/ui/compare-delta.tsx:9`): uses `--lax-success-fg` in both themes. No app imports `CompareDelta` today, so the shared-component change reaches no product page.

## Findings

1. **Blocking: TCM-2 is not closed for the compliance strip pill label in light theme.**
   - Where: `apps/web/src/components/dashboard/overview/compliance-status-strip.tsx:214`. The pill's label is `font-label text-xs font-medium opacity-80` (the icon at `:213` is `opacity-80` too).
   - What renders: in the browser, the pill computes `color: rgb(125,74,0)` on `rgb(253,243,220)`, and the label has `opacity: 0.8`. The 12px label therefore draws at **4.25:1**, below the 4.5:1 that AA needs and that the PR and its test claim.
   - Dark theme is fine: 6.0:1 over `#121414`.
   - Why the test misses it: the new test (`compliance-status-strip.test.tsx`, "draws a warning pill … at 4.5:1 or more") measures `--lax-warning-fg` on `--lax-warning-bg` without the opacity.
   - Fix: drop `opacity-80` from the label (at least for the `warn` tone), and assert the label has no reduced opacity.

2. Nit: `lot-onsite-marketing-layout.tsx:183` still has `border-brand-400`. It is outside TCM-2 and TCM-3 and resolves today, so it does not block. It belongs with TCM-1 (3.1 PR 3).

3. Note: `apps/web/scripts/check-colour-utilities.mjs` in #1599 lists `src/lib/sale-format-icon.tsx: text-brand-600` in `PENDING_FIXES`. Once both PRs are on main, that entry is stale and should be deleted. The two PRs share no file and no line.

## Tests

The contrast tests read the real stylesheets (`@/test/css-token-contrast`), which is the right layer, but they need the opacity case above.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.

## Fixes after review

Branch first merged with `origin/main` (merge `88e9f29c`, no conflicts).

- Finding 1 (blocking, pill label at 4.25:1 in light) -> `compliance-status-strip.tsx`: the label drops `opacity-80` and draws at the full warning colour. Measured in the browser: 6.67:1 in light (`rgb(125,74,0)` on `rgb(253,243,220)`, opacity 1). The test now also asserts the "Address" label carries no `opacity-*` class. The icon keeps `opacity-80` (non-text, above 3:1). Commit `17eb5c23`.
- Finding 2 (nit, `border-brand-400`) -> not changed; it belongs to TCM-1 (3.1 PR 3).
- Note 3 (`PENDING_FIXES` entry in #1599) -> not changed here: `check-colour-utilities.mjs` is not on `main` yet, so there is nothing to delete on this branch.

Checks after the fix (branch merged with main): `apps/web` `tsc --noEmit` passes, `pnpm lint` passes, `vitest run --maxWorkers=2` 1564 files, 10,483 passed (10 skipped), `next build` passes. `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:datetime`, `lint:test-mocks`, `lint:deps` pass; `biome check .` has no errors (3 warnings that are already on main, in `packages/staff-ui`). Playwright (throwaway route, not committed): ribbon, warning pill and sale-format chips at 1280px and 375px in light and dark, no horizontal scroll.

## Final recheck

Verdict: SHIP

Rechecked head `17eb5c23` (fix commit `17eb5c23` on merge `88e9f29c`). The branch still merges cleanly with current
`origin/main` (`3aa764b6`). The PR branch was not changed.

- **Finding 1 (blocking): fixed.** `apps/web/src/components/dashboard/overview/compliance-status-strip.tsx:214` — the
  pill label is now `font-label text-xs font-medium`, with no `opacity-80`, so the 12px text draws at the full
  `--lax-warning-fg` on `--lax-warning-bg`: 6.67:1 in light and 7.75:1 in dark (the PR's measurements, from the same
  token pair the test reads). That passes WCAG AA 1.4.3 (4.5:1). The icon at `:213` keeps `opacity-80`. That is fine
  because it is non-text and above 3:1 (1.4.11). The test (`compliance-status-strip.test.tsx`) now asserts the pill's
  warning classes, no `opacity-*` on the "Address" label, and at least 4.5:1 for the token pair in both themes. That
  covers the gap the first review found.
- **Ribbon** (`lot-onsite-marketing-layout.tsx:98`): `bg-lax-warning-bg text-lax-warning-fg` at full opacity, 14px.
  Passes AA in both themes.
- **Sale-format chip / CompareDelta:** unchanged since the first review. Neutral `on-surface-variant` on
  `surface-container` is 6.73 / 7.18. `--lax-success-fg` is 6.58 / 9.78.
- **Plan rules (3.1 PR 1, TCM-2/TCM-3):** only colour classes change. The PR uses the shared lax warning/success roles,
  adds no new accent (Bid stays navy), and uses no other face.
- Finding 2 (nit, `border-brand-400`) and note 3 (stale `PENDING_FIXES` entry in #1599) are still open, as recorded.
  Neither blocks; delete that entry when #1599 lands after this PR.

Checks run on the PR head (`apps/web`): `tsc --noEmit` pass; `pnpm lint` pass; `vitest run --maxWorkers=3`: 1564 files,
10,483 passed, 10 skipped, 0 failed; `next build` pass.
