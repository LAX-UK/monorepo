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
