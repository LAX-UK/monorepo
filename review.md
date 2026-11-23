Verdict: FIX FIRST

# Review: PR #1652 — Bid's crash page is the shared GlobalErrorPage (IDS-32, CSW-40)

Reviewed head `70c91d42` against `origin/main` `1edf444b`. It merges cleanly. This review did not change the PR branch.
Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 4.1, PR 3 (the Bid part).

## Summary

The change is right in shape and small. Bid's `app/global-error.tsx` drops its Tailwind-only `GlobalErrorShell`, which
rendered unstyled because the root CSS never reaches a global error. It now renders the shared, inline-styled
`GlobalErrorPage` with `product="bid"`, and it imports `./fonts` itself, so Montserrat and Outfit load. The landmark,
live region, `lang="en-GB"`, wording and actions now follow the plan. "Back to gallery" is gone.

One blocker: **CI's route JS budget fails**. Bid's public routes grow by 3–7.5 KB gzip, because the crash page brings in
every LAX lockup's SVG paths. Fix that before merging.

## Findings

1. **Blocking: the route JS ratchet fails on five tracked Bid routes** (CI job `build`, `check:route-js-budget`):
   - Home +7.5 KB (414.8 against a ratchet of 407.3);
   - Sales list +7.0 KB;
   - About +7.3 KB;
   - Terms +7.4 KB;
   - Lot page +3.0 KB.

   The cause: `/global-error` is part of every page's start-up frame (`scripts/route-js-startup-set.mjs`,
   `ROOT_FALLBACK_ENTRIES`). `GlobalErrorPage` calls `laxLockup("mark")` from `@auction/branding`, and that pulls in the
   whole lockup table. In the local build, chunk `53091` (16 KB gzip) holds the wordmark paths of every lockup, with
   strings such as "LAX London Art Exchange" and "Bid descriptor is missing its dot". It sits in `/global-error`'s
   manifest entry. The page needs only the mark.

   Fix: give `@auction/branding` a side-effect-free export of the mark's paths alone (for example `LAX_MARK_PATHS` in
   its own module), and have `GlobalErrorPage` import only that, then re-measure. Do not record a new baseline: every
   other product that adopts the page (Shop and lax.art in the same plan PR) would pay the same cost.
2. **Note: deleting `global-error-shell.test.tsx` is fine.** The check it made, that the actions sit outside the live
   region, is now in the kit's own `packages/ui/src/lax/global-error-page.test.tsx` (`within(alert).queryByRole("button")`
   is null).
3. **Nit: `axe-core` is added to `apps/web` devDependencies only for this test.** That is fine, since `packages/ui`,
   `staff-ui` and `marketing-ui` pin the same `4.11.4`. It is the only lockfile change.
4. **Note: the plan's PR 3 names Bid, Shop and lax.art.** This PR covers Bid only (IDS-32 and CSW-40 Bid). Shop
   (CSW-40 Shop) and lax.art (CSW-41) still render their own pages, so the PR should not be recorded as closing CSW-40
   in full.

## Owner rules

| Rule | Result |
| --- | --- |
| One LAX identity | OK. Plain LAX mark, "LAX Bid" in the title, sentence and link |
| Navy is Bid-only | OK. The shared page uses ink and neutrals, with no new accent anywhere |
| Montserrat and Outfit only; global-error loads the fonts itself | OK. `global-error.tsx` imports `./fonts`. The built `next-font-manifest.json` lists both woff2 files for `src/app/global-error`. Without the classes, the page falls back to the brand stacks |
| lax.art logo unchanged | OK. Not touched |
| Established design, no unintended visible change | The intended change only: the Bid crash page goes from unstyled (Times, unstyled buttons) to the shared page |
| Copy consistent | OK. "Something went wrong", "We couldn’t load LAX Bid. Try again in a moment.", "Try again", "Go to the LAX Bid home page", all from `error-copy.ts` |

## Accessibility

- A plain `<main id="main-content">` with an inner `role="alert"`, one `h1`, and `lang="en-GB"`. Both actions are
  44px high and have a visible focus ring.
