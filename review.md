Verdict: FIX FIRST

# Review: PR #1669, "navigation and filter labels are sentence case, with no wide tracking (TCM-14, CSW-108 kit)"

Reviewed head `81425a5e` (merge-base `2167ab99`). It merges cleanly onto current `origin/main` (`d2b23256`, 2 commits ahead).

## Summary

The PR matches the plan: group 3.3, PR 1, first kit family (navigation and filters).
- `uppercase` and the wide tracking are removed at the source, in the 9 files the PR names. The `casing` prop is gone, and both of its callers are updated.
- Sizes, weights, colours and radii are untouched. Weights are 3.3 PR 3 and the 10px/0.65rem sizes are 3.3 PR 4.
- Shop and lax.art are pixel-identical before and after.
- On Bid, the labels read as written. The change also fixes a 2px horizontal overflow at 375px, where the wide-tracked pill tabs were too wide.
- Tests, typecheck, build and guardrails pass.
- The PR's list of pages whose look changes is complete. I checked every consumer of the 11 components.

One thing blocks, and it's a one-class fix. In `FilterRow` link mode, a chip's count badge now touches its label. Before, the label's trailing letter-spacing (2.64px) kept them apart. With tracking gone, the gap is 0px, and the chip reads "All③" (see B1). Nothing renders that chip today, but this PR is the one that ships it, and the next caller gets it broken.

## Plan and audit fit

| Item | Status |
| --- | --- |
| TCM-14: Bid capitals while Shop and lax.art cancel them | Fixed at the source for this family. `marketing-sentence-case.css` stays until the last 3.3 PR 1 slice, as planned. |
| CSW-108: tabs, sidebar groups and labels in capitals on Bid | Fixed for `SectionTabs`, `SectionToc`, `SectionNav`, `TocNav`, `AlphabetJumpBar`, `FilterRow`, `FilterChip`, `InsetGroup` and the `AdminShell` group heading |
| Design rule 1: list every product that renders a touched component | Correct. The live consumers are lax.art search (`SectionTabs`, no change), Bid `/results` (`FilterChip`) and Bid settings chrome (`InsetGroup`). `YearFilterSection`, `DashboardMultiSelectSection`, `FilterChipGroup`, `DashboardFilterChipRow` and `AdminShell` have no renderer. |
| Owner rules | No face, colour, accent, logo or Lenis change. Sentence case moves closer to the house rule. |

## Findings

### Blocking

**B1. `FilterRow` link chips: the count badge now touches the label** (`packages/ui/src/components/ui/filter-row.tsx:9`, `CHIP_BASE`).
- The link chip renders `<span>{label}</span><span>{badge}</span>`, and `CHIP_BASE` has no `gap`.
- On main, the 0.22em trailing letter-spacing on the last capital left about 2.6px of air before the badge.
- With the tracking removed, the measured gap between the label box and the badge box is 0px. At 3x zoom, "All" and the black "3" pill touch.

`FilterChip` (`gap-2`) and both `SectionTabs` variants (`gap-2`) already space their badges. Only this chip base was relying on tracking. Add `gap-2` to `CHIP_BASE`, the same as its siblings. It's a spacing fix for a chip that has no live renderer, so no page changes. Then add a toggle or link case with a badge to the before-and-after specimen.

### Non-blocking

- **N1.** `axeViolations()` is a general test helper, but it lives in `test/label-case.ts`. #1666 and #1668 each define their own local `axeViolations` with the same body. Move it to `packages/ui/src/test/axe.ts` (or similar) so the next family PR and the route-error tests import one helper instead of copying it.
- **N2.** On lax.art and Shop, `marketing-sentence-case.css` forced `letter-spacing: normal` on these labels. Now they simply inherit. Before and after is pixel-identical under lax.art's real `base.css`, so nothing changes today. When the CSS file is deleted, check any container that sets its own tracking.
- **N3.** `DashboardFilterChipRow` loses its 14px/medium sentence style for the single 12px/semibold chip. The PR says so, and nothing renders it. That's fine, and it's noted here so the 3.3 PR 4 size pass knows these chips are 12px by design.

