Verdict: SHIP

# Review of #1596: MediaPlaceholder label uses the label face, not monospace

Plan: phase-4 fix plan, group 4.6 PR 4 (NEW-1). Reviewed head `e82fe745` against `origin/main` `aece38ae`.

## Plan conformance

- NEW-1 asks to change only the label's face from `font-mono` to `font-label`; size, colour, tracking and layout stay.
  `packages/ui/src/components/ui/media-placeholder.tsx:114` swaps exactly that one class; `text-xs`, `tracking-normal`,
  `px-2`, colour and layout are untouched. The monogram keeps `font-headline`. Closed.
- Every consumer resolves `font-label` to Outfit: each app declares `--font-label` in its `@theme` and scans
  `packages/ui` with `@source` (web `globals.css:241`, shop `base.css:148`, art `base.css:158`, account `globals.css:87`,
  shop-admin `globals.css:52`, the last with a Montserrat fallback). So Bid web, Shop, lax.art, Account and both staff
  admins (through `RecordThumbnail` in `@auction/staff-ui`) change face only. Montserrat/Outfit rule now holds for the
  placeholder.

## Findings

None blocking. No nits.

## Conflicts with the other PRs

- **#1595 conflicts textually** at `media-placeholder.tsx:114-115` (this PR changes the class string, #1595 changes
  `LABEL_CLASS` to `LABEL_CLASS[tone]` on the next line). Resolution: keep `font-label` and `LABEL_CLASS[tone]`.
  `lax-illustration.test.tsx` merges cleanly. Plan order puts #1595 (PR 3) before this one (PR 4).

## Verification (run by the reviewer)

- `@auction/ui` vitest (`--maxWorkers=2`): 89 files, 826 tests pass. `tsc --noEmit`: pass. `biome check`: pass.
- `apps/web` vitest for gallery, saleroom, lot-page, marketing, `src/app`, `src/test`: 134 files, 792 passed, 10 skipped.
  `tsc --noEmit`: pass. `pnpm lint`: pass.
- Playwright on the real Bid web dev server, temporary uncommitted route with `MediaPlaceholder` in light/dark/auto
  tones plus the real `GalleryLightbox`; light, dark, 375px and 1280px:
  - **main:** label `ui-monospace, SFMono-Regular, …`.
  - **this PR:** label `outfit, "outfit Fallback", …` on every labelled placeholder and in the viewer. Background, hatch
    and label colours are identical to main in every tone and theme (measured). Monograms stay Montserrat.
  - Other products were checked statically (theme variable and `@source` per app), not screenshotted.
- Test: one unit test at the component layer asserting `font-label` and no `font-mono`. Right level.

## Conflict resolution

Merged `origin/main` (`3aa764b6`, includes #1595 "tone=dark") into `fix/ui-media-placeholder-label-face`.
Merge commit: `e9e19876`. Pushed normally (no force, hooks ran).

- `packages/ui/src/components/ui/media-placeholder.tsx` (label `<span>` class list): kept this PR's `font-label`
  (NEW-1) and #1595's per-tone `LABEL_CLASS[tone]` (NEW-2). Result:
  `"absolute inset-0 flex items-center justify-center px-2 text-center font-label text-xs tracking-normal", LABEL_CLASS[tone]`.
  No `font-mono` remains in the file. The monogram keeps `font-headline` with `LABEL_CLASS[tone]` from #1595.
- Tests merged cleanly: this PR's `font-label` assertion and #1595's dark-tone tests both run.

Checks after the merge: `@auction/ui` vitest (89 files, 829 tests pass), `tsc --noEmit`, `biome check`, `tsc` build
pass; `apps/web` vitest for `gallery`, `sections/saleroom`, `lot-page` (55 files, 305 tests pass), `tsc --noEmit`,
`pnpm lint`, `next build` pass.
