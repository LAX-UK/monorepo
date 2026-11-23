Verdict: FIX FIRST

# Review: #1644, ui: one kit ProgressBar that slides its fill with transform (TCM-22)

Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md` §3.4, PR 3. Audit row: `type-colour-motion.md` TCM-22. Design: `docs/design/motion.md` ("Compositor only").

## Blocking: the PR covers only part of the plan row it claims

Plan PR 3 reads: "`@auction/ui`: `ProgressBar`, **adopted by upload and progress bars. The staff sidebar and mega-menu use opacity and transform** (TCM-22)."

This PR delivers the kit component and the four kit users: wizard progress, and staff `ProgressBar`, `Checklist` and `UploadQueue`. It stops there. On the merged branch these sites from the TCM-22 evidence still animate layout, and `scripts/compositor-allowlist.json` still exempts them:

- `apps/art/src/components/artist-application/application-work-step.client.tsx:283`: upload bar, `transition-[width]`
- `apps/shop-admin/src/components/artworks/artwork-media-field.client.tsx:269`: upload bar, `transition-[width]`
- `apps/web/src/components/private-sales/enquiry-upload-field.tsx:66`: upload bar, `transition-[width]`
- `apps/web/src/components/marketing/marketing-load-more.tsx:88`: load-more bar, `transition-[width]`
- `packages/marketing-ui/src/marketing-horizontal-rail.tsx:63`: rail scrubber, `transition-[width]`
- `packages/staff-ui/src/shell/staff-shell.tsx:142`: sidebar collapse, `transition:width`
- `packages/marketing-ui/src/marketing-header.css:94`: mega-menu, `grid-template-rows`

The title says TCM-22 is closed, but 7 of its 11 evidence sites are untouched. The PR body does say "the kits", but the plan gives no kit-only/apps-later split for PR 3. It gives that split only for PR 2.

To ship, do one of these:
- **(a)** Adopt `ProgressBar` in the five app bars, move the sidebar and mega-menu to opacity and transform, and drop their allowlist entries.
- **(b)** Get the owner to split PR 3 in the plan, retitle this one "TCM-22, part 1: kit", and keep TCM-22 open.

## The code itself is good

- **Compositor only.** The fill is full width and moves with `transform: translateX(percent - 100%)` via `transition-transform`, over `--lax-motion-enter` on `--lax-ease-out`. Measured in Chromium: the transition property is `transform` (plus Tailwind's `translate`, `scale` and `rotate`), never `width`. The plan text says `scaleX`; `translateX` is the better choice, because it keeps the leading end's radius undistorted.
- **Reduced motion.** `motion-reduce:transition-none`, plus #1643's 0ms token. The harness shows no transition under `reduce`.
- **No visible change at rest.** The screenshots at 375px, light and dark, show wizard 37% and 3%, and staff 42%, 2% and 100%. Before and after match in colour, height and fill length, and the wizard keeps its square fill end via `rounded-none`.
- **Timing changes.** Public bars keep 200ms. Staff bars move from a literal 200ms to the staff `--lax-motion-enter` of 150ms. That is the token the motion doc asks for, and only the movement shows it.
- **Accessibility.** The bar is a named `progressbar` with the same `aria-valuenow`, `aria-valuemax` and `aria-valuetext` as before. Unnamed (the wizard) means `aria-hidden`, also as before. `data-tone` on the fill is kept by the follow-up commit, and Bid admin's `data-request-view.test.tsx` passes.
- **Clean.** One component, optional props, callers pass colour only. Three `biome-ignore` comments and three allowlist entries are gone. Staff `motion-staff.test.ts` drops three known literals.
- **Tests.** Seven focused tests in `lax/progress-bar.test.tsx`. ui, staff-ui and the affected web tests pass. tsc, build, `lint:compositor` and `lint:ui-guardrails` pass.

## Notes (none block)

1. **The sliver looks slightly different at very low percentages** (≤3% on a 6px-tall rounded staff bar). The width version is a tiny pill. The translated fill is clipped on its left by the track's radius, so it reads as a narrow lens. It's barely visible; see `staff-*-no-preference.png`, row "2%".
2. **Safari check.** Safari has a history of not clipping a transformed child to an `overflow: hidden` parent's `border-radius` while the transition runs. Check upload bars in Safari on test. If the corners flash square, add `isolation: isolate` to the track.
3. **`index.ts` ordering.** The `ProgressBar` exports sit between `Meter` and `MeterProps`. Cosmetic.
4. **Docs.** `docs/design/motion.md` doesn't mention the kit `ProgressBar` yet. The images and skeleton sections do name their kit classes, so add one line.

## The three together

- All three branch from the same main (`e6d97e6c`) and touch disjoint files. They merge cleanly in any order (tried 1643→1644→1645, 1645→1644→1643 and 1644→1645→1643).
- They don't conflict in meaning either. #1644's `ProgressBar` and #1645's `.lax-live-dot-pulse` / `.lax-skeleton` read `--lax-motion-enter` and `--lax-motion-pulse`. #1643 zeroes `--lax-motion-enter` under reduced motion and leaves the pulse and skeleton timings alone. The bar also has its own `motion-reduce:transition-none`, and the dot and skeleton have their own reduce rules.
- **Merge order: #1643, then #1644, then #1645.** This puts the tokens first (MO1: "tokens first") and follows the plan's PR numbering (3.4 PR 1, 3, 4). #1644 and #1645 don't depend on each other.

## What I ran (on main plus all three merged, and on each branch alone)

| Check | Result |
|---|---|
| `@auction/branding` vitest (`--maxWorkers=2`) | 14 files, 357 tests pass |
| `@auction/ui` vitest | 92 files, 835 tests pass (#1645); 91 files, 837 tests pass (#1644) |
| `@auction/staff-ui` vitest | 97 files, 829 tests pass |
| `@auction/marketing-ui` cover vitest | 69 tests pass |
| Account `src/components` vitest | 38 files, 264 tests pass |
| Bid web: admin, layout, lot-card, lot-timer, marketing, artwork and sales component tests | all pass (28 files, 310 tests; then 120 files, 703 tests, 10 skipped) |
| Bid web `lax-system-tokens.test.ts`, staff-ui `tokens` and `motion-staff` | pass |
| `tsc` (turbo typecheck): ui, staff-ui, marketing-ui, web, account, shop-admin | pass |
| `turbo build`: web, account, shop, art, shop-admin and all 37 dependencies, all three merged | 42 of 42 tasks succeed |
| `biome check` on changed files; `lint:compositor`, `lint:ui-guardrails`, `lint:deps`, `lint:web-guardrails`, `lint:bid-public-kit`, `ci:shop-architecture` | all pass |

Screenshots (`review-shots/`): a harness renders the old and new markup of each changed loader, live dot and bar with each app's real compiled CSS (Bid, Account, Shop, lax.art, and shop-admin for the staff kit). It runs at 375px and DPR 2, in light and dark, with reduced motion off and on. It also samples the computed animation and transition of every element about 900ms in.

Two limits on that evidence. These are harness renders, not live routes: the apps need back ends that aren't available here. And `animate-ping` is no longer in the merged CSS, so the "before" mega-nav dot draws without its ring.