- axe-core, in Chromium on the rendered page, light and dark (WCAG 2.0/2.1/2.2 A and AA tags, contrast included): no
  violations. The PR's jsdom axe test passes.
- 375px: no horizontal scroll (scroll width 375), and the actions wrap.

## Screenshots

I rendered the built `GlobalErrorPage` exactly as `global-error.tsx` calls it, with the app's font variables, in
Chromium. The captures are light and dark, at 1280px and 375px.
- Light: ink "Try again", an outlined "Go to the LAX Bid home page", and the mark in ink and mist.
- Dark: the device setting is followed, with light-on-dark actions.
- Before: the old shell had no CSS, so it showed Times New Roman and unstyled controls (IDS-32 confirmed).

The captures were taken in the review sandbox and are not committed.

## Commands run (at `70c91d42`)

- `pnpm install --frozen-lockfile`: OK. `pnpm turbo run build --filter=@auction/web`: 35 of 35 tasks pass.
- `tsc --noEmit -p apps/web`: clean.
- `vitest run --maxWorkers=2 src/app/global-error.test.tsx`: 5 of 5 pass.
- `biome check` on the changed files: clean.
- `lint:ui-guardrails`, `lint:web-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:test-mocks`,
  `lint:bid-public-kit`, `lint:deps`, `lint:client-boundary`, `lint:web-barrel-imports`: all pass.
- CI on `70c91d42`: 34 pass and 2 skipped. **`build` fails** (finding 1), and so does `ci-result` with it.

## What to do

Fix 1, so that the crash page carries the mark's paths only, and get CI green. Then this can ship.

## Fixes after review

On `fix/web-global-error`, now at `07df6e40`.

1. **Blocking, the route JS ratchet:** fixed by reducing the JS. No baseline or budget changed.
   - `@auction/branding` has a new `lockup/lax-mark.ts` with `LAX_MARK`, `LAX_MARK_INK` and `LAX_MARK_MIST`. It
     imports only `lax-mark-paths.ts`.
   - `laxLockup` and `laxLockupColors` read the same colours, and `tests/lax-mark.test.ts` keeps the frame, paths and
     colours equal to `laxLockup("mark")`.
   - `GlobalErrorPage` now uses these values, not `laxLockup` or `laxLockupColors`.
   - In a build with CI's size settings (`ROUTE_JS_SIZE_BUILD=1`, the placeholder Sentry DSN and the actions key),
     the lockup outlines are only in an async chunk. They are no longer in `/global-error`'s manifest entry.
   - `check-route-js-budget --app apps/web` passes in every group:

     | Route | gzip | Ratchet | CI before |
     | --- | --- | --- | --- |
     | Home | 399.6 KB | 407.3 KB | 414.8 KB |
     | Sales list | 446.8 KB | 455.0 KB | |
     | Lot page | 474.5 KB | 486.8 KB | |
     | About | 348.7 KB | 356.6 KB | |
     | Terms | 345.6 KB | 353.5 KB | |
     | Sale page | 485.3 KB | 507.5 KB | |

     These are local numbers. CI's own measurement on the new head is the one that counts.
2. Deleting `global-error-shell.test.tsx`: no change needed.
3. **Nit, `axe-core`:** dropped. The kit's `global-error-page.test.tsx` already runs axe on the whole rendered page,
   so Bid's duplicate axe case is removed with it. `apps/web/package.json` and `pnpm-lock.yaml` now match main.
4. **CSW-40 scope:** the PR body now says it covers Bid only and does not close CSW-40 in full.

Checks run:
- Builds and types:
  - `pnpm turbo run build --filter=@auction/web...`: 35 of 35 tasks pass.
  - `tsc --noEmit` is clean in `apps/web`, `packages/ui` and `packages/branding`.
  - `pnpm install --frozen-lockfile` passes.
- Tests, vitest `--maxWorkers=2`:
  - `apps/web` `src/app` and `src/components/app`: 53 files, 313 tests.
  - `packages/ui`: 95 files, 859 tests.
  - `packages/branding`: 18 files, 396 tests.
