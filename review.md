Verdict: FIX FIRST

# Review of #1662: feat(ui): a 44px dialog close, and wide tables a keyboard can scroll (CSW-70, CSW-84)

Reviewed at `fa36f048` against `main` at `1edf444b` (re-checked: still applies cleanly on `2167ab99`). Independent review. The PR branch was not changed.

## Plan and audit match

- Plan: group 8, PR 2, "`@auction/ui`: dialog close at 44px (CSW-70). The table wrapper is focusable, and Bid's table copy is deleted (CSW-84)." Wave 5 kit PR. This matches.
- CSW-70: the default `DialogContent` close is now `size-11`, with the 16px icon centred where it always sat. I measured the icon centre at 25px from the right and top edges both before and after, so it doesn't move.
- CSW-84:
  - The kit `Table` wrapper is `tabIndex=0`. It becomes a `<section>` region named by its `TableCaption` (or the table's `aria-label`), and stays an unnamed `div` otherwise.
  - The legal policy tables in `legal-policy-page.tsx` get the same treatment, with a focus outline in `legal.css`.
  - Bid's copy, `apps/web/src/components/ui/table.tsx`, is deleted. Nothing imported it (checked, and `apps/web` `tsc` passes).

## Reach of the shared change

- `Dialog` (`@auction/ui`) is used by:
  - Account, including passkeys and sale request. Sale request keeps its own local `size-11` patch through `closeClassName`.
  - Bid step-up and others.
  - Shop's artwork viewer, which overrides the close through `shop-viewer__close`.
  - Staff palette and marketing drawers hide it (`closeClassName="hidden"`), so they're unaffected.
- `Table` (`@auction/ui`) is used by five Account tables, all with a `TableCaption`, so each becomes a named region. `DataTable` passes `scrollContainer={false}`, so it's unaffected. `TableSkeleton` has no users.

## Visual check (done myself)

- I rendered the real `Dialog` and `Table` from `main` and from this branch with Account's compiled CSS, in light and dark, at 375px and 1280px.
- Table: the wrapper is `SECTION tabindex=0 aria-labelledby=<caption id>`. It scrolls 640px of table in 343px. The 2px radius on the wrapper doesn't clip anything visible.
- Dialog close: 16×16 → 44×44, icon in the same place, opacity and colour unchanged.

## Must fix

1. **An unintended visible change on every dialog opened with a mouse or touch.**
   - Radix moves focus to the first focusable element when a dialog opens. That's the close button.
   - The close button's ring uses `focus:` (not `focus-visible:`): `focus:ring-2 focus:ring-primary focus:ring-offset-2`.
   - On `main` that drew a small ring around the 16px icon. Now it draws a **44px ringed square jammed into the dialog's top-right corner** (2px from the edges, plus the 2px offset) as soon as any dialog opens. I captured this in light and dark at 375px.
   - Fix: change the three `focus:` utilities to `focus-visible:`, and use the kit's `FOCUS_RING` / `ring-ring` like the shared `Button`. Keyboard users keep the ring, and pointer users don't see a box appear. Add a unit assertion that the class list has no bare `focus:ring`.
2. **The title runs under the 44px target.**
   - At 375px, "Remove this passkey from your LAX Account?" ends 25px from the dialog's right edge, and the close box now starts 46px from it, so the title's last word sits inside the button.
   - This also happened with the 16px icon, but the bigger box and ring make it visible.
   - Fix: add right padding to `DialogHeader` (`pr-10` or `pr-12`), or reserve the corner in `DialogContent` when the close is shown.

## Should fix (non-blocking)

- `TableCaption` sets `id={captionId}` before `{...props}`. A caller that passes its own `id` breaks the `aria-labelledby` link and leaves an unnamed region. Put the context id last, or merge them and prefer the caller's id in the `aria-labelledby`.
- Account's local `size-11 top-3 right-3` patch on `sale-request-dialog.client.tsx:133` is now redundant, and it puts that dialog's close 10px off the shared position. Remove it here or in the Account adoption PR.
- Every kit `Table` adds a tab stop even when nothing overflows, for example Account tables on desktop. The plan asks for `tabIndex=0`, so this is acceptable. A follow-up could set it only when `scrollWidth > clientWidth`, using a `ResizeObserver`.

## Accessibility

- With a caption, the table region has an accessible name. Without one, no anonymous region landmark is created. That's good.
- The keyboard can scroll sideways in Safari and Chromium.
- Legal tables: the region is named by the caption, with a visible `:focus-visible` outline.

## Tests and gates run

- `packages/ui`: `vitest --maxWorkers=2` passes. `tsc` passes.
- `packages/marketing-ui`: `vitest` and `tsc` pass.
- `apps/web`: `tsc` passes after the delete.
- `apps/account`: full `vitest --maxWorkers=2` passes.
- `apps/web` `vitest --maxWorkers=2` on the dialog and table users (`src/components/auth`, `src/components/ui`, `src/components/legal-entity`, `src/app/(marketing)`): 249 tests pass.
- `apps/art` `next build` passes. It uses the legal policy page.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:test-mocks` and `lint:deps`. All pass.

## Conflicts and merge order

There are no textual conflicts with the other six PRs. #1661 and #1663 also touch `apps/web`, but not the same files. Merge after the fixes. It's independent of #1658.

## Wave 4/5 set: conflicts and merge order (#1657–#1663)

- **Textual conflicts:** none. Every pair of the seven branches merges cleanly with `git merge-tree`, and each applies cleanly on `main` `1edf444b`.
- **Shared files:** #1657 and #1661 both add `axe-core` and edit `pnpm-lock.yaml`. They merge cleanly today. If the lockfile drifts, regenerate it with `pnpm install` rather than hand-merging.
- **Semantic overlap:**
  - #1658 changes the untyped button in `recommendation-watchlist-button.tsx`, which #1663 renames. Its own classes win, so the two don't interact.
  - #1662 and #1659 both touch `@auction/ui`, but in different components.
- **Suggested order:**
  1. #1659 (SHIP);
  2. #1660 (after its two fixes);
  3. #1658 (after its fixes, as group 7's kit PR);
  4. #1662 (after its fixes);
  5. #1661 (SHIP);
  6. #1657 (after its fix);
  7. #1663 (after its fixes, with the e2e updates in the same PR).

  Kit PRs go first, then adoption. Within the wave, any order is safe.

## Screenshots

In `review-shots/`: before (`main`) and after (this PR), light and dark, 375px and 1280px. Files starting `touch-` were captured with touch emulation.
