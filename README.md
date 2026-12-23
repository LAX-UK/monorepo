# Phone bottom sheet on the motion tokens: resting and open shots

Component shots for the motion PR "phone bottom sheet on the motion tokens" (docs/design/motion-coverage.md, MC6). `before/` is main, `after/` is the PR branch (the same bundle with the two stylesheets: `bottom-sheet.css` left out for before, in for after).

Every phone sheet in the products draws through the kit `BottomSheet` (vaul), so the shots render the real kit components with the app's own Tailwind setup and tokens (`apps/web/src/app/globals.css`), at 375 wide, 2x, light and dark:

- `quick-look`: `BottomSheet` with its Close row (Bid quick look, gallery "View all", category picker, submission wizard).
- `filters`: `SplitFilterSheet` (catalogue variant, footer button): the filter sheets of Bid and lax.art.
- `side-sheet`: `MarketingSideSheet` (lax.art side sheet, with footer).
- `picker`: `ResponsivePickerShell` (combobox and date pickers on phones).

Each sheet has `__rest` (sheet closed, the page as it is) and `__open` (sheet open and settled, 1.2s after opening). All 16 before/after pairs are byte-identical (`summary.json`). In the `filters` shots the trigger shows twice: `SplitFilterSheet` renders its trigger for both halves of the split and the host normally hides one; this is the same before and after.

`summary.json` also holds the measured timing of the quick look (click to `animationend`, Chromium, 375 wide): open 528ms before, 287ms after; close 511ms before, 187ms after (the two figures include about 27ms of event and frame latency on top of the 260ms and 180ms the tokens give).

`harness/` is the script that made them (`build.mjs` bundles `entry.tsx`, `css.mjs` compiles the app CSS, `shoot.mjs` shoots both variants). It lives in an untracked folder at the repo root and is not part of the PR.
