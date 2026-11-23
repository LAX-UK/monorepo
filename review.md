Verdict: FIX FIRST

# Review of #1609: staff-ui ListRecordPager in the kit, sticky first column by default, honest ⌘K label, export the current filters

I reviewed head `bf3bdb31` against base `4e15f051` on 2026-11-23. I did not change the PR branch.

Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.4, PR 1:

> staff-ui: move `ListRecordPager` into the kit and make `stickyFirstColumn` default to true (STF-30). Also: the ⌘K
> label says "pages" when there is no `search`, and `CsvExportMenu` takes "export current filters".

## Scope against the plan

- **Within scope.** The PR touches `packages/staff-ui`, the kit README and the staff design standard, and nothing
  else. It builds no app halves (1.4 PRs 5 to 7), which is correct. It adds no new visual design: no new tokens and no
  new components beyond moving Bid's pieces, and the export, palette and pager use existing primitives.
- **`ListRecordPager` "moved" into the kit, partly.** The kit now has `ListRecordPager`, `listRecordPager` and
  `loadListRecordPager`. They are router-free and logically identical to Bid's
  `apps/web/src/components/admin/staff/list-record-pager.tsx`, `apps/web/src/lib/admin/list-record.ts` and
  `list-record-pager.server.ts`. Bid's copies stay in place, so the same code now lives twice (see finding 3).
- **`stickyFirstColumn` defaults to true** in `ListPage` (`templates/list-page.tsx:390`). `DataTable` keeps its `false`
  default. Note that no list in either app set `stickyFirstColumn` before this PR. The sticky path has never run in
  production, and this PR turns it on for every `ListPage` list (93 files across `apps/web` and `apps/shop-admin`).
- **⌘K copy.** `commandSearchCopy` is correct, and Bid (which passes `search`) keeps "Search pages and records".
- **`CsvExportMenu`.** `matching` and `exporting` are new and optional, and the counts are grouped. Existing callers,
  which pass no `matching`, get the same choices as before.

## Findings

1. **Blocking: the new default hides part of the keyboard focus ring on list rows.**
   - Where: `packages/staff-ui/src/data/data-table.tsx:635-639` and `:890`.
   - What happens: the focus ring on a row is an `outline` on the `<tr>` (`staff-focus-inset` → `lax-focus-inset`).
     Sticky cells are `position: sticky; z-index: 1` with an opaque `bg-staff-surface`, so they paint over it. Once a
     table is wider than its card, the focused row loses the left edge of its ring and the top and bottom edges over
     the selection and identifier cells. The ring is complete only from the hairline rightwards.
   - Seen: a `ListPage` with selection at 820px and at 1280px (with the nav), in light and dark, with the row focused by
     keyboard (Arrow Down). With `stickyFirstColumn: false`, the same row has the full 2px ring.
   - Why it blocks: before this PR, no list used the sticky path, so the PR turns a latent kit defect into a default
     on every overflowing list. Row keyboard focus is the main way to work a list without a mouse (TBL-8). The ring
     stays partly visible, so WCAG 2.4.7 still technically passes. Even so, it is a clear regression of a working focus
     indicator, and the standard cites focus-not-obscured for this exact pattern (TBL-3 sources).
   - Fix (kit only): draw the ring on the sticky cells too. For example, `tr:focus-visible > [data-sticky]` gets an
     inset box-shadow for the top, bottom and left edges in `--lax-focus`. Or paint the row's ring as a positioned
     overlay above `z-[1]`. Add a test asserting the sticky cells carry the focus treatment, and screenshot it.
2. **Blocking: the active row's ink bar disappears under the sticky cells.**
   - Where: `data-table.tsx:895` (`shadow-[inset_2px_0_0_var(--color-staff-ink)]` on the `<tr>`).
   - What happens: the 2px "you are here" bar for `activeRowId` is a box-shadow on the row. The opaque sticky select
     and identifier cells cover it, so with the sticky column on, the active row shows only the selected overlay and
     no bar.
   - Seen: at 820px in light and dark. With the opt-out, the bar shows.
   - Who is affected: `activeRowId` is used by 13 list components, including shop-admin fulfilment, payouts, holds,
     production queue, sales and requests, and Bid's accounting queue. Those are queue-and-panel lists, where the bar
     tells staff which record the panel shows.
   - Fix: put the bar on the first sticky cell (for example `[tr[data-active]>&]:shadow-[inset_2px_0_0_…]` on the
     select or first cell), or on whichever cell is leftmost. Add a test.
