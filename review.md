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

## Fixes after final recheck

Head after fixes: `97a37652` on `feat/ui-progress-bar`. Four normal commits on top of `20b1b7ee`, with no force push. This takes option **(a)**: the PR now covers all of plan §3.4 PR 3, "`ProgressBar`, adopted by upload and progress bars. The staff sidebar and mega-menu use opacity and transform (TCM-22)". All 11 TCM-22 evidence sites are now off layout animation.

### Commits

1. **`06a3c711` feat: the kit ProgressBar draws the app upload, load-more and rail bars (TCM-22).** It covers five bars:
   - lax.art application uploads (`application-work-step.client.tsx`)
   - LAX Admin artwork media uploads (`artwork-media-field.client.tsx`)
   - Bid enquiry uploads (`enquiry-upload-field.tsx`)
   - Bid load-more (`marketing-load-more.tsx`)
   - the marketing rail scroll bar (`marketing-horizontal-rail.tsx`)

   Each bar passes its old track and fill classes (height, colour, square or round corners, width), so it looks the same at rest. It keeps its own minimum: the enquiry bar starts at 6%, the rail at 8%. All five only repeat a value already in words, so they stay unnamed and `aria-hidden`, as before.
   - LAX Admin may not import `@auction/ui` (`lint:staff-legacy-shell`). So the staff `ProgressBar`'s `label` is now optional, and without it the bar is hidden from assistive tech.
   - Five allowlist entries are removed. `apps/shop-admin/src/motion-staff.test.ts` `KNOWN_LITERALS` is now empty: the media field's `duration-150` was the last one.
   - The enquiry chip's two wrapper `<span>`s become `<div>`s, so the kit's `<div>` bar is valid HTML there. They were already `block`, so the layout doesn't change.
2. **`0a813306` fix(staff-ui): the sidebar collapses without animating its width (TCM-22).**
   - `transition-[width] duration-200` is gone, so the column's `w-60` / `w-14` switches at once.
   - After the first toggle, the shell marks the column `data-staff-nav-motion`. Then the names that mount when the nav expands fade in, opacity only, over `--lax-motion-enter` (staff 150ms). This is `[data-staff-nav-motion] [data-staff-nav-reveal] { animation: lax-fade-in … }` in `packages/staff-ui/src/theme.css`, using the kit's own keyframe. The names are group titles, page names, count pills, the tool's name and its chevron.
   - Nothing fades on first paint, and nothing fades in the phone drawer. Under reduced motion it's `animation: none`.
   - The toggle keeps its name, `aria-expanded`, focus and cookie.
   - The allowlist entry is removed, and `shell/staff-shell.tsx` leaves the staff `KNOWN_LITERALS`.
   - There's no transform on the sidebar. Staff motion is fade only (motion.md: "Staff: … no slide"), and a transform can't reproduce a width change without moving the page.
3. **`901538df` fix(marketing-ui): the mega-menu opens with opacity and transform only (TCM-22).**
   - `.header-megamenu` no longer has `display: grid` / `grid-template-rows: 0fr → 1fr` (320ms). It also loses the `> div { min-height: 0 }` helper.
   - The shelf has its content's height from the first frame. It opens and closes with its existing opacity fade and 4px `translateY`. When closed it is absolute, inert, `aria-hidden` and `pointer-events: none`, so its height moves nothing.
   - Reduced motion is unchanged.
   - The compositor check didn't know grid track sizes, which is why the shelf was never on the allowlist. `grid-template-rows` / `grid-template-columns` are now in `BANNED_PROPERTIES`, with a rule test. Nothing else in the repo uses them, so this tightens the check and widens nothing.
4. **`97a37652` docs(design): motion doc and screenshots for the rest of TCM-22.**
   - `docs/design/motion.md`:
     - "Compositor only" now lists grid tracks.
     - The progress-bar line now names all eleven bars.
     - There are new lines for the staff sidebar and the mega-menu.
   - Screenshots are in `docs/design/ux-audit-2026-11-18/screenshots/pr1644/`, with a README.

`scripts/compositor-allowlist.json` goes from 22 to 16 entries. The 6 TCM-22 entries are gone and nothing was added. Every `transition:width` entry is gone; the 16 left are `box-shadow`, `max-width` and `keyframes:box-shadow` from other audit rows.

### Tests added or updated

