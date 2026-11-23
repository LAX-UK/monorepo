Verdict: FIX FIRST

# Review: PR #1615, one staff colour bridge for the shared controls; LAX Admin's copy deleted (TCM-7)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.8, PR 2.
- Audit row: TCM-7.
- Head reviewed: `14e20bbe` on `fix/staff-ui-colour-bridge`, base `main` @ `a6e7e84c`.
- Reviewed independently: I ran every gate myself and took my own screenshots. Nothing on the PR branch was changed.

## Findings

1. **Blocker: the bridge's `error` and `on-error` pair fails AA in dark mode, in both admins.**
   - The mapping is `--color-error: var(--lax-danger)` with `--color-on-error: var(--lax-on-danger)`. In dark mode that is white text on #ef6a5e: **3.05:1**. Light mode is fine: white on #b42318 is 6.57:1.
   - This is a regression from main, measured in the harness:

     | App | Dark `bg-error` / `text-on-error` on main | Contrast on main | With #1615 | Contrast with #1615 |
     |---|---|---|---|---|
     | LAX Admin | #f6a49c / #111313 | 9.51:1 | #ef6a5e / #ffffff | 3.05:1 |
     | Bid admin | #ffb4ab / #690005 | passes AA | #ef6a5e / #ffffff | 3.05:1 |

   - Who reads the pair:
     - `@auction/ui` `Button` `variant="destructive"` (`bg-error text-on-error`), on any staff surface.
     - Bid's `impersonation-banner.tsx` (`bg-error … text-on-error`). Today it renders outside `StaffShell`, so the bridge doesn't reach it yet. Plan PR 1.8.6 moves it into the shell's banner slot on staff tokens, and it would then ship at 3.05:1.
   - Fix (one line): `--color-on-error: var(--lax-on-ink)`, in both lists. That gives 6.57:1 in light and 6.12:1 in dark, and matches the existing `--color-on-success: var(--lax-on-ink)`.
   - Mapping `--color-error` to `--lax-danger-solid` instead is not an option: `text-error` on the surface would then drop to 3.27:1 in dark.
   - Please add a token test that checks each fill/on pair (`primary`, `error`, `success`) for at least 4.5:1 in both themes, so the bridge can't drift below AA again.

2. **TCM-7 is fixed for every kit layer. A bare portalled control in Bid admin still draws Bid's palette (not blocking; the PR overstates this).** In LAX Admin the bridge sits on `<body>`, so everything matches. In Bid admin it reaches only elements under a `[data-staff-ui]` node. That covers the shell and every kit portal that spreads `STAFF_LAYER` or `useStaffLayer()`: `EnumSelect`, `EntityPicker`, `DateInput`, `DateRangeFilter`, `ViewsMenu`, `CommandMenu`, `StaffDialog` and the others.
   - A bare `@auction/ui` `SelectContent`, `PopoverContent` or `DropdownMenuContent` portalled to `<body>` by Bid admin code still draws Bid's public palette.
   - Measured in Bid dark, with a bare `Select`:
     - trigger: #181a1a with text #ededeb (LAX)
     - its own listbox: #0f1111 with text #f2f1df (Bid public)
   - On main the two matched, so this is a new mismatch within one control.
   - I found no such call site under the staff shell today: `app/admin`, `components/admin` and `components/shell` import only LAX or kit layers. That makes it latent.
   - The PR body's claim that "a Select, Popover, Input or Alert in Bid admin draws exactly what it draws in LAX Admin" holds only for marked layers.
   - Suggestions:
     - Say this in the bridge comment: app-owned portals must spread `useStaffLayer()`, which #1614 exports.
     - Optionally, add a guardrail against bare `@auction/ui/components/{select,popover,dropdown-menu}` imports under `app/admin` and `components/admin`.

3. **Bid's public palette is unchanged (verified).** I compiled Bid web's real `globals.css` with `@tailwindcss/postcss`, on main and on this PR.
   - `:root, :host` has 251 `--color-*` declarations in both, with no value differences.
   - The only addition is the 39-name `[data-staff-ui]` block. Bid's later `@theme` wins over the `@theme reference` block.
   - In LAX Admin, `:root` loses the 29 deleted colours, and utilities compile to `var(--color-surface, var(--lax-surface))`, as the PR describes.
   - `next build` for `apps/shop-admin` passes.

