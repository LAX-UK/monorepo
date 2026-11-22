Verdict: SHIP

# Review: #1598, lift workspace toasts above the phone tab bar

Plan: 4.5 PR 1 (the CSW-65 workspace part). The public top-centre part of CSW-65 stays with 4.5 PR 3, as planned.

## What it does

- `apps/web/src/lib/layout/bottom-chrome.ts:63-66`: the new `workspaceToastMobileOffset` returns `calc(var(--bottom-nav-height, 4rem) + env(safe-area-inset-bottom) + 1rem)`. On routes that hide the tab bar it returns `undefined`. It reuses `BOTTOM_CHROME.tab` and `isHideDashboardTabBarRoute`, so there is no second copy of the bar height.
- `apps/web/src/components/ui/toaster-host.tsx:46`: passes the offset to the lax `Toaster`, which forwards it to sonner (`packages/ui/src/lax/toaster.tsx:35`). sonner applies `mobileOffset` only below its phone breakpoint, so desktop keeps bottom-right.

## Findings

No blocking findings.

- Nit: `CLIENT_KIT_REVIEW_PATH` also gets the offset, though that page has no tab bar. It is a review-only page, so this is harmless.
- CSW-65 is a † row. The iPhone check on test stays on the verify list.

## Tests

There are unit tests for the helper (offset present, and absent where the bar is hidden) and a host test that the workspace toaster receives it. Both are at the right layer.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
