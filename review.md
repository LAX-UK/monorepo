Verdict: SHIP

# Review: PR #1614, Bid's accent in the phone drawer and every portalled layer, navy on dark, ink dropzone

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.8, PR 1.
- Audit rows: STF-34 †, TCM-9, STF-35.
- Head reviewed: `f640b8e7` on `fix/staff-ui-product-accent-layers`, base `main` @ `a6e7e84c`.
- Reviewed independently: I ran every gate myself and took my own screenshots. Nothing on the PR branch was changed.

## Findings

1. **Scope matches the plan PR exactly. No blocker.** The diff does the three things plan PR 1 names and nothing else. It is kit only, plus a README line and the staff design standard's dark-mode check.
   - STF-34: `data-staff-product` now reaches the drawer and every former `STAFF_LAYER` portal.
   - TCM-9: navy on dark comes from `--brand-midnight-on-dark`.
   - STF-35: the dropzone uses ink.

   There is no new visual design: navy (#091f5b) and its dark value (#a5b7e9) both come from `brand-primitives.css`. The colour rule holds:
   - Navy appears only on Bid's tile and active-nav bar.
   - LAX Admin stays ink.
   - The dropzone no longer uses the accent.

2. **STF-34 is fixed. Measured in the real `StaffShell` at 375px, drawer open, with each app's compiled `globals.css`:**

   | Tool | Theme | main: drawer bar / tile | #1614: drawer bar / tile |
   |---|---|---|---|
   | Bid admin | light | #181a1a (ink) / #091f5b | **#091f5b** / #091f5b |
   | Bid admin | dark | #ededeb (ink) / #ededeb | **#a5b7e9** / **#a5b7e9** |
   | LAX Admin | light | #181a1a / #181a1a | #181a1a / #181a1a (unchanged) |
   | LAX Admin | dark | #ededeb / #ededeb | #ededeb / #ededeb (unchanged) |

   - The drawer carries `data-staff-ui=""` and `data-staff-product="bid"` (or `"lax-admin"`).
   - A real `StaffDialog` portalled to `<body>` resolves `--color-staff-accent` to `light-dark(#091f5b, #a5b7e9)` in Bid. On main it fell back to ink.
   - The † check (a Bid staff member on a real phone on test) is still owed, as the PR says.

3. **TCM-9 contrast is AA in both themes.**
   - Dark tile: #a5b7e9 behind `on-ink` #111313 gives 9.37:1.
   - Dark active-nav bar: #a5b7e9 on the drawer and sidebar surface #141616 gives 9.13:1. The non-text minimum is 3:1.
   - Light bar: #091f5b on #f3f3f2 gives 13.9:1.
   - Light tile: navy with white text, unchanged.

4. **STF-35 is fixed.**
   - With a file held over the dropzone in Bid light, the edge is #181a1a with a 7% ink tint. On main it was navy #091f5b.
   - In dark it is #ededeb with a 7% tint in both tools. On main dark was already ink, because the accent fell back.
   - The icon uses `text-staff-fg`.

5. **The PR says "every layer"; some kit layers are not covered (docs nit, no visible defect).** The README and the PR say `data-staff-product` reaches "every layer the kit portals (menus, dialogs, sheets, tooltips)". It reaches every layer that used `STAFF_LAYER`. These portalled kit layers carry neither `data-staff-ui` nor `data-staff-product`, as on main:
   - The LAX-system menus behind `StaffMenuContent`: account, overflow, columns, sort, display and CSV export.
   - `StaffTooltip`.
   - `StaffToaster`.

   None of them draws the accent today. The product switcher's tile sets its own attribute, so nothing looks wrong. But the next layer to use `bg-staff-accent` there would silently fall back to ink. Suggestions:
   - Reword the README line to "every layer that spreads `useStaffLayer()`", or
   - in a follow-up, spread `useStaffLayer()` in `StaffMenuContent`, `StaffTooltip` and `StaffToaster`. That also gives them the kit's base styles (icon stroke, staff font).

6. **Design is SOLID and clean.**
   - `staffProductAccent()` is now the one tool→accent mapping. It replaces two inline ternaries (the shell and `ProductMark`).
   - A context is the right way to carry the product across the portal boundary.
   - The hook is memoised and returns only `data-staff-ui` outside a shell, so tests and previews behave as before.
   - The drawer sets the two attributes inline rather than through the hook. That is correct: the shell renders the provider itself, so the hook cannot see it there.
   - Removing the unexported `STAFF_LAYER` is safe. Nothing in the repo references it any more.
   - Most of the 281-line `staff-shell.tsx` diff is re-indentation from the new provider wrapper. With `-w`, the real change is about 12 lines.

7. **Tests are adequate. One nit.** The new tests cover the hook inside and outside a provider, a real portalled `StaffDialog`, the accent mapping, both drawers, and the dropzone. The nit: the dropzone test checks class strings after `fireEvent.dragOver`, but not that `data-dragging` was actually set. Asserting `zone` has `data-dragging` would make it test the behaviour rather than the class list.

8. **Gates I ran on the PR head all pass.**
   - `packages/staff-ui` `vitest run --maxWorkers=2`: 89 files, 741 tests.
   - `tsc --noEmit` and `build` for staff-ui.
   - `biome check` for staff-ui and shop-admin.
   - `packages/branding` vitest: 351 tests.
   - `apps/shop-admin`: tsc, and vitest (182 files, 1985 tests).
   - `apps/web`: tsc, and admin vitest (`src/components/admin src/app/admin src/lib/admin`, 448 files, 3267 tests).
   - Lints: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime`, `lint:brand-name`, and `verify-status-pill-contrast`.

9. **Screenshots and no regressions.**
   - Setup: Playwright against a Vite harness rendering the real `StaffShell`, `StaffDialog`, `FileDropzone` and `AccountMenu`, compiled with each app's real `globals.css`: Bid web's for Bid admin, LAX Admin's own. Fonts fall back, because `next/font` is not loaded.
   - Coverage, for main, this PR, #1615 and the two merged: Bid admin and LAX Admin × light and dark × 1280 and 375px. States: shell, drawer open, dialog open, dropzone held over, Select open.
   - Results: no horizontal scroll at 375px in any state, and no console errors apart from the harness favicon 404.
   - LAX Admin is pixel-equivalent to main except the dropzone tint, which was already ink in LAX.
   - Bid admin changes only the drawer bar, the dark tile and bar, and the dropzone edge, as intended.
   - The screenshots are not committed (scratch only).

10. **#1614 and #1615 do not conflict. Merge #1614 first.**
    - Both PRs touch `packages/staff-ui/src/theme.css`, in adjacent hunks:
      - #1614 rewrites the `[data-staff-product="bid"]` block.
      - #1615 inserts the colour bridge right after it.
    - `git merge-tree` and a real merge both auto-merge with no conflicts.
    - On the merged tree, staff-ui has 89 files and 744 tests passing, and tsc passes. Both effects show together in the harness.
    - `next build` for `apps/web` (Bid) passes on the merged tree.
    - Merge #1614 first:
      - It is ready now.
      - It is kit only and low risk.
      - #1615 needs one contrast fix first (see its review).
      - #1615 should be rebased afterwards, so its bridge comment sits under the corrected accent comment.
