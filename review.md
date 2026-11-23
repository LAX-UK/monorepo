Verdict: FIX FIRST

# Review: PR #1619, Bid admin sale cover shows view-only staff its values, not greyed controls (STF-69)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.7, PR 2 ("Bid admin: the sale cover tab hides its actions for view-only staff (STF-69)").
- Audit row: STF-69 (`docs/design/ux-audit-2026-11-18/staff-admins.md:114`). The kit part (`StaffButton edits`) is plan PR 1.7.1, already on main.
- Head reviewed: `e5f8740b` on `fix/bid-admin-sale-cover-read-only`. Its parent is `58fb1d22` (#1611). Base is `main` @ `94d7865b`, which is two commits ahead (#1589, #1614). Neither touches the changed files, and `git merge-tree` merges cleanly.
- Reviewed independently: I ran the gates and took my own screenshots. Nothing on the PR branch was changed and nothing was posted.

## Findings

1. **Blocker: a legacy slot tells view-only staff "No picture yet" right under a notice saying the slot still shows a picture.**
   - Where: `cover-slot-panel.tsx:99-106`. When `!draft && saved?.source === "legacy"`, the info Notice says "This slot still shows a picture from the old cover list … Until then the old picture is used as it is." The new line 106 (`showUpload && !canEdit`) then prints "No picture yet".
   - What the screen shows: the slot tab says "Picture from the old cover list" and all three previews show that picture, but the panel says "No picture yet" (`pr1619-shots/viewonly-legacy-light-1280.png`).
   - This line is new in this PR. Before, view-only staff saw a greyed dropzone here, which was wrong too, but it didn't say anything false.
   - The Notice body also tells view-only staff to "Choose a picture here", which they can't do.
   - Fix (small):
     - Gate line 106 on `saved?.source !== "legacy"`. For a legacy slot, the Notice title already says what is shown.
     - Give the Notice a read-only body (for example, only "Until then the old picture is used as it is."), or drop the body when `!canEdit`.
     - Add a test: a legacy slot with `canEdit: false` must not say "No picture yet".

2. **Verified: edits are still blocked on the server, and the read path shows nothing new.**
   - Page: `app/admin/(platform)/sales/[id]/(detail)/cover/page.tsx` loads with `SALE_CATALOG_READ_ACCESS` and works out `canEdit` from `SALES_ACCESS` (`auction.manage`, `platform.admin.full`). This PR doesn't change that file.
   - Server action: `lib/actions/admin-sale-cover.ts:45` calls `denyUnlessAdminCapability(SALES_ACCESS)` before any write.
   - API: every write in `apps/api/src/routes/admin/sale-cover.routes.ts` (lines 63, 78, 92, 106, 124) is behind `requireSalesAccess`. Reads use `requireSalesRead`.
   - View-only staff see the same values the old disabled inputs already held: alt, subtitle, deadline, tone, side and featured lots. The PR adds no new data to the page.
   - With no access at all, `requireAdminCapability` turns the viewer away before the loader runs, as before.
   - Editor path: in the harness with `canEdit` on, every control is present and enabled: dropzone, "Use a lot photo", "Upload instead", "Remove", calendar, Save and Discard. The PR's only editor-side change is dropping `!canEdit ||` from props that are already inside `canEdit` branches.

3. **Verified: the PR uses the kit's read-only path and matches the plan and audit row.**
   - The three summary actions are `StaffButton … edits` (`cover-slot-panel.tsx:206-224`), and the tab is wrapped in `StaffReadOnly` (`sale-cover-tab.tsx:89`). That is exactly the PRM-3 kit wording.
   - Alt text, Subtitle and Consignment deadline lose `disabled={!canEdit}` (`cover-slot-panel.tsx:233-237`, `home-controls.tsx:79-84, 97-100`). The kit `TextInput` and `DateInput` then render `readOnly` with `data-readonly`, and `DateInput` drops its calendar button.
   - The pin checkbox no longer takes `!canEdit` (`home-controls.tsx:53`). `StaffCheckbox` draws its static "Yes"/"No" mark in a read-only view.
   - Every line the audit row names (115, 121, 145, 173, 226-243; `home-controls.tsx` 83, 100) is covered except 145 and 173 (see 7 and 8). No new visual design, no new component, no kit change.
   - Parity with LAX Admin's home cover (`home-cover-section.client.tsx`): actions are hidden and values are shown. LAX shows alt as a paragraph, and its empty state is a muted dashed box with a sentence. Bid uses read-only kit fields. Both follow PRM-3 ("`KeyValueList` (or read-only fields)").

4. **Not blocking: long values are cut off in the single-line read-only fields, worst for Alt text on a phone.**
   - Measured as visible width over full text width (`clientWidth / scrollWidth`), with a 230-character alt and a 145-character subtitle (`viewonly-long-*`):

     | Field | 1280px | 375px |
     |---|---|---|
     | Alt text | 708 / 1612px (44%) | 283 / 1612px (18%) |
     | Subtitle | 380 / 943px (40%) | 283 / 943px (30%) |
     | Default fixture alt (45 chars) | fits | 283 / 302px |

   - The text can be focused, selected and copied (`readonly`, not `disabled`), so PRM-3's check passes. But it can't be read at a glance, and alt allows 300 characters.
   - LAX shows alt as wrapped text.
   - Suggestion: use the kit `Textarea` for Alt text. It wraps and has `resize-none` when read-only, and it helps editors too. Or accept this as kit behaviour and note it.

5. **Not blocking: empty values in read-only show as blank boxes, not the kit's empty convention.**
   - An empty Subtitle, Consignment deadline or Alt text in read-only is an empty bordered box. The kit hides the placeholder (`placeholder:opacity-0`, `packages/ui/src/lax/input.tsx:52`). See `viewonly-empty-*` and `viewonly-emptyvals-*`.
   - The kit's convention elsewhere is `EmptyValue`: a muted em dash read as "None" (`packages/staff-ui/src/data/cells.tsx:22`). A screen reader announces these fields as "Subtitle, read only, blank".
   - This is kit-level, since `TextInput` read-only has no empty rendering, so it isn't this PR's to fix. Worth a kit follow-up under 1.7.
   - Related, and also older than this PR: an empty alt still shows the red error "Describe the picture for screen readers." to view-only staff, with `aria-invalid` (`cover-slot-panel.tsx:231`, `viewonly-emptyvals-dark-1280.png`). It reads as an instruction they can't act on. Consider `error={canEdit ? altError : null}`.

6. **Nit: "No picture yet" is drawn at full contrast, but the other empties are muted.**
   - `ChosenValue` (`cover-slot-panel.tsx:53-55`) is `text-staff-fg`. That suits a chosen value, not an absence.
   - The same words in the preview (`cover-previews.tsx:181`) are `text-staff-muted`, and the kit's empty value is `text-staff-subtle`.
   - The slot tab above it says "Not set yet", so the view uses two wordings for one state.
   - Suggestion: use a muted paragraph, or `EmptyValue` with the sentence as its accessible text.

7. **Nit: leftover `disabled={!canEdit}` that can never be true.**
   - `cover-slot-panel.tsx:175` (`ZoomStepper disabled={!canEdit}`) sits inside `zoomed === "detail" && canEdit`. The audit cites this line; the PR leaves it.
   - Same for `FocalKeepEditor disabled={!canEdit}` (`:147`), which is correct: read-only there means no hint and no buttons, and the picture group is not focusable.
   - Deleting the dead prop on 175 finishes the cleanup the PR describes.

8. **Not blocking: the panel mixes the `canEdit` prop with the read-only context.**
   - The summary buttons hide through `edits`/`StaffReadOnly`. The upload block (`:106-108`), zoom (`:156, :170`) and tone/side (`:247, :252`) still branch on the `canEdit` prop.
   - Both read the same value today, so nothing is wrong. Moving them all to `useStaffReadOnly`, or to `edits` where they are buttons, would give one source of truth. Plan PR 1.7.5 (`requires`/`Permitted`) is the natural place.

9. **Verified: the tests are good, with one gap.**
   - The two new tests (`sale-cover-tab.test.tsx:492-509`) cover:
     - no "Use a lot photo", "Upload instead" or "Remove" in read-only
     - Subtitle and Alt are `readonly`, not `disabled`, and keep their values
     - no calendar button
     - an empty slot says "No picture yet" with no upload
   - Mutation check: I put `cover-slot-panel.tsx` and `home-controls.tsx` back to the base versions and kept the new tests. Both new tests fail (2 failed, 28 passed), so they guard the change.
   - Gap: no test asserts that editors still see "Upload instead" and "Remove". Only "Use a lot photo" on an empty slot is checked (`:113`). A one-line editor assertion would catch a wrong `edits` or context change.

10. **Out of scope, noted for plan 1.7:**
    - The sale detail header shows no `ViewOnlyBadge` for view-only staff. PRM-3 asks for "View only" in the header.
    - In read-only, `ChoiceRow`'s `<label htmlFor>` points at `StaffCheckbox`'s `<span role="img">`, which can't be labelled. The "No" mark isn't named by "Pin to the home hero". This is kit code.
    - The preview's empty text ("Set a default picture …") and the featured-lots empty text ("Add the works you want to show first") still give view-only staff instructions.

11. **Gates (all run on `e5f8740b` locally):**
    - `pnpm install --frozen-lockfile`: ok. Package builds (`turbo run build --filter=@auction/web^...`, concurrency 2): 33/33.
    - `vitest run --maxWorkers=2 src/components/admin/sale-cover src/components/admin/sale-detail`: 11 files, 125 tests pass.
    - `tsc -p apps/web/tsconfig.json --noEmit`: clean.
    - `biome check` on the three changed files: clean.
    - `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:datetime`, `lint:brand-name`: all exit 0. `pnpm --filter @auction/web lint`: pass.
    - `next build` (apps/web): the compile step passes ("Compiled with warnings", only the existing Prisma/OpenTelemetry "critical dependency" warning). Both runs were then OOM-killed (exit 137) in "Linting and checking validity of types" because the machine's memory is shared with other reviewers. Type validity is covered by the clean `tsc` above, and CI's `build` job passed on this SHA.
    - CI on `e5f8740b`: 38 check runs, `ci-result` success. `build`, `static-checks`, `browser-gates`, `ui-chromium` and web vitest 1-8/8 all passed. `art-browser-gates`, `account-browser-gates` and `shop-v1-phase-smoke` were skipped by path filters.

12. **Screenshots (harness):**
    - The real app needs the API and auth stack, so I rendered the real `SaleCoverTab`, with the real `CoverSlotPanel`, `HomeControls`, `FeaturedLotsEditor` and `CoverPreviews` and the PR's test fixtures, in a Vite page.
    - Styling: apps/web's `globals.css`, compiled with the app's own `@tailwindcss/postcss` (597 KB), inside a `data-staff-ui` / `data-staff-product="bid"` wrapper, with `.dark` / `.light` on `<html>`.
    - Stubbed: the server action, `next/navigation`, `next/image`, `FormDirtyGuard`, `notify` and `StaffSingleImage` (a labelled placeholder, on the editor-only path). Media keys resolve to one generated picture.
    - States: editor, view-only, view-only empty slot, view-only long values, view-only empty values, view-only legacy slot, and editor empty. Each in light and dark at 1280 and 375: 28 shots, kept in scratch and not committed.
    - Results:
      - No horizontal page scroll in any shot.
      - Read-only has no disabled control and no button except the slot tabs.
      - The cover thumbnail and the focal picture use `alt=""` next to a text label ("An uploaded picture", and the group's `aria-label`), which is correct.
      - Dark mode keeps full-contrast values.
      - The editor view matches main.