- `packages/staff-ui`:
  - `progress-bar.test.tsx` has a new test: an unlabelled bar is hidden, has no value, transforms and doesn't use width.
  - `staff-shell.test.tsx` has a new test:
    - It collapses with Enter and expands with Space, and focus stays on the toggle.
    - `aria-expanded` and the cookie are correct.
    - The class switches between `w-60` and `w-14` with no transition class.
    - There's no motion marker before a toggle, and the right names are marked after it.
  - `motion-staff.test.ts`: a new test reads `theme.css` for the fade rule and its reduced-motion `none`, and checks that `staff-shell.tsx` has no width transition.
- `packages/marketing-ui`:
  - `marketing-header-mega-nav.test.tsx` has a new test:
    - It opens and closes from the keyboard, checking `data-open`, `aria-hidden` and `inert`.
    - In the stylesheet, `.header-megamenu` transitions only `transform` and `opacity`, there's no `grid-template-rows` anywhere, and the reduced-motion rule is `transition: none; transform: none`.
  - `marketing-horizontal-rail.test.tsx`: a new test checks the kit bar, hidden, the transform at 8% and no width.
- New tests for the app bars, each checking the same classes as before, the transform not the width, `motion-reduce:transition-none`, and that the bar is hidden while the value is in words:
  - `apps/web` `marketing-load-more.test.tsx`: 4 tests
  - `apps/web` `enquiry-upload-field.test.tsx`: 4 tests, including that the 6% start is kept
  - `apps/shop-admin` `artwork-media-field.client.test.tsx`: 2 tests, driving a real file pick with the upload stubbed at 42%
  - `apps/art` `application-work-step.client.test.tsx`: 4 tests
- `scripts/compositor-rule.test.mjs` has a new test that grid track transitions are flagged. Against the old `marketing-header.css`, the rule reports `transition:grid-template-rows` at line 95.

### Gates (on `97a37652`)