3. **Should fix: the pager exists twice.** The plan says to move `ListRecordPager` into the kit. Bid's three files are
   still in place, and they match the kit's code line for line. That is fine as a kit-only first step. But none of
   the remaining 1.4 PRs (2 to 12) names "Bid admin adopts the kit pager". Either add that adoption to 1.4 PR 5 or 7,
   or swap the imports here, so that the two copies cannot drift. Bid's `listQueryOf` and `panelParamRedirect`
   (`apps/web/src/lib/admin/list-record.ts`) produce `?list=` and stay Bid-only. LAX's PR 5 will need them, so consider
   moving them with the pager.
4. **Should fix (existing issue, but this PR is the one making the label honest): the top-bar ⌘K button's name does not
   contain its visible text.** `staff-shell.tsx:202`. The visible text is "Search or jump to…". The accessible name is
   now "Search pages" or "Search pages and records". This fails WCAG 2.5.3 (Label in Name): a speech-input user who
   says "click Search or jump to" gets no match. The simplest fix is to drop the `aria-label` and let the visible text
   be the name. Or make the visible text the same string, for example "Search pages…". It did not pass before this PR
   either.
5. **Nit:** the new kit README lines and the NAV-4 and TBL-17 standard lines run past the wrap width the rest of those
   files use.
6. **Nit:** `csvExportChoices` is exported publicly "for tests and app wiring". The tests import it from the module
   directly, so the public export is only needed if an app really wires it. Consider keeping it internal until 1.4
   PR 7 needs it.

The other changes look correct:

- **SOLID:** the pager pieces are pure and router-free, and `ListRecordPager` is a thin adapter over `RecordPager`.
  `commandSearchCopy` is a small pure function used in both places that need it. `csvExportChoices` separates choice
  logic from the menu.
- **Tests:** the new tests cover the pager model and loader, the ⌘K copy with and without `search`, the export choices
  and the busy state. The sticky test asserts only the `sticky` class. It would not have caught findings 1 and 2.

## Verification (run by me, clean worktree at `bf3bdb31`)

- `packages/staff-ui`: `vitest run` gives 92 files and 748 tests, all passing. `biome check` passes: 3 warnings, all
  in the untouched `changes-table.contrast.test.ts`, and they are already on main. `turbo build` for staff-ui passes.
- `apps/shop-admin`: `tsc --noEmit` passes, `biome check` passes, and `vitest run` gives 182 files and 1983 tests, all
  passing. `turbo build` passes.
- `apps/web`: `tsc --noEmit` passes. Vitest for `components/admin`, `app/admin`, `lib/admin`, `components/exports` and
  `components/shell` gives 452 files and 3280 tests, all passing. `turbo build --filter=@auction/web` passes, 35/35.
  The first attempt was OOM-killed while two builds ran at once; the rerun on its own passed.
