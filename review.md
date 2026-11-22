Verdict: SHIP

# Review of #1593: the image viewers draw an opaque backdrop

Plan: phase-4 fix plan, group 4.6 PR 1 (NEW-3). Reviewed head `9fbd14ae` against `origin/main` `aece38ae`.

## Plan conformance

- NEW-3 asks for an opaque `rgb(0 0 0)` backdrop in both lightbox adapters, held in one shared `LIGHTBOX_STYLES` in
  `gallery/engine`. `apps/web/src/components/gallery/engine/lightbox-styles.ts:8-10` defines it; `gallery-lightbox.tsx:108`
  and `media-lightbox.tsx:103` both pass it. Exactly the recommended fix. Closed.
- Only the backdrop colour changes. `controller`, `animation`, plugins and `render` are untouched; the lot quick look and
  lot page share `GalleryLightbox`, the saleroom day gallery uses `MediaLightbox`, so all three viewers change and nothing
  else does.

## Findings

None blocking. No nits.

## Conflicts with the other PRs

- **#1594 conflicts textually** in `gallery-lightbox.tsx`, `media-lightbox.tsx` and `media-lightbox.test.tsx` (both add an
  import at the same line and a prop next to each other). The resolution is mechanical: keep both imports
  (`./lightbox-styles` and `./lightbox-render`) and both props (`render=` and `styles={LIGHTBOX_STYLES}`), and both new test
  cases. The plan orders this PR first, so #1594 rebases.

## Verification (run by the reviewer)

- `apps/web` vitest for `src/components/gallery`, `sections/saleroom`, `lot-page`, `marketing`, `src/app`, `src/test`
  (`--maxWorkers=2`): 134 files, 794 passed, 10 skipped. `tsc --noEmit`: pass. `pnpm lint`: pass.
- Playwright on the real Bid web dev server, temporary uncommitted route opening the real `GalleryLightbox` and
  `MediaLightbox` with the image held (loading) or 404 (error); light, dark, 375px and 1280px:
  - **main:** computed backdrop `rgba(0,0,0,0.92)`; the page heading and placeholders show through.
  - **this PR:** `rgb(0,0,0)` in all 16 cases; nothing shows through.
  - A11y intact: focus stays inside the viewer after six Tabs, Escape closes it, in every case.
  - Reduced motion: the loading skeleton's animation runs at 0.01ms under `prefers-reduced-motion: reduce`.
- Tests: adapter-level assertions that both pass the shared constant. Right level.