- Lint: `biome check` and every root `lint:*` script pass, `lint:route-js-budget` included.
- Screenshots in Chromium at 1280px and 375px, light and dark:
  - The mark uses the same four paths and the same `viewBox` (`0 6.9 586.3 280.9`).
  - Its ink is `#010101` in light and `#ffffff` in dark.
  - There is no horizontal scroll at 375px.
  - No visible change from the reviewed head. The captures are not committed.

## Final recheck

Verdict: SHIP

Rechecked head `07df6e40` on `fix/web-global-error`. It still merges cleanly onto current `origin/main` (`cb97882d`). This recheck did not change the PR branch.

| Item | Evidence | Result |
| --- | --- | --- |
| 1. Blocking: route JS ratchet | `git diff origin/main...07df6e40 --stat` touches no budget, ratchet, baseline or `scripts/` file. Local build with CI's size settings (`ROUTE_JS_SIZE_BUILD=1`, placeholder `NEXT_PUBLIC_SENTRY_DSN_WEB`, all-zero actions key, 6 GB heap, `--concurrency=2`): 35 of 35 tasks. `node scripts/check-route-js-budget.mjs --app apps/web`: every group `ok`. Tracked routes: Home 399.6 / 407.3, Sales list 446.7 / 455.0, Sale page 485.3 / 507.5, Lot page 474.6 / 486.8, About 348.7 / 356.6, Terms 345.6 / 353.5 KB gzip. All are under the ratchet and match the fixer's numbers to within 0.1 KB. CI's `build` job, which runs `check:route-js-budget`, passed on this head. | Fixed, with no budget raised |
| 1b. The lockup table is out of `/global-error` | In `.next/app-build-manifest.json`, none of `/global-error`'s 8 chunks contains "descriptor is missing". One chunk (`17850`, 3 KB gzip) has "London Art Exchange", but it is the legal-entity table (`registeredIn`, `tradingName`), shared by 14 entries, and not the lockup outlines. | Fixed |
| 2. Deleting `global-error-shell.test.tsx` | The kit test still asserts the actions sit outside the live region. `packages/ui` `global-error-page.test.tsx`: 14 tests pass. | OK |
| 3. Nit: `axe-core` devDependency | `apps/web/package.json` and `pnpm-lock.yaml` are not in the diff. Axe still runs in the kit test. | Fixed |
| 4. CSW-40 scope | The PR body says "Bid part only" and names lax.art #1649 and Shop #1650. | Fixed |

Gates run on `07df6e40`:
- `pnpm install --frozen-lockfile`: OK.
- vitest `--maxWorkers=2`:
  - `apps/web` `src/app/global-error.test.tsx` and `src/components/app`: 8 tests pass.
  - `packages/branding`: 396 tests pass, including `lax-mark.test.ts`.
  - `packages/ui` `global-error-page.test.tsx`: 14 tests pass.
- `tsc --noEmit` is clean in `apps/web`, `packages/ui` and `packages/branding`.
- `pnpm lint:route-js-budget` passes. `biome check` on the 7 changed source files is clean.
- **GitHub CI on `07df6e40` is all green.** `ci-result`, `build`, `test`, `static-checks`, web vitest 1 to 8, `browser-gates`, `art-browser-gates`, `account-browser-gates`, `ui-chromium` and the role-contract jobs all succeeded. `shop-v1-phase-smoke` was skipped because of its path filter.

Screenshots are in `review-shots/final-recheck/bid-crash-{light,dark}-{375,desktop}.png`. They show the real `global-error.tsx` output, rendered with `react-dom/server` in production mode, with the self-hosted Montserrat and Outfit, in Chromium at deviceScaleFactor 2.
- The LAX mark is drawn in ink and mist, in light and dark.
- The h1 computes to Montserrat.
- The two actions are "Try again" and "Go to the LAX Bid home page" (`/`), and each is 44px high.
- At 375px the scroll width is 375, so there is no horizontal scroll, and the actions stack.
- There is no navy anywhere on the page.

Not verified: a real root-layout crash in a running Bid app. It can't be triggered without injecting a fault, which is the same limit the review and the fixer noted.