- Guardrails all exit 0: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`,
  `lint:staff-route-composition`, `lint:datetime`, `lint:brand-name`, `lint:client-boundary` and `lint:web-guardrails`.
- CI on `bf3bdb31` is all green: `ci-result`, `test`, `build`, `static-checks`, `browser-gates`, and all web, api and
  shop-api vitest shards.
- Screenshots, taken myself with Playwright on `next dev` (`apps/web`). The harness was an uncommitted client route
  rendering the real `StaffShell`, `ListPage` (11 columns, with selection and `rowHref`), `CsvExportMenu`, ⌘K and
  `ListRecordPager` in a `PageHeader`. Dark mode was set by the `lax_theme` cookie. I took each state in light and
  dark, at 1280, 820 and 375px:
  - **Sticky first column:** with the table scrolled sideways, the first cell stays put at 1280 and at 820, with the
    hairline edge. The header cell sticks too, and selection and hover overlays carry onto the sticky cells. At 375 the
    list stacks into cards, so no table shows and nothing sticks. Nothing scrolls the page sideways. Findings 1 and 2
    come from these shots.
  - **Export menu:** with `matching`, it reads "The 312 matching the filters, as CSV" and "All 900 orders, as CSV".
    Without it, it reads "The 3 shown, as CSV" and "All 12 documents, as CSV". The menu fits at 375.
  - **⌘K:** without `search`, the button name, the input name and the placeholder all say "Search pages". With
    `search`, all three say "Search pages and records". Focus moves into the input, and Escape closes the palette.
  - **Pager:** "‹ 2 of 3 ›". The links keep `list=status%3Dpaid` and are labelled "Previous order" and "Next order".
  - No console errors, once the harness itself rendered client-only.

## To ship

Fix findings 1 and 2 in the kit, with tests and a fresh tablet screenshot of a focused row and an active row. Findings
3 and 4 can come in a follow-up if they are tracked.

## Fixes after review

Commit `4f25e496` on `fix/staff-ui-list-kit-parts`. It is a normal commit on top of `bf3bdb31`. It adds no new tokens,
colours or components. The ring and the bar are the kit's existing `--lax-focus` 2px ring and the 2px
`--color-staff-ink` bar, drawn again where the sticky cells covered them.

### Blocking

1. **The sticky default hid part of the row focus ring.** Fixed in the kit.
   - A new `staff-sticky-cell` utility in `packages/staff-ui/src/theme.css` replaces the old class string for sticky
     body cells. When its row is `:focus-visible`, every sticky cell draws the top and bottom edges of the ring as
     inset shadows in `--lax-focus` at `--lax-focus-width`. The leading cell also draws the left edge.
   - `DataTable` marks the cells with `data-staff-sticky`:
     - With selection: the select cell is `lead`, and the identifier is `edge`.
     - Without selection: the identifier is `lead edge`.
     - The empty select stub for a row that cannot be selected is also `lead`.
   - The hairline (`edge`) is now part of the same shadow stack, and the ring is painted above it.
2. **The active row's ink bar disappeared under the sticky cells.** Fixed in the same utility.
   `tr[data-active] > [data-staff-sticky~="lead"]` draws `inset 2px 0 0 var(--color-staff-ink)`, the same bar the row
   draws. The row keeps its own shadow, so lists that opt out are unchanged.
   - Tests: `list-page.test.tsx` checks that the active row's select cell is `lead` and its identifier is `edge`, that
     the identifier is `lead edge` without selection, that other cells are not sticky, and that the opt-out leaves no
     `data-staff-sticky`. jsdom applies no CSS, so a new `data/sticky-cell.test.ts` checks the `theme.css` rule
     itself: the ring's top, bottom and left edges, the ink bar on the lead cell, the hairline on the edge cell, and
     the paint order.

### Should fix

3. **The pager existed twice.** Bid now uses the kit's pager, and its duplicates are deleted.
   - Removed from Bid: `ListRecordPagerModel` and `listRecordPager` in `apps/web/src/lib/admin/list-record.ts`, and
     `loadListRecordPager` in `list-record-pager.server.ts`, with their test (the kit's `list-record.test.ts` covers
     them).
   - The 8 record layouts and pages (artists, categories, event RSVPs, legal entities, lots, sales, submissions,
     venues) now import `loadListRecordPager` from `@auction/staff-ui`. The 8 detail shells import the model type from
     it too.
   - `apps/web/src/components/admin/staff/list-record-pager.tsx` is now only Bid's binding. It renders the kit's
     `ListRecordPager` with `next/link` and `router.push`. The detail shells are client components, and the kit
     component needs the app's `Link` and `navigate`.
   - Kept in Bid: `requestListQuery` (it reads Next's request headers), plus `listQueryOf` and `panelParamRedirect`.
     Those two drop Bid-specific params (`period`) and have no LAX caller yet. Moving them is left for LAX's
     1.4 PR 5, when the first LAX caller lands.
4. **The ⌘K button's name did not contain its visible text.** Fixed.
   - The visible text is now the honest copy: "Search pages…", or "Search pages and records…" when the app passes
     `search`. The accessible name is the same words without the ellipsis.
   - `staff-shell.test.tsx` asserts the name and the visible text in both cases. The e2e locators
     (`name: "Search pages and records"` in both apps' `overlay-motion` specs) still match.

### Nits

5. **Wrap width.** Fixed: the new README lines and the NAV-4 lines are rewrapped to the files' 100 columns. TBL-3
   also gains one sentence saying the sticky cells repaint the focus ring and the active bar.
6. **`csvExportChoices` was public.** Fixed: it is no longer exported from the package root. The tests import it
   from the module, and no app used it.

### Screenshots

These were taken with Playwright at 2x in `screenshots-pr1609-fixes/`. I used a temporary client route, which was
not committed, in each app: LAX Admin (`apps/shop-admin`, `next dev`) and Bid admin (`apps/web`, `next dev`). It
rendered the real `StaffShell` and a `ListPage` with 11 fixed-width columns, selection, `rowHref` and
`activeRowId`. The table was scrolled 260px sideways, and row 2 was focused by keyboard (focus on row 1, then Arrow
Down). Dark mode came from the theme cookie (`lax_staff_theme` in LAX, `lax_theme` in Bid).

- 1280px and 820px, light and dark, both apps: the first column sticks with its hairline.
  - The focused row's ring is complete: the left edge is on the select cell, and the top and bottom edges run
    unbroken across the sticky cells and the scrolled cells.
  - The active row shows its ink bar at the left edge.
  - Computed styles agree: the lead cell has `inset 2px 0 0`, `inset 0 2px 0` and `inset 0 -2px 0` in
    `rgb(24, 26, 26)` (light) or `rgb(237, 237, 235)` (dark). The edge cell has the top and bottom edges plus the
    `-1px` hairline. The active lead cell has the 2px bar.
- 375px, light and dark, both apps: the list stacks into cards, so no cells stick. The page does not scroll sideways.
  The top bar reads "Search pages…".
- No console errors.

### Checks (head `4f25e496`)

| Check | Result |
|---|---|
| staff-ui `vitest run --maxWorkers=2` | Pass: 93 files, 755 tests |
| staff-ui `tsc --noEmit` and `turbo build` | Pass |
| LAX Admin `tsc --noEmit` | Pass |
| LAX Admin `vitest run --maxWorkers=2` | Pass: 182 files, 1983 tests |
| LAX Admin `turbo run build` | Pass |
| Bid `tsc --noEmit` | Pass |
| Bid `vitest run --maxWorkers=2` (whole app) | Pass: 1574 files, 10530 tests, 10 skipped |
| Bid `turbo run build --filter=@auction/web` | Pass, 35/35 tasks |
| Biome on the whole repo | Pass. Only the 3 existing warnings in `changes-table.contrast.test.ts` |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:client-boundary`, `lint:datetime`, `lint:brand-name`, `lint:web-guardrails`, `lint:deps`, `lint:web-barrel-imports`, `lint:test-mocks`, `lint:lib-admin-boundaries`, `lint:layers`, `lint:client-copy` | All exit 0 |

