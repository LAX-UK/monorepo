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

## Fixes after review

- Fix commit: `52b80f8a` on `fix/bid-admin-sale-cover-read-only` (parent `e5f8740b`). Pushed normally, no force.

1. **Blocker 1: fixed.**
   - "No picture yet" now shows only when the slot is not a legacy slot (`cover-slot-panel.tsx`, `legacy = !draft && saved?.source === "legacy"`).
   - The legacy Notice keeps its title. Its body is "Choose a picture here … Until then the old picture is used as it is." for editors only. View-only staff read "The old picture is used as it is, without a focal point or text settings."
   - Test: "tells view-only staff the old picture is shown, not that there is none". Legacy slot with `canEdit: false`: title and read-only body present, no "No picture yet", no "Choose a picture", three legacy previews. The editor legacy test now also asserts "Choose a picture here".
4. **Long values: fixed.**
   - Alt text is the kit `TextArea` (`@auction/staff-ui`, from `@auction/ui/lax`) for everyone. It keeps `maxLength` 300, the Field label and error wiring, and the draft-based dirty guard (there is no form `name`; the tab saves from state). Enter is blocked and pasted line breaks become spaces, so alt stays one paragraph.
   - Subtitle keeps the kit `TextInput` for editors (one line of fact, `maxLength` 160, placeholder). In read-only it is a kit `TextArea`.
   - Both read-only boxes use `min-h-0 field-sizing-content` (Tailwind v4 utility, new `read-only-value.tsx`), so they grow to the whole value. The kit already gives a read-only `TextArea` `resize-none` and `readonly`, not `disabled`. Where `field-sizing` isn't supported, the box keeps its rows and scrolls.
   - Measured in the harness: scrollHeight equals clientHeight for both boxes at 1280 and 375. Alt is 299 chars, 176px tall at 375. Subtitle is 160 chars.
   - Test: "shows a long alt text and subtitle in full, in boxes that wrap". Each is a `TEXTAREA` with the full value, `readonly`, not disabled, with `field-sizing-content` and `resize-none`.
5. **Empty values: fixed in the app, no kit change.**
   - When `!canEdit`, an empty Subtitle, Consignment deadline or Alt text renders the kit's `EmptyValue` (muted em dash, "None" for screen readers) in a `text-staff-sm` paragraph under the Field label (`NoValue` in `read-only-value.tsx`).
   - `error={canEdit ? altError : null}`, so view-only staff no longer see the red "Describe the picture for screen readers." or `aria-invalid`.
   - Test: "shows empty values as the kit's empty mark, with no instruction to fix them". No Subtitle, Alt or deadline textbox, three "None", no alt error.
   - Still open: `TextInput` has no read-only empty rendering of its own, so other read-only forms still show blank boxes. That's a kit follow-up under 1.7.