## Verification (run by the reviewer on the PR head)

- `packages/ui`: `vitest run --maxWorkers=2` passes 101 files and 926 tests, including the 22 new ones. `tsc --noEmit` and `build` pass.
- `apps/web`: `vitest run --maxWorkers=2` over `components/dashboard`, `sections/archive` and `sections/results` passes 54 files and 271 tests. `tsc --noEmit` is clean. `turbo run build --filter=@auction/web`: 35 tasks pass, including `next build`. Its log shows the usual "Dynamic server usage" notices for `/sell` routes, which don't fail the build.
- `apps/art`: `tsc --noEmit` is clean in this container, so the removed `casing` prop has no caller left.
- `biome check` on the changed files: clean.
- Guardrails: `lint:ui-guardrails`, `compositor`, `brand-name`, `bid-public-kit`, `web-guardrails`, `staff-legacy-shell`, `datetime`, `client-copy`, `legal-names`, `web-barrel-imports`, `test-mocks` and `deps` all pass. The Shop, Art and Account theme contracts pass 21 of 21.
- **Visual before and after:** I rendered the 10 rendered components (both `SectionTabs` variants, `SectionToc`, `SectionNav`, `TocNav`, `AlphabetJumpBar`, both `FilterRow` modes, `FilterChip` and `InsetGroup`) from `origin/main` and from the PR. Each ran under the app's real stylesheet compiled with Tailwind 4, in Chromium in light and dark at 1280px and 375px.
  - **Bid (`apps/web` `globals.css`):** changed pixels were 1.40% (light 1280), 1.71% (dark 1280), 4.77% (light 375) and 5.71% (dark 375). Page heights are identical. Every label in the family went from `uppercase` with 1–2.6px tracking to the words as written, and no text element in the specimen has caps or tracking any more. At 375px, main overflows to 377px and the PR fits at 375px. Fills, borders, the active states and the sizes are unchanged, apart from B1.
  - **lax.art (`apps/art` `base.css`):** 0.00% changed in all four shots.
- Not run: signed-in Bid pages with live data, and e2e.

## Fixes after review

Fixed on `fix/ui-sentence-case-nav-filters` in `5c0829c5`, after merging `origin/main` in (merge, no rebase).

- **B1 (FilterRow link chip badge touches its label), fixed.** `CHIP_BASE` in `filter-row.tsx` gains `gap-2`, the same spacing as `FilterChip` and both `SectionTabs` variants. A new test checks that a link chip with a badge has `gap-2` and two children (label and badge). Specimen with link chips (with and without a badge) and toggle chips, rendered under Bid web's compiled `globals.css` in Chromium, light and dark, at 1280px and 375px: the label-to-badge gap is 8px in every shot ("All" + 3, "Live now" + 12). Chips without a badge look the same, because the gap only applies between two children. No horizontal scroll. Screenshots not committed.
- **N1 (axe helper in `label-case.ts`), fixed.** `axeViolations` now lives in `packages/ui/src/test/axe.ts`. `label-case.ts` keeps only the caps check. The label-case test and the four lax tests on main that had their own identical copy (`global-error-page`, `field-text`, `field-required`, `money-input`) import it. #1666's route-error test is on its own branch, so it can switch once one of the two PRs lands.
- **N2 (`letter-spacing` once `marketing-sentence-case.css` is deleted), no change now.** Nothing changes today. This is a note for the 3.3 PR 1 slice that deletes the CSS file.
- **N3 (`DashboardFilterChipRow` at 12px), no change.** This is intended, and it's noted for the 3.3 PR 4 size pass.