The first `tsc` run in LAX Admin failed on `.next/types` that `next dev` had generated for the temporary route. After
I deleted the generated `.next`, it passed. The PR's CI on `4f25e496` had not finished when this was written.

## Final recheck

I rechecked head `4f25e496` on 2026-11-23 against findings 1 to 6. I did not change the PR branch.

**Outcome: ready to merge.**

- Both blocking findings and both should-fix findings are fixed and tested.
- The two nits are fixed.
- CI is green.
- Every check I ran myself passes.

### Findings, rechecked

| # | Finding | State at `4f25e496` | Evidence |
| --- | --- | --- | --- |
| 1 | Sticky cells hid part of the row focus ring (blocking) | Fixed | `staff-sticky-cell` in `theme.css` repaints the ring's top and bottom edges on every sticky cell, and its left edge on the `lead` cell. `list-page.test.tsx` checks the `data-staff-sticky` marking; `data/sticky-cell.test.ts` checks the CSS rule. |
| 2 | The active row's ink bar disappeared under the sticky cells (blocking) | Fixed | `tr[data-active] > [data-staff-sticky~="lead"]` draws `inset 2px 0 0 var(--color-staff-ink)`. Tested the same way. Lists that opt out keep the row's own bar. |
| 3 | The pager existed twice | Fixed | Bid's model and loader are deleted. The 8 record pages use `loadListRecordPager` from `@auction/staff-ui`. `components/admin/staff/list-record-pager.tsx` is now only the `next/link` binding. Moving `listQueryOf` and `panelParamRedirect` is deferred to 1.4 PR 5, as allowed. |
| 4 | ⌘K name did not contain its visible text | Fixed | The visible text is "Search pages…" or "Search pages and records…". The name is the same words without the ellipsis. Tested in `staff-shell.test.tsx`. |
| 5, 6 | Nits (wrap width, public `csvExportChoices`) | Fixed | Rewrapped to 100 columns. `csvExportChoices` is no longer exported from the package root. |