| Check | Result |
|---|---|
| `@auction/ui` vitest (`--maxWorkers=2`) | 91 files, 838 tests pass |
| `@auction/staff-ui` vitest | 97 files, 832 tests pass |
| `@auction/marketing-ui` vitest | 111 files, 709 tests pass |
| LAX Admin (`apps/shop-admin`) vitest | 184 files, 2011 tests pass |
| lax.art (`apps/art`) vitest | 115 files, 873 tests pass |
| Bid web (`apps/web`) vitest, full suite | 1583 files, 10573 tests pass, 10 skipped |
| Shop (`apps/shop`) and Account (`apps/account`) vitest, which use marketing-ui | 130 files, 805 tests pass; 122 files, 1081 tests pass |
| `tsc --noEmit`: ui, staff-ui, marketing-ui, shop-admin, art, web, shop, account | pass, all 8 |
| `turbo build` for web, art, shop-admin, shop and account, with all dependencies | 42 of 42 tasks succeed |
| `biome check .` | no errors (3 warnings, the same ones as before) |
| `lint:compositor` | pass, 18 of 18 rule tests (1 new) |
| `lint:ui-guardrails`, `lint:web-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:staff-legacy-shell`, `lint:bid-public-kit`, `lint:web-barrel-imports`, `lint:datetime`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:seller-commission`, `lint:lib-admin-boundaries`, `lint:web-hop-links`, `lint:admin-capability-drift`, `lint:e2e-portfolio`, `lint:e2e-tags`, `lint:route-js-budget`, `ci:shop-architecture` | all pass |
| `check-route-js-budget.mjs --allow-no-sentry` (local build, no Sentry DSN) | no failures. One warning for `/account/selling/application`, which isn't enforced and isn't a route this PR touches. Every Bid ratchet route is under its ratchet. Baselines were not changed. |

### Screenshots (`docs/design/ux-audit-2026-11-18/screenshots/pr1644/`)

These are harness renders, not live routes: the apps need back ends that aren't available here.
- The real components are bundled with esbuild, with only `next/link` and the upload network stubbed.
- Each app's real Tailwind 4 stylesheet is compiled from its `globals.css` or `base.css`.
- "before" swaps in the files from `20b1b7ee`, stylesheets included.
- Captured in Chromium at DPR 1, light and dark, at 375px. The shelf and shell are also at 1440px.

| Shot | Before vs after at rest |
|---|---|
| Mega-menu open (1440), staff shell expanded (1440, 375) and collapsed (1440) | pixel-identical, light and dark |
| LAX Admin uploads at 42%, 2% and 100% (375) | 28 px differ, all antialiasing at fill ends |
| lax.art uploads at 37%, 2% and checking (375) | about 410 px differ, almost all the four spinning upload icons at another angle, plus two 1px fill ends |
| Bid enquiry uploads, load-more 12/40 and 1/100, rail (375) | 50 px differ. One is visible: at 1/100 the load-more fill is a 5px square instead of a 2.3px sliver, from the kit's started-bar minimum (`max(p%, track height)`, accepted in "Fixes after review" note 1). Everything else is 1px fill ends. |

No page scrolls sideways at 375.

Frame-by-frame samples are in `motion-samples.json`:
- **Sidebar Expand.** Before, the width animates 56 → 240px over about 190ms. After, it's 240px on frame one and "Orders" fades from opacity 0 to 1 in about 135ms. Under reduced motion it's instant both before and after.
- **Mega-menu open.** Before, the height animates 49 → 175px. After, it's 177px from frame one and only opacity and transform move.
- **Progress fills.** Before, `width` at 150ms or 300ms. After, `transform` at 200ms, and `none` under reduced motion.

### Not done, and why

- **Low-percent bars.** At 1–2% on a square bar, such as Bid's load-more on a big sale or lax.art's uploads, the kit's minimum draws a square as tall as the bar where `width` drew a thinner sliver. I kept the kit's single rule rather than add a per-caller opt-out. Say if square bars should drop the minimum.
- **Timings.** They now follow the tokens: enquiry 150 → 200ms, load-more 300 → 200ms, rail 150 → 200ms, LAX Admin uploads 150 → 150ms (staff). Only the movement shows it.
- **Staff collapse.** Collapsing is now instant. Only the names that appear on expand fade. Staff motion is fade only, so there's no slide.
- **Live routes, Safari and the route JS check.** The apps' back ends aren't available here, and neither is Safari. Check the upload bars and the shelf on test, in Safari too. The route JS check was measured without a Sentry DSN, so CI's **Route JS: base vs head** table is the authority.
- **Plan and audit docs.** I didn't change the plan or audit rows. TCM-22 is ready to close once this merges.

## Final recheck 2

Verdict: SHIP

Head rechecked: `97a37652` on `feat/ui-progress-bar`. I didn't change the branch. I checked it in a scratch worktree, merged locally with current `main` (`3296f7e3`, which includes #1641's motion tokens). That merge has no conflicts.

**Why SHIP:** the blocking finding from "Final recheck" is resolved by option (a). The PR now covers all of plan §3.4 PR 3: "`ProgressBar`, adopted by upload and progress bars. The staff sidebar and mega-menu use opacity and transform (TCM-22)".
- All 11 evidence sites in audit row TCM-22 are off layout animation, with nothing dropped:
  - the five app bars: lax.art application upload, LAX Admin media field, Bid enquiry upload, Bid load-more, the marketing rail
  - the four kit bars: wizard, staff `ProgressBar`, `Checklist`, `UploadQueue`
  - the staff sidebar
  - the mega-menu
- On the merged tree, `grep` finds no `transition-[width]`, `transition: width` or animated `grid-template-rows` anywhere in `apps/` or `packages/`.
- `scripts/compositor-allowlist.json` has 16 entries, none of them for TCM-22.
- `grid-template-rows` / `-columns` are now banned by the compositor rule, so they can't come back.

### Scope, design, motion

- **No new visual design.** Each app bar passes its old track and fill classes (height, colour, square or round ends, width), and keeps its own minimum (enquiry 6%, rail 8%).
  - The only visible difference at rest is the one already accepted: a started bar shows at least a fill as long as the track is tall. My render of Bid load-more at 1/100 draws a 5px square on a 233 × 5px track.
  - The mega-menu and the staff shell look the same at rest.
- **Transform/opacity only.** I measured this in Chromium on each app's real compiled Tailwind 4 CSS, with #1641 merged:
  - Every fill's `transition-property` is `transform, translate, scale, rotate`.
  - The duration is 0.2s on Bid and lax.art (`--lax-motion-enter`) and 0.15s on the staff bars (the staff enter token).
  - Over 20 frames of a 64% → 90% move, the fill's width never changed. Only the `translateX` moved, from −34.56px to −9.6px.
  - Mega-menu:
    - `transition-property: transform, opacity`.
    - Opening it, the shelf is the same 169px from the first frame to the last, and the content below it doesn't move.
    - Opacity goes 0 → 1 and the transform goes −4px → 0.
  - Staff sidebar: the compiled CSS has `[data-staff-nav-motion] [data-staff-nav-reveal] { animation: lax-fade-in var(--lax-motion-enter) var(--lax-ease-out) }`. `lax-fade-in` is opacity only. There's no width transition on the column.
- **Reduced motion is honoured.**
  - Every fill gets `transition-property: none` under `reducedMotion: "reduce"`, in light and dark, on all three apps.
  - The mega-menu gets `transition: none; transform: none` and opens at opacity 1 on the first frame.
  - The sidebar fade gets `animation: none` inside the staff reduced-motion block.
- **A11y.**
  - The unlabelled bars are `aria-hidden`, and each repeats a value already shown in words beside it.
  - The labelled staff bar is `role="progressbar"` with its values.
  - The closed mega-menu is `aria-hidden` and `inert` with `pointer-events: none`, and it's positioned `absolute top-full`, so its height doesn't affect the layout.
  - The sidebar toggle keeps `aria-expanded`, focus and the cookie. This is covered by the new `staff-shell.test.tsx` test.
- **Code.** The changes are small and follow the kit's pattern:
  - The app bars compose the kit `ProgressBar` and don't fork it.
  - The staff `ProgressBar`'s optional `label` is the right seam for LAX Admin, which may not import `@auction/ui`.
  - The `<span>` → `<div>` change in the enquiry chip makes the markup valid HTML, and the layout doesn't change (both are blocks).

### Screenshots (mine, `review-shots/recheck2-*`)

- These are harness renders of the real components (`renderToStaticMarkup` via esbuild, with `next/link` stubbed). They use each app's real Tailwind 4 stylesheet compiled from this head merged with `main`, in Chromium at 375px and DPR 2, in light and dark:
  - `recheck2-web-375-{light,dark}.png`: Bid enquiry bars at 6% (the minimum) and 64%, the real `MarketingLoadMore` at 12/40 and 1/100, rail bars at 8% (the minimum) and 45%
  - `recheck2-art-375-{light,dark}.png`: lax.art upload bars at 2%, 37% and 100% (square ends)
  - `recheck2-staff-375-{light,dark}.png`: the LAX Admin media bar (unlabelled staff `ProgressBar`) at 2%, 42% and 100%, plus a labelled "12 of 40" bar
- No page scrolls sideways at 375 in either theme.
- The harness labels use the system font because the harness doesn't load the app fonts. The PR changes no type.

### CI and gates

| Check | Result |
|---|---|
| GitHub checks on `97a37652` | 38 runs: 37 succeeded, including `ci-result`, `build`, `test`, all 8 `web vitest` shards, `static-checks`, `browser-gates`, `art-browser-gates`, `account-browser-gates` and `ui-chromium`. 1 was skipped by its matrix (`shop-v1-phase-smoke`). |
| `git merge-tree` / local merge with `origin/main` `3296f7e3` | clean |
| `@auction/ui` vitest (`--maxWorkers=2`, merged) | 97 files, 871 tests pass |
| `@auction/staff-ui` vitest (merged) | 97 files, 832 tests pass. The first run had one failure in `forms/unsaved-changes.test.tsx`, a file this PR doesn't touch, while two other reviews were building on the same 4 CPUs. It passed 3 times on its own, and the full suite passed when I reran it. |
| `@auction/marketing-ui` vitest (merged) | 119 files, 774 tests pass |
| LAX Admin (`apps/shop-admin`) vitest (merged) | 196 files, 2080 tests pass |
| lax.art (`apps/art`) vitest (merged) | 114 files, 873 tests pass |
| Bid web vitest, `src/components/marketing`, `private-sales` and `admin/data-requests` (merged) | 43 files, 286 tests pass, 10 skipped. CI ran the full web suite on the head. |
| `tsc --noEmit`: web, art, shop-admin, shop, account (merged) | pass, all 5 |
| `turbo build` for web, art and shop-admin with all dependencies (merged) | 40 of 40 tasks succeed |
| `biome check` on the PR's changed code files | 32 files, clean |
| `lint:compositor`, `lint:ui-guardrails`, `lint:web-guardrails`, `lint:staff-legacy-shell`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:client-boundary` (merged) | all pass |

