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

## Fixes after review

Head after fixes: `20b1b7ee` on `feat/ui-progress-bar` (one normal commit on top of `95e61886`, no force push). Notes 1–4 are fixed. The blocking scope question (adopt in the five app bars, sidebar and mega-menu, or split the plan row) is not addressed here; it still needs (a) or (b).

1. **Note 1, the low-percentage sliver.** Under the track's height, the translated fill was clipped on both sides into a lens, where `width` drew a small pill. Now a bar that has started shows at least as much fill as the track is tall. The fill's transform is `translateX(calc(max(p%, var(--lax-progress-min, 0px)) - 100%))`. The track is a size container (`[container-type:size]`), and the fill sets `--lax-progress-min: 100cqh` only under `@supports (width: 1cqh)`. Browsers without container units keep the plain translate. At 0% the fill is `translateX(-100%)`, so an empty bar stays empty. At or above the track's height, nothing changes.
   - Measured in Chromium with shop-admin's compiled CSS. These are visible fill widths on a 104px, 6px-tall staff track:

     | Percent | 0 | 1 | 2 | 3 | 6 | 12 | 37 | 100 |
     |---|---|---|---|---|---|---|---|---|
     | Visible fill (px) | 0 | 6 | 6 | 6 | 6.24 | 12.48 | 38.48 | 104 |

     From 1% to 3%, the after column draws a round 6px dot. The before column draws a 1–3px sliver, thinner than the bar is tall.