### Screenshots (taken by me)

I added a temporary client route, not committed and since removed, to each app:

- LAX Admin: `apps/shop-admin`, `next dev`.
- Bid admin: `apps/web`, `next dev`.

Each route rendered the kit's real `StaffShell` and a `ListPage` with:

- 11 columns at fixed widths;
- selection;
- `rowHref`;
- `activeRowId` set to row 3.

For each shot, I scrolled the table sideways where it overflowed and focused row 2 by keyboard (focus on row 1, then
Arrow Down). Dark mode came from the theme cookie: `lax_staff_theme` in LAX Admin, `lax_theme` in Bid. I took each
app in light and dark at 1280, 820 and 375px. The 820px, 375px and dark 1280px shots are in
`screenshots-pr1609-final/`, at 1x.

- **Focus ring.** In both apps and both themes, the focused row's ring is unbroken. Its left edge sits on the select
  cell, and its top and bottom edges run across the sticky select and identifier cells into the scrolled cells.
  Computed `box-shadow` on the focused row agrees:
  - `lead`: `inset 2px 0 0`, `inset 0 2px 0` and `inset 0 -2px 0`, in `rgb(24, 26, 26)` (light) or
    `rgb(237, 237, 235)` (dark);
  - `edge`: the top and bottom edges plus the `-1px` hairline.
- **Active-row ink bar.** In both apps and both themes, row 3 shows its 2px ink bar at the left edge, on top of the
  sticky select cell. The computed `box-shadow` of the active `lead` cell includes `inset 2px 0 0` in the ink colour.
- **375px.** In both apps and both themes, the list stacks into cards, so no cells stick. The page does not scroll
  sideways (`scrollWidth` ≤ viewport), and the top bar reads "Search pages…".
- **Console.** There were no console errors, except one hydration warning on the first, cold-compile load of the
  harness in LAX Admin (light, 375px). It did not repeat on any later load (3 more in LAX Admin, 6 in Bid), and it comes from the harness rather
  than the kit.
- One gap: in some shots the table was not yet scrolled when the script ran, because of a timing race in my harness.
  The ring and bar checks do not depend on the scroll position. The LAX Admin shots at 820px and the dark 1280px shots
  of both apps were scrolled 260px.

One observation outside this PR's scope: in the stacked card layout at 375px, the active row shows only the selected
overlay and no ink bar. That was already so before this PR, which does not touch the card layout.

### Checks (run by me at `4f25e496`, after building the workspace packages)

