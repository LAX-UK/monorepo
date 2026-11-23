Verdict: SHIP

# Review of #1594: the day gallery viewer shows the LAX placeholder

Plan: phase-4 fix plan, group 4.6 PR 2 (NEW-4). Reviewed head `b82758d8` against `origin/main` `aece38ae`.

## Plan conformance

- NEW-4 asks to move `lightboxRender` into a shared `gallery/engine/lightbox-render.tsx` that takes a label, and pass it
  from `MediaLightbox` with "Auction day photo". `apps/web/src/components/gallery/engine/lightbox-render.tsx:17` takes the
  label; `gallery-lightbox.tsx` keeps "Lot artwork" through `GALLERY_MEDIA_PLACEHOLDER_LABEL`; `media-lightbox.tsx:25,105`
  passes "Auction day photo". Exactly the recommended fix. Closed.
- `GalleryMediaPlaceholder` gains an optional `label` defaulting to "Lot artwork", so its other callers (lot hero,
  thumbnails) render the same. The tone mapping is unchanged.
- The lot gallery viewer is unchanged (same frame classes and test id, measured the same in light and dark).

## Findings (none block)

1. **Duplicated label literal (nit).** "Auction day photo" is written at `media-lightbox.tsx:25` and again at
   `apps/web/src/components/sections/saleroom/day-gallery/day-media-thumbnail.tsx:87`. The plan's reason is that the
   viewer uses the label the thumbnails already use; a shared constant (as `GALLERY_MEDIA_PLACEHOLDER_LABEL` does for the
   lot gallery) would keep them from drifting.
2. **Also changes the viewer's thumbnail strip (positive, worth stating).** yet-another-react-lightbox's Thumbnails plugin
   uses the same `iconLoading`/`iconError`, so the day viewer's thumbnail strip now shows the hatched placeholder instead
   of the library's red broken-image icon. That is in the spirit of NEW-4 but is not mentioned in the PR body.

## Conflicts with the other PRs

- **#1593 conflicts textually** in `gallery-lightbox.tsx`, `media-lightbox.tsx` and `media-lightbox.test.tsx`. Keep both
  imports, both props (`render={DAY_MEDIA_LIGHTBOX_RENDER}` and `styles={LIGHTBOX_STYLES}`) and both new test cases. Plan
  order puts #1593 first, so this PR rebases.
- Shares `GalleryMediaPlaceholder` with #1595 (which edits its test file only); no textual conflict.

## Verification (run by the reviewer)

- `apps/web` vitest for gallery, saleroom, lot-page, marketing, `src/app`, `src/test` (`--maxWorkers=2`): 134 files,
  794 passed, 10 skipped. `tsc --noEmit`: pass. `pnpm lint`: pass.
- Playwright on the real Bid web dev server, temporary uncommitted route opening the real `MediaLightbox` with the image
  held (loading) or 404 (error); light, dark, 375px and 1280px:
  - **main:** the library spinner / red broken-image icon, no placeholder.
  - **this PR:** the hatched placeholder named "Auction day photo placeholder" fills the slide frame in all 8 cases.
  - A11y: focus stays inside the viewer, Escape closes, in every case. Reduced motion: the skeleton animation runs at
    0.01ms under `prefers-reduced-motion: reduce`.
- Tests: adapter-level render-slot tests for both slots, by accessible name. Right level.

## Conflict resolution

Merged `origin/main` (`3aa764b6`, includes #1593 "opaque backdrop") into `fix/web-day-gallery-viewer-placeholder`.
Merge commit: `799cb14f`. Pushed normally (no force, hooks ran).

- `apps/web/src/components/gallery/engine/gallery-lightbox.tsx`: import conflict only. Kept both imports
  (`lightboxRender` from `./lightbox-render` and `LIGHTBOX_STYLES` from `./lightbox-styles`). The adapter keeps both
  props: `render={LOT_LIGHTBOX_RENDER}` (NEW-4, this PR) and `styles={LIGHTBOX_STYLES}` (NEW-3, #1593).
- `apps/web/src/components/gallery/engine/media-lightbox.tsx`: same import conflict, same resolution. The day viewer
  passes `render={DAY_MEDIA_LIGHTBOX_RENDER}` ("Auction day photo") and `styles={LIGHTBOX_STYLES}`.
- `apps/web/src/components/gallery/engine/media-lightbox.test.tsx`: kept both new tests (the `iconLoading`/`iconError`
  placeholder cases from this PR and "draws the same opaque backdrop as the lot gallery viewer" from #1593).
- Both intents match phase-4 plan 4.6 (NEW-3 one shared `LIGHTBOX_STYLES`; NEW-4 shared `lightbox-render.tsx` with a
  label).

Checks after the merge: `apps/web` vitest for `gallery`, `sections/saleroom`, `lot-page` (55 files, 307 tests pass);
`tsc --noEmit` pass; `pnpm lint` pass; `next build` pass.