### Before merge (non-blocking)

1. **The PR body is out of date.**
   - Its "Not in this PR" section still lists the app bars, the staff sidebar and the mega-menu as follow-ups, and its "residual risk" says they "still animate layout".
   - All of that is now in the PR. Update the body (and the screenshots note: they are now committed under `docs/design/ux-audit-2026-11-18/screenshots/pr1644/`), so the record matches and TCM-22 closes when this merges.
2. **Owner call, already raised.** At 1–2% on a square bar (Bid load-more on a big sale, lax.art uploads), the kit's minimum draws a square as tall as the bar, where `width` drew a thinner sliver. I'm fine with one rule. Say so if square bars should drop the minimum.
3. **Not verifiable here.** I couldn't test Safari, the live routes, or the route-JS table with a Sentry DSN. Check the upload bars, the shelf and the sidebar on test, Safari included, and read CI's **Route JS: base vs head** table.

## Conflict resolution

Verdict: SHIP (unchanged)

Today's merges into `main` made the PR conflict with it. I merged `origin/main` (`4355e597`) **into** `feat/ui-progress-bar` with a normal merge commit, `bbb7964a`. I didn't rebase or force push. The new head is `bbb7964a`.

### The conflict

There was one conflict, in `packages/ui/package.json` `exports`. Both sides added a subpath next to `./lax/menu`: this PR added `./lax/progress-bar` and `main` added `./lax/money-input`. I kept both entries. Everything else auto-merged:
- `packages/ui/src/lax/index.ts`: the `ProgressBar` and `MoneyInput` exports are both present.
- `docs/design/motion.md`: main's editorial tokens, the MO13 token-level reduced-motion note and the TCM-20 default-transition note sit beside this PR's text.
- `packages/marketing-ui/src/marketing-header.css`.

