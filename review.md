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