Verification: `packages/ui` vitest (`--maxWorkers=2`) 103 files, 942 tests pass. `tsc --noEmit` and `build` pass. `apps/web` `tsc --noEmit` is clean. `biome check packages/ui` is clean. `lint:ui-guardrails`, `compositor`, `brand-name`, `bid-public-kit`, `web-guardrails`, `staff-legacy-shell`, `client-copy`, `test-mocks` and `deps` pass.

## Conflict resolution

`fix/ui-sentence-case-nav-filters` conflicted with `main` after #1671 (tile, progress and strip labels, TCM-14/CSW-108) landed. I merged `origin/main` (`2167ab99`..current) into the branch as merge commit `8e9f178a` (merge, no rebase, normal push).

- **One conflict: `packages/ui/src/test/label-case.ts` (add/add).** #1671 added the same file on `main` with the caps-style check plus its own `axeViolations`. This PR (after N1) keeps only the caps check there and has `axeViolations` in `packages/ui/src/test/axe.ts`. The caps check is identical on both sides. I kept this PR's version, so there is still one shared axe helper, and pointed #1671's `label-case-tiles-progress.test.tsx` at `../../test/axe.js`. Its assertions are unchanged.
- Everything else merged cleanly: #1671's kit changes (`auth-or-divider`, `bulk-action-bar`, `date-time-picker`, `kpi-tile`, `live-ticker`, `review-split-pane`, `stat-tile`, `upload-progress`, `wizard-context-strip`) and Shop's merchandise loading and error states. Where `main` and this PR both touch sentence-case labels, they touch different files, so `main`'s newer label changes stand as they are.
- No other `axeViolations` definition is left in `packages/ui` (`grep "function axeViolations"` finds only `test/axe.ts`).

Checks on `8e9f178a`:
- `packages/ui`: `vitest run --maxWorkers=2` passes 104 files and 959 tests. `apps/shop` merchandise states: 1 file, 3 tests pass.
- `turbo run typecheck` for `@auction/ui`, `@auction/shop`, `@auction/web` and `@auction/art` and their dependencies: all tasks pass.
- `turbo run build --filter=@auction/web`: 35 of 35 tasks pass, including `next build`. The log has the usual "Dynamic server usage" notices for `/sell` routes.
- `biome check packages/ui apps/shop/src/app/merchandise`: clean.
- `lint:ui-guardrails`, `compositor`, `brand-name`, `bid-public-kit`, `web-guardrails`, `staff-legacy-shell`, `datetime`, `client-copy`, `legal-names`, `web-barrel-imports`, `test-mocks`, `deps`, `client-boundary` and `layers`: all pass.

## Final recheck (head 8e9f178a)

Verdict: SHIP

- **B1 (`FilterRow` link chip badge touches its label): fixed and still in place after the merge.** `CHIP_BASE` in `filter-row.tsx` has `gap-2`, and the test in `label-case-navigation.test.tsx` checks it. In the browser, every label-to-badge gap is 8px: "All" + 3 and "Live now" + 12 in `FilterRow`, and "All lots" + 12 in both `SectionTabs` variants.
- **N1: fixed.** There is one `axeViolations` in `test/axe.ts`. All its users in `packages/ui` import it, including the #1671 test that came in with the merge.
- **N2 and N3: no change needed,** as noted in "Fixes after review". They are for later 3.3 slices.
- **Screenshots.** I rendered all 10 components in the family under Bid web's compiled CSS from this head's `next build`, in Chromium with motion reduced, in light and dark at 1280px and 375px. Shots are not committed.
  - No leaf text element has `text-transform: uppercase` or letter-spacing above 0.5px.
  - At 375px there is no horizontal scroll (`scrollWidth` 375).
  - Active states, fills and borders read correctly in both themes.
- **Owner rules: met.** There is no change to fonts (Montserrat/Outfit), colour, navy use, the LAX identity or the lax.art logo.
- Not run: signed-in Bid pages with live data, and e2e. These are the same as in the first review.