6. **Nit: fixed.** `ChosenValue` takes `absent`, and "No picture yet" is `text-staff-muted`. A bare `<p>No … yet</p>` trips `lint:ui-guardrails` (empty-state rule), so it stays inside `ChosenValue`. Still open: the two wordings ("No picture yet" vs the tab's "Not set yet").
7. **Nit: fixed.** Removed the dead `disabled={!canEdit}` from `ZoomStepper`. `FocalKeepEditor disabled={!canEdit}` stays, as the review says it should.
8. **Not changed:** the mix of the `canEdit` prop and the read-only context is left for plan 1.7.5.
9. **Gap: closed.** New test "keeps the picture actions and an alt text box that stays one paragraph". It checks that editors see "Upload instead" and "Remove", alt isn't readonly and has `maxlength` 300, a newline becomes a space and marks the form dirty, and Subtitle keeps `maxlength` 160.
   - Mutation check: with `cover-slot-panel.tsx` and `home-controls.tsx` put back to `e5f8740b` and the new tests kept, the three read-only tests fail (3 failed, 31 passed). The editor test passes there too, as expected, since it guards the existing editor path.
10. **Out of scope:** unchanged (header `ViewOnlyBadge`, the `ChoiceRow` label on the checkbox mark, the preview and featured-lots instructions).

### Gates on `52b80f8a`

- `pnpm install --frozen-lockfile`: ok. Package builds (`turbo run build --filter=@auction/web^...`, concurrency 2): 33/33.
- `vitest run --maxWorkers=2 src/components/admin/sale-cover src/components/admin/sale-detail`: 11 files, 129 tests pass (was 125; 4 new).
- `tsc -p apps/web/tsconfig.json --noEmit`: clean.
- `biome check` on `sale-cover/`: clean (the pre-commit hook also ran it).
- `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:datetime`, `lint:brand-name`: all exit 0. `lint:ui-guardrails` failed once on a bare "No picture yet" paragraph and passed after the `ChosenValue absent` change.
- `pnpm --filter @auction/web lint`: pass.
- `next build` (apps/web, `--max-old-space-size=6144`): exit 0. "Compiled with warnings" (the existing ones only), then type check, static generation and build traces all finished. No OOM this time.
- No server or kit code changed.

### Screenshots

- Harness: same approach as the review. The real `SaleCoverTab` with the test fixtures, apps/web `globals.css` compiled with `@tailwindcss/postcss`, inside `data-staff-ui` / `data-staff-product="bid"`, `.light` / `.dark` on `<html>`. The action, `next/navigation`, `next/image`, `MediaImage`, `resolveMediaSrc`, `FormDirtyGuard`, `notify` and `StaffSingleImage` were stubbed. The harness was deleted before the build and commit.
- Committed under `docs/pr-screenshots/pr-1619/` (the repo's `pr-NNNN` folder style):
  - `viewonly-legacy-{light,dark}-{1280,375}.png`
  - `viewonly-long-{light,dark}-{1280,375}.png`
  - `viewonly-empty-{light,dark}-{1280,375}.png`
  - `editor-{light,dark}-{1280,375}.png`
- No horizontal page scroll in any of the 16. No console errors.
- In the full-page editor shots, the sticky save bar is drawn over the middle of the page. That's how full-page capture draws a fixed bar, not a layout bug.

## Final recheck

Verdict: SHIP

I rechecked head `52b80f8a`, which was unchanged after a fresh fetch, against current `origin/main` at
`e6d97e6c`. `git merge-tree --write-tree origin/main 52b80f8a` is clean (`c7338884`). I read the fix
diff (`e5f8740b..52b80f8a`), ran the gates myself, and took my own screenshots. I changed nothing on
the PR branch and posted nothing.

### Blocker 1 (legacy slot text): fixed

- `cover-slot-panel.tsx`: `legacy = !draft && saved?.source === "legacy"`. "No picture yet" now
  needs `showUpload && !canEdit && !legacy`.
- The Notice body is the "Choose a picture here …" text for editors only. View-only staff read
  "The old picture is used as it is, without a focal point or text settings."
- My harness (view-only, legacy default slot, light and dark, 1280 and 375) shows the Notice title
  and the read-only body. It does not show "No picture yet" or "Choose a picture", and all three
  previews show the old picture. The test "tells view-only staff the old picture is shown, not that
  there is none" checks the same.
- An empty, non-legacy slot still says "No picture yet", muted, with no upload control.

### Long and empty values: handled

- **Long** (299-character alt, 160-character subtitle): both are read-only `TEXTAREA`s with
  `readonly`, not `disabled`. Measured `clientHeight / scrollHeight`:
  - Alt: 76/76 at 1280 and 176/176 at 375.
  - Subtitle: 76/76 at 1280 and 96/96 at 375.

  The whole value is shown and wraps, and `clientWidth` equals `scrollWidth`. The short default
  values are one or two lines (36 or 56px), so the boxes don't take more space than they need.
- **Empty** (alt, subtitle and deadline all empty): no textbox. There are three muted em dashes,
  read as "None". There is no red "Describe the picture for screen readers." and no
  `aria-invalid`.
- **Editor**: Alt is now a kit `TextArea`. Enter is blocked and pasted line breaks become spaces.
  `maxlength` stays 300 for alt and 160 for subtitle. Upload instead, Remove and the calendar are
  present and enabled. Save and Discard are disabled only while the form is clean.

### Screenshots (mine, not committed)

- The real `SaleCoverTab` (with the real panel, home controls, featured lots and previews) and
  the PR's fixtures, in a Vite page. apps/web `globals.css` is compiled with the app's own
  `@tailwindcss/postcss` (597 KB), inside `data-staff-ui` / `data-staff-product="bid"`, with
  `.light` or `.dark` on `<html>`.
- Stubbed: the server action, `next/navigation`, `next/image`, `MediaImage`, `resolveMediaSrc`,
  `measurePicture`, `FormDirtyGuard`, `notify` and `StaffSingleImage`.
- 24 shots: view-only, legacy, long, empty, empty slot and editor, each in light and dark at 1280
  and 375.
  - No console errors.
  - No horizontal page scroll in any view-only shot.
  - No disabled control in read-only, and no button except the slot tabs.
  - Dark mode keeps values at full contrast. The empty marks are muted in both themes.
- The editor at 1280 measured 8px of horizontal overflow. The cause is the sticky save bar's
  `-mx-4` against my harness's own `p-4` wrapper. That bar is in `sale-cover-tab.tsx`, which this
  PR does not touch, and the PR's own editor shots in a real-width container show no overflow. It
  is a harness artifact, not a finding.

### Gates (on `52b80f8a`)

- Package builds (`turbo run build --filter=@auction/web^...`, concurrency 2): 33 of 33.
- `vitest run --maxWorkers=2 src/components/admin/sale-cover src/components/admin/sale-detail`:
  11 files, 129 passed.
- `tsc -p apps/web/tsconfig.json --noEmit`: clean. `biome check` on `sale-cover/`: clean.
- `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`,
  `lint:staff-list-template`, `lint:datetime` and `lint:brand-name`: all exit 0.
- **CI on `52b80f8a`:** 38 check runs, 35 `success` and 3 `skipped` (`art-browser-gates`,
  `account-browser-gates` and `shop-v1-phase-smoke`, all path filters). `ci-result`, `build`,
  `static-checks`, `browser-gates`, `ui-chromium` and web vitest 1-8 all passed. Green.

### Still open (not blocking)

- In read-only, a field's `<label for>` points at an id that is not in the page when the value
  is drawn as text: the empty `NoValue` for Alt text, Subtitle and Consignment deadline. "This
  cover shows", "Text tone" and "Text side" already did this before this PR. So "None" is not
  named by its label for assistive tech. It is the same kit-level read-only gap as `ChoiceRow`.
  It belongs to the 1.7 kit follow-up (a read-only value with `aria-labelledby`), not to this PR.
- `readOnlyTextClass` relies on `field-sizing: content`. In a browser without it, the read-only
  box stays at `rows={1}` and scrolls, so a long value shows one line until it is scrolled. The PR
  states this fallback. Chromium-based staff browsers are fine.
- Carried over: the two wordings for an empty slot ("No picture yet" and the tab's "Not set
  yet"), the `canEdit` prop mixed with the read-only context (plan 1.7.5), the missing
  `ViewOnlyBadge` in the header, and the preview and featured-lots empty texts that still give
  instructions.