4. **The visible change matches the plan's TCM-7 risk note. Every other pair I measured is AA.**
   - Bid admin dark:
     - input: #0f1111 / #f2f1df → #181a1a / #ededeb
     - container box: #333534 → #141616
     - muted text: #c9c5bc → #a4a7a7, which is 7.49:1 on #141616
   - LAX Admin light:
     - body text: #1c170d → #181a1a
     - muted text: #474747 → #5b5e5e, which is 5.9:1 on #f3f3f2
     - container: #eeeeee → #f3f3f2
   - Primary (ink with on-ink) and success (#1b6b2f with white is 6.58:1; #86d59a with #111313 is 10.65:1) pass in both themes. So does `text-error` on the surface (5.74:1 in dark).
   - The colour rule holds: `link`, `primary` and `ring` are ink, not navy, inside staff UI. No new colour is introduced; every value is a `var(--lax-*)`.

5. **Out of scope, for a later PR: `--color-secondary` is not bridged.**
   - The only staff code that reads it is `components/admin/catalog/catalog-breadcrumbs.tsx` (`text-secondary`, Bid's navy).
   - `CatalogBreadcrumbs` is exported from `components/admin/catalog/index.ts` but rendered nowhere, so nothing shows today.
   - Delete it in the dead-code PR (1.9.1), or add `secondary` and `on-secondary` to the bridge before anything renders it.

6. **LAX Admin's `<body data-staff-ui="">` is the right call. It's in `layout.tsx` and `global-error.tsx`.**
   - The sign-in and root error pages now get the bridge, and the kit's base styles: the same Outfit stack, the 1.75 icon stroke and the staff motion timings.
   - In the harness, the "outside the shell" page renders with LAX values in both themes and has no horizontal scroll at 375px.
   - Worth the glance on test that the PR already lists.

7. **Design is SOLID and clean, with two nits.**
   - The kit now owns the staff palette, and apps keep only their public palettes. That is the right direction of dependency.
   - The duplicated 39-name list is forced by Tailwind (`@theme reference` cannot also scope a selector), and the token test keeps the two copies identical.
   - Nit: `block("[data-staff-ui]")` takes the first `[data-staff-ui] {` in `theme.css`. A second one, for the base styles, follows about 45 lines later. If someone reorders the file, the test fails loudly rather than passing wrongly, but a marker comment would make it robust.
   - Nit: the deleted LAX Admin copy mapped `--color-input-border` to `--color-staff-control-border`. The bridge maps it to `--lax-control-edge`. Both resolve to the same value, #8a8d8d / #6e7272, so this is fine.

8. **Gates I ran on the PR head all pass.** The first biome run failed only on my own untracked harness file; the re-run without it passed.
   - `packages/staff-ui` `vitest run --maxWorkers=2`: 88 files, 737 tests.
   - `tsc --noEmit` and `build` for staff-ui.
   - `biome check` for staff-ui and shop-admin.
   - `packages/branding` vitest: 351 tests.
   - `verify-status-pill-contrast`.
   - `apps/shop-admin`: tsc, vitest (182 files, 1985 tests), and `next build`.
   - `apps/web`: tsc, and admin vitest (448 files, 3267 tests).
   - Lints: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime` and `lint:brand-name`.

9. **Screenshots.**
   - Setup: Playwright against a Vite harness rendering the real `StaffShell` and the shared `@auction/ui` controls (`Input`, `Select` open, `Checkbox`, `Alert` default and destructive, a `surface-container` box, error and primary fills, a link), plus a LAX "outside the shell" page. Each is compiled with the app's real `globals.css`.
   - Coverage, for main, this PR, #1614 and the two merged: Bid admin and LAX Admin × light and dark × 1280 and 375px.
   - Results:
     - no horizontal scroll at 375px
     - no console errors apart from the harness favicon 404
     - the error-fill and Select-listbox findings above are visible in Bid dark
   - Screenshots are not committed (scratch only).

10. **#1614 and #1615 do not conflict. Merge #1614 first.**
    - Both touch `packages/staff-ui/src/theme.css`, in adjacent hunks:
      - #1614 rewrites the `[data-staff-product="bid"]` block.
      - this PR inserts the bridge after it.
    - Git auto-merges them with no conflict.
    - On the merged tree, staff-ui has 89 files and 744 tests passing, and tsc passes. The harness shows the navy drawer bar and the LAX controls together.
    - `next build` for `apps/web` (Bid) passes on the merged tree.
    - Merge #1614 first: it is ready, and this PR needs finding 1 fixed. Then rebase this PR onto it.

## Fixes after review

Pushed to `fix/staff-ui-colour-bridge` as `ddaa24f1`, on top of `14e20bbe`. No rebase and no force push.

**#1614 merged during this run, so `origin/main` was merged into the branch as `dc2c4a8d`.**
- The merge had no conflicts.
- Gates re-run on the merged tree, all passing:
  - staff-ui: vitest (91 files, 788 tests), `tsc --noEmit` and `build`.
  - shop-admin: tsc, vitest (183 files, 2007 tests) and `next build`.
  - web: tsc, and admin vitest (448 files, 3267 tests).
  - The guardrail lints.
- Contrast on the merged tree is the same as in the table below.
- `useStaffLayer()`, which the bridge comment names, now exists on the branch.

1. **Blocker 1 is fixed.**
   - `--color-on-error` is now `var(--lax-on-ink)` in both lists, as suggested. `--color-error` stays `var(--lax-danger)`, so `text-error` on the surface is unchanged.
   - Both values come from the shared LAX palette. There is no new colour and no visual redesign: the label is the same ink that `on-success` and `on-primary` already use.
   - Measured in Chromium (computed colours, each app compiled from its real `globals.css`), the same in LAX Admin and Bid admin:

     | Pair | Light | Dark |
     |---|---|---|
     | `bg-error` / `text-on-error` | 6.57:1 (#ffffff on #b42318) | **6.12:1** (#111313 on #ef6a5e), was 3.05:1 |
     | `bg-primary` / `text-on-primary` | 17.48:1 | 15.90:1 |
     | `bg-success` / `text-on-success` | 6.58:1 | 10.65:1 |
     | `text-error` on the surface | 6.57:1 | 5.74:1 |
     | muted text on `surface-container` | 5.90:1 | 7.49:1 |

   - New token tests:
     - Each fill and `on-` pair (`primary`, `error`, `success`) is at least 4.5:1 in light and in dark, resolved through `lax-system.css`.
     - `text-error` on the surface is AA in both themes.
     - Checked against the old mapping: with `--lax-on-danger` the error pair test fails, and with `--lax-on-ink` it passes.
2. **Finding 2: the PR body is corrected, and the bridge comment says the same.** The body now says exactly what the bridge reaches:
   - **LAX Admin:** everything, through `<body data-staff-ui>`.
   - **Bid admin:** only `[data-staff-ui]` subtrees. That is the shell and every kit layer that spreads the staff layer props, named one by one.
   - **Not reached in Bid admin:** a bare `@auction/ui` `SelectContent`, `PopoverContent` or `DropdownMenuContent` portalled to `<body>` by Bid admin code keeps Bid's public palette. This is latent, because there is no such call site today.

   The `theme.css` comment adds that app-owned portals must spread `useStaffLayer()`, which #1614 exports. The optional guardrail lint was not added.
3. **Finding 7, first nit, is fixed.** A marker comment, `/* staff-colour-bridge: … */`, sits right above the scoped `[data-staff-ui]` block.
   - `block()` now finds the selector after that marker, so it no longer takes the first `[data-staff-ui] {` in the file.
   - A test checks that the block starts on the line right after the marker.
   - The second nit (`input-border`) needed no change: both mappings resolve to the same value.
4. **Gates on `ddaa24f1`. All passed.**
   - `packages/staff-ui`:
     - `vitest run --maxWorkers=2`: 88 files, 742 tests.
     - `tsc --noEmit` and `build`.
   - `biome check` for staff-ui and shop-admin. The only warnings are 3 that already exist in `changes-table.contrast.test.ts`.
   - `apps/shop-admin`:
     - `tsc --noEmit`
     - `vitest run --maxWorkers=2`: 182 files, 1985 tests.
     - `next build`
   - `apps/web`:
     - `tsc --noEmit`
     - admin `vitest run --maxWorkers=2`: 448 files, 3267 tests.
   - Lints: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime` and `lint:brand-name`.
5. **Screenshots (scratch only, not committed).**
   - Setup: Playwright against a page that renders the shared controls with each app's compiled CSS, Bid admin as a `[data-staff-ui]` subtree and LAX Admin with `<body data-staff-ui>`.
   - Coverage: light and dark, 1280px and 375px, before and after the fix.
   - Results:
     - the dark destructive fill now has the ink label
     - no horizontal scroll at 375px
     - no console errors

## Final recheck
Verdict: SHIP

Head rechecked: `dc2c4a8d` on `fix/staff-ui-colour-bridge`. That is `ddaa24f1` with `main` (`94d7865b`, which includes #1614) merged in. I built the same merge myself, and `git diff` shows the tree is identical to `dc2c4a8d`. Every result below is on that tree. Nothing on the PR branch was changed.

1. **The dark-mode AA blocker is fixed in both admins.** `--color-on-error` is `var(--lax-on-ink)` in both bridge lists, and `--color-error` is still `var(--lax-danger)`.
   - I measured it myself in Chromium with computed colours. Each app's real `globals.css` was compiled from the merged tree with `@tailwindcss/postcss`. Bid admin rendered as a `[data-staff-ui]` subtree, and LAX Admin with `<body data-staff-ui>`.
   - Both admins gave identical values, at 1280px and at 375px:

     | Pair | Light | Dark |
     |---|---|---|
     | `bg-error` / `text-on-error` | #ffffff on #b42318, 6.57:1 | #111313 on #ef6a5e, **6.12:1** (was 3.05:1) |
     | `bg-primary` / `text-on-primary` | 17.48:1 | 15.90:1 |
     | `bg-success` / `text-on-success` | 6.58:1 | 10.65:1 |
     | `text-error` on the surface | 6.57:1 | 5.74:1 |
     | muted text on `surface-container` | 5.90:1 | 7.49:1 |

   - The new test catches the old mapping. I put `--lax-on-danger` back for a moment, and `tokens.test.ts` failed on "--color-error with --color-on-error is AA (4.5:1) in light and dark". I then restored the PR's value, and it passes.
2. **The PR body is corrected.**
   - It states the bridge's reach precisely:
     - LAX Admin: everything.
     - Bid admin: `[data-staff-ui]` subtrees only, with the kit layers named.
     - A bare app-owned `@auction/ui` portal in Bid admin is not reached. That gap is latent, because no such call site exists.
   - It records the #1614 merge, and its contrast table matches my measurements.
   - The `theme.css` comment says the same, and adds that app-owned portals must spread `useStaffLayer()`, which now exists on the branch.
3. **The nits are done.**
   - The `/* staff-colour-bridge: … */` marker sits above the scoped block. The test finds the block by the marker and checks that it starts on the next line.
   - The `input-border` nit needed no change.
   - The optional guardrail lint from finding 2 was not added. That is acceptable: it was optional, and it fits with plan PR 1.8.6.
4. **Gates I ran on the merged tree all pass.**
   - `packages/staff-ui`:
     - `vitest run --maxWorkers=2`: 91 files, 788 tests.
     - `tsc --noEmit` and `build`.
     - `biome check src`: 3 warnings, all of which already exist.
   - `apps/shop-admin`:
     - `tsc --noEmit`
     - `vitest run --maxWorkers=2`: 183 files, 2007 tests.
   - Lints: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime` and `lint:brand-name`.
   - I did not run `next build` again: CI's `build` job covers it, and I ran it locally in the first review.
5. **CI.**
   - On `ddaa24f1`, all 38 checks finished: 35 passed, including `browser-gates`, and 3 were skipped by path filters.
   - On `dc2c4a8d`, `ci-result`, `build`, `static-checks`, `ui-chromium`, web vitest 1–8, the api and shop-api shards and the role contracts all pass.
   - `browser-gates` was still running when I wrote this. It ran for over an hour, against about 30 minutes on the previous head. The PR's own diff is unchanged from `ddaa24f1`, where it passed, but confirm it is green before merging.
6. **Screenshots.**
   - Bid admin and LAX Admin, each in light and dark, at 1280px and 375px. They are kept in scratch and not committed.
   - In dark mode, the destructive fill has the ink label.
   - The destructive alert, input, container box and link render the same in both admins.
   - No horizontal scroll at 375px and no console errors.
