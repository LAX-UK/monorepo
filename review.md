Verdict: SHIP

# Review of #1659: fix(ui): the base toaster's close button is 24px, and Alert takes its role from its variant (CSW-66, CSW-80)

Reviewed at `210c053c` against `main` at `1edf444b` (re-checked: still applies cleanly on `2167ab99`). Independent review. The PR branch was not changed.

## Plan and audit match

- Plan: group 4.5, PR 2, "`@auction/ui`: the base toaster close at `size-6` (CSW-66). `Alert` role by variant (CSW-80)." Wave 4. This is an exact match.
- CSW-66: `closeButton: cn("size-6!", u?.closeButton)` in the base `Toaster`. That's the lax toaster's size, and a caller's classes are kept.
- CSW-80: the kit half. `alertRoleForVariant`: `destructive` gives `alert`, and everything else (default, warning, success, inverse) gives `status`. A caller's own `role` still wins, because `{...props}` comes after it. The other half of the row, "Account and lax.art move to lax `Notice`", is separate adoption work, and the PR doesn't claim it.

## Visual check (done myself)

- I rendered the real `Toaster` and `Alert` from `main` and from this branch, with Bid web's compiled Tailwind CSS (`apps/web/src/app/globals.css`), in light and dark, at 375px and 1280px.
- The toast close button measures 20×20 → 24×24 and stays on the toast's corner. Nothing else on the toast moves.
- Alert roles in the DOM: `alert, alert` → `status, alert` (warning, destructive).
- No look changes. Alert classes are untouched. Fonts, accents and the logo are untouched.

## Accessibility

- Static notices are no longer read out as urgent on page load. Failures still interrupt. This matches lax `Notice`, which is `role="status"`.
- A `status` region that is in the page from the start isn't announced, which is the intent. A notice inserted later is announced politely.
- The 24px close meets WCAG 2.5.8 and the plan's toast spec ("24px close").

## Regressions

- Every existing test that asserted `getByRole("alert")` on a non-destructive `Alert` passes with this change:
  - Bid web full suite: 1,580 files, 10,579 tests;
  - Account, lax.art, Shop and marketing-ui full suites.
- Note: the one failure in my first web run was a scratch harness file of mine in the worktree that tripped `sonner-import.contract.test.ts`. I removed it and re-ran the test, and it passes. It is not from this PR.
- E2E specs that use `getByRole("alert")` (`checkout-pay`, `saleroom-clerk`, `admin-deliveries-*`, Shop `buyer-flow`, lax.art `art-journeys`) target error and failure states. Those are destructive, or they aren't the shared `Alert`. I found no spec that depends on a non-destructive `Alert` being `alert`.

## Clean code and tests

- It's a small, pure, exported mapping with unit tests, an axe run in both roles and a test that a caller's role wins.
- The sonner test checks the class, not the computed size. That's acceptable for a jsdom unit, and the size was measured in Chromium above.

## Tests and gates run

- `packages/ui`: `vitest --maxWorkers=2` passes. `tsc` passes. Build passes (turbo build of `@auction/ui` and the app dependency graph).
- Full `vitest --maxWorkers=2` in `apps/web`, `apps/account`, `apps/art`, `apps/shop` and `packages/marketing-ui` passes.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:test-mocks` and `lint:deps`. All pass.

## Nits (non-blocking)

- The `AlertVariant` type could be exported so callers can type their variant props.

## Conflicts and merge order

There are no textual conflicts with the other six PRs, and it applies cleanly on `main`. It can merge any time. I suggest merging it early, as a kit PR.

## Wave 4/5 set: conflicts and merge order (#1657–#1663)

- **Textual conflicts:** none. Every pair of the seven branches merges cleanly with `git merge-tree`, and each applies cleanly on `main` `1edf444b`.
- **Shared files:** #1657 and #1661 both add `axe-core` and edit `pnpm-lock.yaml`. They merge cleanly today. If the lockfile drifts, regenerate it with `pnpm install` rather than hand-merging.
- **Semantic overlap:**
  - #1658 changes the untyped button in `recommendation-watchlist-button.tsx`, which #1663 renames. Its own classes win, so the two don't interact.
  - #1662 and #1659 both touch `@auction/ui`, but in different components.
- **Suggested order:**
  1. #1659 (SHIP);
  2. #1660 (after its two fixes);
  3. #1658 (after its fixes, as group 7's kit PR);
  4. #1662 (after its fixes);
  5. #1661 (SHIP);
  6. #1657 (after its fix);
  7. #1663 (after its fixes, with the e2e updates in the same PR).

  Kit PRs go first, then adoption. Within the wave, any order is safe.

## Screenshots

In `review-shots/`: before (`main`) and after (this PR), light and dark, 375px and 1280px. Files starting `touch-` were captured with touch emulation.