2. **Note 2, Safari clipping.** The track now sets `isolation: isolate` (Tailwind's `isolate`). Computed `isolation: isolate` is confirmed in Chromium. I couldn't test Safari here, so check the upload bars in Safari on test.
3. **Note 3, `index.ts` order.** The order is now `Meter`, `MeterProps`, `ProgressBar`, `ProgressBarProps`.
4. **Note 4, docs.** `docs/design/motion.md` has a new "Progress bars (TCM-22)" line in "What moves". It names the kit `ProgressBar`, its users, the transform, the tokens, the minimum fill and reduced motion.
- **Reduced motion is still honoured.** Under `reduce`, `transition-property` is `none`. Under `no-preference` it's `transform, translate, scale, rotate` over 0.15s, the staff enter token. `width` is never transitioned.
- **No new visual design.** Colours, height and radius are unchanged, and so is every bar at or above its own height. At 375px there's no horizontal overflow.
- **Tests.**
  - `progress-bar.test.tsx` has a new test: a started bar uses the minimum, an empty one doesn't, and the track is an isolated size container. The transform assertions now expect the `max()` form.
  - The staff `progress-bar.test.tsx` was updated the same way.
- **Screenshots** (`review-shots/`): `fix-progress-light-375.png` and `fix-progress-dark-375.png`. Both are 375px at DPR 2, and show the staff `ProgressBar` before (width) and after at 0–100%, plus the full-width kit bar.

### Gates after the fixes

| Check | Result |
|---|---|
| `@auction/ui` vitest (`--maxWorkers=2`) | 91 files, 838 tests pass |
| `@auction/staff-ui` vitest | 97 files, 829 tests pass |
| Bid web `data-request-view.test.tsx` (reads `data-tone`) | 31 tests pass |
| `tsc --noEmit`: ui, staff-ui, shop-admin | pass |
| `turbo build`: ui, staff-ui, and every dependency of shop-admin and web | pass |
| `biome check` on ui `src/lax` and staff-ui `src` | no errors (3 warnings, already present) |
| `lint:compositor`, `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:bid-public-kit`, `lint:web-guardrails`, `lint:staff-legacy-shell` | pass |

## Final recheck

Verdict: FIX FIRST

Head rechecked: `20b1b7ee` on `feat/ui-progress-bar`, unchanged since "Fixes after review". I didn't change the branch. I rechecked it in a detached scratch worktree.

**Why FIX FIRST:** all four notes are fixed, and CI is green. The one blocking finding from the review is still open: the PR covers only part of plan §3.4 PR 3.
- On this head, the five app bars still animate `width`, and so do the staff sidebar collapse and the mega-menu (`grid-template-rows`). `scripts/compositor-allowlist.json` still exempts them.
- On `main`, `phase-4-fix-plan.md` line 585 still reads "`ProgressBar`, adopted by upload and progress bars. The staff sidebar and mega-menu use opacity and transform (TCM-22)", with no kit/apps split.
- The PR title still claims TCM-22.

It ships once either:
- **(a)** this PR, or stacked PRs merged with it, adopts the bar in the app sites and moves the sidebar and mega-menu; or
- **(b)** the owner splits PR 3 in the plan, and this PR is retitled "TCM-22, part 1: kit", with TCM-22 kept open.

The code itself is ready.

### The four notes, verified

1. **Low-percentage sliver: fixed.** I rendered the real staff `ProgressBar`, built from this head with `renderToStaticMarkup`, with shop-admin's real compiled CSS: Tailwind 4 `globals.css` from this head, plus `@source` for the markup. I measured it in Chromium at 375px and DPR 2, in light and dark. These are the visible fill widths on a 104 × 6px track:

   | Percent | 0 | 1 | 2 | 3 | 6 | 12 | 37 | 100 |
   |---|---|---|---|---|---|---|---|---|
   | Visible fill (px) | 0 | 6 | 6 | 6 | 6.24 | 12.48 | 38.48 | 104 |

   - This matches the table in "Fixes after review" exactly. From 1% to 3% the bar draws a round 6px dot. An empty bar is empty, and at or above the track's height nothing changes.
   - The compiled CSS has `.[container-type:size] { container-type: size }` and `--lax-progress-min: 100cqh` inside `@supports (width:1cqh)`.
   - The `UploadQueue` shape (`h-1 w-auto flex-1` inside a flex row) still gets its full width under size containment: 264 × 4px, with 5.28px visible at 2%.
   - Screenshots: `review-shots/recheck-1644-light-375.png` and `recheck-1644-dark-375.png`.
2. **Safari isolation: fixed in code.** The track has `isolate`, and the computed `isolation` is `isolate` on every bar. I still couldn't test Safari here, so check the upload bars on test in Safari.
3. **Export order: fixed.** `packages/ui/src/lax/index.ts` lines 65–68 read `Meter`, `MeterProps`, `ProgressBar`, `ProgressBarProps`.
4. **Docs line: fixed.** `docs/design/motion.md` line 52 is "Progress bars (TCM-22)". It names the kit `ProgressBar`, its four users, `translateX` over `--lax-motion-enter` on `--lax-ease-out`, never `width`, the minimum fill and reduced motion.

- **Motion:** `transition-property` is `transform, translate, scale, rotate` at 0.15s, the staff enter token. `width` is never transitioned. `motion-reduce:transition-none` is still on the fill.

### CI and gates

| Check | Result |
|---|---|
| GitHub checks on `20b1b7ee` | 38 runs, all successful (`ci-result`, `build`, `test`, all `web vitest` shards, `browser-gates`, `art-browser-gates` and `account-browser-gates` included), except one matrix job that was skipped (`shop-v1-phase-smoke`) |
| `packages/ui` `progress-bar.test.tsx` (local) | 8 pass |
| `packages/staff-ui` `src/display`, `upload-queue` (local) | 28 files, 195 tests pass |
| `turbo build --filter=@auction/staff-ui...` (local) | 4 of 4 pass |
| `git merge-tree` with `origin/main` | clean |

### Interaction with #1641

#1641's motion-literal scan used to flag this PR's doc comment ("…the LAX ease-out…"). That's fixed on #1641's side (`3e72a901`, which ignores comments). With it merged with this head, the scan passes 4 of 4. Merge order no longer matters for that test.