| Check | Result |
| --- | --- |
| staff-ui `vitest run --maxWorkers=2` | 93 files, 755 tests passed |
| staff-ui `tsc --noEmit`, `build`, `biome check` | pass. Biome shows the 3 warnings already on `main` |
| LAX Admin `tsc --noEmit` | pass |
| LAX Admin `vitest run --maxWorkers=2` | 182 files, 1983 tests passed |
| LAX Admin `turbo run build` | pass, 15/15 |
| Bid `tsc --noEmit` | pass |
| Bid `vitest run --maxWorkers=2` (whole app) | 1574 files, 10530 tests passed, 10 skipped |
| Bid `turbo run build --filter=@auction/web` | pass, 35/35 |
| Biome, whole repo | 17969 files, no fixes. Only the 3 warnings already on `main` |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:client-boundary`, `lint:datetime`, `lint:brand-name`, `lint:web-guardrails`, `lint:deps`, `lint:web-barrel-imports`, `lint:test-mocks`, `lint:lib-admin-boundaries`, `lint:layers`, `lint:client-copy` | all exit 0 |
| CI on `4f25e496` | green: `ci-result`, `test`, `build`, `static-checks`, `browser-gates`, `ui-chromium`, and all web, api and shop-api vitest shards pass |

## Conflict resolution

After #1614 merged (`94d7865b`, "Bid's accent in the phone drawer and every portalled layer, navy on dark, ink
dropzone"), the PR branch conflicted with `main`. I merged `origin/main` into `fix/staff-ui-list-kit-parts` with a
merge commit, `4b8ef171` (no rebase, no force push). Three files conflicted, all in `packages/staff-ui/src/shell/`.
Both sides are kept in each.

- **`command-palette.tsx`.** Both sides added a line at the top of `CommandPalette`: the PR's
  `const copy = commandSearchCopy(Boolean(search))` and #1614's `const staffLayer = useStaffLayer()`. Both are kept.
  `commandSearchCopy` and the palette's honest label, placeholder and description merged cleanly.
- **`staff-shell.tsx`.** #1614 restructured the shell: it wraps everything in `StaffProductProvider`, moves the drawer
  and palette, re-indents the whole body and drops `STAFF_LAYER`. I took #1614's version and reapplied the PR's four
  changes on top: the `commandSearchCopy` import, `const searchCopy = commandSearchCopy(Boolean(search))`, the Label in
  Name comment, and the top-bar button's `aria-label={searchCopy.label}` with visible text `{searchCopy.placeholder}`
  in place of "Search or jump to…". `git diff origin/main` on the file now shows exactly the PR's original change.
- **`staff-shell.test.tsx`.** Both sides added a third positional parameter to `renderShell`: the PR's `search` and
  #1614's `current` product. It now takes an options object, `{ search, current = product }`. The PR's ⌘K test calls
  `renderShell(path, nav, { search: async () => [] })`, and #1614's Bid drawer test calls
  `renderShell(path, nav, { current: bid })`. All the tests from both sides are kept.

`theme.css` was touched by both sides and merged cleanly: `staff-sticky-cell` sits beside #1614's accent changes.
Nothing on the branch still used `STAFF_LAYER`.

### Checks (merge commit `4b8ef171`, after building the workspace packages)

| Check | Result |
| --- | --- |
| staff-ui `vitest run --maxWorkers=2` | 96 files, 810 tests passed |
| LAX Admin `vitest run --maxWorkers=2` | 183 files, 2007 tests passed |
| Bid `vitest run --maxWorkers=2` (whole app) | 1580 of 1581 files, 10562 tests passed, 10 skipped, 1 failed: `schedule-times-section.test.tsx` "explains an empty search" timed out at 5s under load. It does not touch the shell. Rerun on its own, it passes (11/11). |
| `turbo run typecheck` for staff-ui, Bid and LAX Admin | pass, 38/38 |
| `turbo run build` for staff-ui, LAX Admin and Bid | pass: staff-ui 4/4, LAX Admin 15/15, Bid 35/35 |
| Biome on the files the merge changes against `main`, and on `packages/staff-ui` | No fixes. Only the 3 warnings already on `main` |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:client-boundary`, `lint:datetime`, `lint:brand-name`, `lint:web-guardrails`, `lint:deps`, `lint:web-barrel-imports`, `lint:test-mocks`, `lint:lib-admin-boundaries`, `lint:layers`, `lint:client-copy` | all exit 0 |

**Verdict: SHIP still holds.** The merge keeps both #1614's product accent on portalled layers and the PR's honest ⌘K
copy, sticky-cell ring and bar, and kit pager. Nothing needed fixing beyond the conflict resolution itself.
