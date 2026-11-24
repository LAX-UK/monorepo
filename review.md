Verdict: SHIP

# Review of PR #1671: kit tile, progress and strip labels in sentence case (TCM-14, CSW-108 kit)

Reviewed head: branch `fix/ui-sentence-case-tiles-progress`, against `origin/main` at `d2b232569`.

## Plan and audit match

- This is plan 3.3, PR 1, "`@auction/ui` and Bid: remove `uppercase` and wide tracking, one component family per PR". It's the tiles, progress and strip family, and it closes the kit part of TCM-14 and CSW-108. The row's named files (`live-ticker.tsx`, `bulk-action-bar.tsx`, `wizard-context-strip.tsx`) are all covered.
- The diff only removes classes: `uppercase`, `tracking-wide`, `tracking-wider`, `tracking-widest` and `tracking-[var(--text-label-caps-tracking,…)]`. Size, weight and colour classes are untouched, which keeps 3.3 PRs 3 and 4 separate as the plan orders them.
- I merged it locally with #1669, the navigation and filters family. After that, `grep uppercase packages/ui/src` (non-test) finds nothing. Together the two PRs clear the kit, as the body says.
- Shop and lax.art: `marketing-sentence-case.css` already set `.uppercase` to `none` with normal letter-spacing. Every removed tracking class sat on an element that also had `.uppercase`, so nothing changes visibly there. I checked the consumer claims by grep:
  - `DateTimePicker` is used only via `apps/web` `rhf-date-time-picker`.
  - `UploadProgress` is used via `apps/web` `upload-item.tsx`.
  - `WizardContextStrip` is used via `apps/web` `submission-draft-context-strip.tsx`.
  - `KpiTile` is used only via `KpiRow`, which has no page callers.
  - `StatTile`, `LiveTicker`, `ReviewSplitPane`, `AuthOrDivider` and the kit `BulkActionBar` have no app callers. Staff tables use `@auction/staff-ui`'s own bar.
  - So the visible change is Bid-only, as stated.
- Copy check: the strings that now show as written are already sentence case: `wizardAutosaveLabel` gives "Saving…", "Unsaved changes", "Could not save" and "Saved · 14:32"; the picker shows "Time". Nothing turns into accidental Title Case.

## Checks run (on the PR head)

- `packages/ui`: `vitest run --maxWorkers=2`: 101 files, 921 tests pass. `tsc --noEmit`: pass. `build`: pass.
- Restoring `main`'s `kpi-tile.tsx` and `date-time-picker.tsx` makes 2 of the 17 new tests fail, so the check bites.
- `apps/web`: `vitest run --maxWorkers=2` on `components/forms`, `components/dashboard` and `components/private-sales`: 60 files, 286 tests pass. `tsc --noEmit`: pass, after building `@auction/api` types locally. I didn't run `next build` for this PR: it only removes kit classes, and the kit build plus web typecheck cover it.
- `biome check` on the 11 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:compositor`, `lint:brand-name`, `lint:bid-public-kit`, `lint:web-guardrails`, `lint:client-copy`, `lint:test-mocks`, `lint:deps`, `lint:layers`: all pass.

## Screenshots (independent)

I rendered the 8 kit components from the PR's built `@auction/ui` with Bid web's `globals.css`, compiled with Tailwind 4, plus the self-hosted Outfit and Montserrat. I shot them in Chromium at 1280px and 375px, light and dark, with reduced motion.

- Every label reads as written: "Lots sold", "Active lots", "Spike", "Current bid", "3 selected" or "3 sel.", "60%", "Submission" and "Decision", "Saved · 14:32", "or".
- Boxes, fills and borders are as before. There's no horizontal overflow at 375px in light or dark (0px).
- Fonts are Outfit and Montserrat only. No accent or logo change.
- The screenshots aren't committed (public repo); they were taken locally.

## Non-blocking notes

- `label-case.ts` is byte-identical to #1669's copy, so the two merge cleanly in either order. I verified the merge.
- `axeViolations` in `packages/ui/src/test/label-case.ts` is now a shared helper, but `lax/field-text.test.tsx`, `field-required.test.tsx`, `money-input.test.tsx` and `global-error-page.test.tsx` each keep a local copy. That's not a blocker. A later cleanup could point them at the shared helper, and maybe move it to a neutral file name such as `test/axe.ts`, since it isn't about label case.
- In the `DateTimePicker` test, `vi.unstubAllGlobals()` runs after the assertions. If an assertion fails, the `matchMedia` stub leaks into later tests in the file. An `afterEach(() => vi.unstubAllGlobals())` would be more robust.
- The 10px sizes (`text-[10px]` on Time, ticker, upload %, strip, "sel.") and `font-bold` are out of scope here and belong to 3.3 PRs 3 and 4, as the body says.

## Overlap with open PRs (#1657 to #1669)

- The only shared file is `packages/ui/src/test/label-case.ts` with #1669. It's identical, so the merge is clean. There's no other overlap.