`scripts/compositor-allowlist.json` was untouched by `main`, so the PR's version stands: 16 entries, none for TCM-22.

### Does SHIP still hold? Yes

- `main`'s motion changes are compatible with the bar:
  - main makes every movement token `0ms` under reduced motion (MO13). The bar already reads `--lax-motion-enter` / `--lax-ease-out` and adds `motion-reduce:transition-none`, so reduced motion is still honoured twice over.
  - main adds a `duration-lax-enter` utility and a `motion-literals` ratchet test. The bar's `duration-[var(--lax-motion-enter)]` names a token, not a number, and the new ratchet passes. Moving to the shorter utility would be a tidy-up, not a fix (non-blocking).
- On the merged tree, `grep` still finds no `transition-[width]`, `transition: width` or animated `grid-template-*` in `apps/` or `packages/`.
- None of the three earlier non-blocking notes change (PR body wording, the owner's call on the square minimum, Safari and live-route checks on test).

### Gates on the merged head `bbb7964a` (all `--maxWorkers=2`)

| Check | Result |
|---|---|
| `turbo build`, all 37 `packages/*` | 37/37 succeed |
| `turbo build`, web, art and shop-admin with their dependencies | 40/40 succeed |
| `turbo typecheck`: ui, staff-ui, marketing-ui, web, art, shop-admin and their dependencies | 42/42 succeed |
| `@auction/ui` vitest | 98 files, 892 tests pass, including main's new `motion-literals.test.ts` |
| `@auction/staff-ui` vitest | 97 files, 832 tests pass |
| `@auction/marketing-ui` vitest | 119 files, 774 tests pass |
| lax.art (`apps/art`) vitest | 114 files, 873 tests pass |
| LAX Admin (`apps/shop-admin`) vitest | 196 files, 2080 tests pass |
| Bid web vitest: `src/components/marketing`, `src/components/private-sales`, `src/components/admin`, `src/app/admin` | 200 files, 1606 tests pass, 10 skipped |
| `biome check` on the PR's 31 changed code and JSON files | clean |
| `lint:compositor`, `lint:ui-guardrails`, `lint:web-guardrails`, `lint:staff-legacy-shell`, `lint:bid-public-kit`, `lint:brand-name`, `lint:datetime`, `lint:client-copy`, `lint:test-mocks`, `lint:deps` | all pass |

CI on `bbb7964a` had not reported when I wrote this.
