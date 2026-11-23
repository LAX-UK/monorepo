Verdict: FIX FIRST

# Review: PR #1640, staff success toasts name what changed, with no full stops (STF-66)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.2 (Feedback: toasts, form errors, dialogs), PR 5: "Both: toast copy names the object, with no full stops (STF-66)."
- Audit row: STF-66 (FBK-2). It's closed for every site the row cites.
- Head reviewed: `6502c256` on `fix/staff-toast-copy-names-object`. Base `main` at `e6d97e6c`. **It no longer merges with `main`:** #1620 landed as `5e92f591` and rewrote Retry refund (finding 1).
- I reviewed this on my own and ran the gates below. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 14 files (+20/−14). Only strings change: no component, layout, timing or behaviour change.

## Does it match the plan and the audit row?

| STF-66 cites | Before | After |
|---|---|---|
| Bid `lot-form/use-lot-form-submit.ts:203` | "Saved" | "`<title>` saved", or "Lot saved" if the title is blank |
| Bid `sale-form/use-sale-form-submit.ts:134` | "Saved" | "`<title>` saved", or "Sale saved" |
| Bid `category-form.tsx:111` | "Changes saved" | "`<name>` saved" |
| Bid `lot-seller-proceeds-section.tsx:162` | "Marked as settled outside LAX." | "Seller proceeds marked as settled outside LAX" |
| LAX `artwork-editor.client.tsx:481` | "Changes saved" | "“`<title>`” saved" |
| LAX `editorial-editor.client.tsx:299` | "Changes saved" | "“`<name>`” saved", or "Changes saved" when there's no name |
| LAX `help-article-editor.client.tsx:222` | "Changes saved" | "“`<question>`” saved" |
| LAX `enquiry-conversation.client.tsx:138` | "Note added" | "Note added to `<sender>`’s enquiry", or "…to the enquiry" |
| LAX `help-confirm-dialogs.client.tsx:162` | "Moved up" / "Moved down" | "Question moved up" / "Category moved down" |
| LAX `order-actions.client.tsx:293` | "Refund sent again" | "Refund of £40.00 sent again" |

- The PR also fixes Bid's artist, venue and on-site event saves, which had the same bare "Changes saved". That's in the spirit of the row, and the PR body says so.
- Retry refund's `label` is the refund amount: `RetryRefundButton … label={formatGbp(amountPence)}` at `order-actions.client.tsx:326`. So "Refund of £40.00 sent again" is correct. It isn't the button text.
- Quote style follows each app's existing toasts. Bid has no quotes (as in "X created" and "X archived"). LAX uses curly quotes (as in "Created “X” as a draft"). Sentence case, UK English, and a typographic apostrophe in "’s".

## Findings

1. **Blocker: rebase onto `main`.** The copy is fine, but the PR can't merge as it stands.
   - `main` moved after this PR opened. #1620 (`5e92f591`) moved `RetryRefundButton` onto `useAdminAction` with a confirm dialog. `git merge-tree` now reports a conflict in `apps/shop-admin/src/components/orders/order-actions.client.tsx`.
   - The PR body expected this. The fix is one line: keep #1620's version, and in its `action.run(…)` call (`order-actions.client.tsx:304-308` on `main`) change the success string `"Refund sent again"` to `` `Refund of ${label} sent again` ``.
   - `label` is still `formatGbp(amountPence)`. #1620 already uses it in the dialog title, so the toast and dialog will match. This also lines up with the order timeline's "Refund of £600.00 sent again" (`order-detail.vm.ts:433`).
   - After the rebase, re-run the shop-admin suite. Then this is SHIP.
2. **No other blocker.** Each name comes from the values that were just saved, so the toast names the record that changed. Where a blank is possible, there's a fallback (lot, sale, editorial, enquiry sender). Artwork title and help question are required by their forms, so the save can't succeed with them blank.
3. **Follow-up: same pattern, not in the row.** The PR fixed bare "Changes saved" beyond the row (artist, venue, event), but these staff success toasts still break the same rule. They should be one small follow-up so STF-66 can be called closed across the staff tools:
   - LAX `merchandise-product-editor.client.tsx:193,236`: "Product created." and "Product saved." These have a full stop and don't name the product. It's the same case as the artist and venue saves this PR fixed.
   - LAX `editorial-link-lists.client.tsx:153`: "Linked records saved." has a full stop.
   - Bid `consignment-inbox/use-thread-composer.ts:177`: "Note added". That's the same bare wording the row calls out on the LAX side.
   - These are two-sentence toasts, where the plan's "no full stops" rule needs a decision (one sentence, or an em dash): LAX `proof-listing-dialog.client.tsx:99`; Bid `lift-email-block-dialog.tsx:135`, `unsold-choice-staff-panel.tsx:168`, `use-submission-decision-actions.ts:98,116,137` and `move-consignment-dialog.tsx:102`.
4. **Nit.** `editorial-editor.client.tsx:299` checks `name ?` without trimming. A name that's only spaces would give "“ ” saved". Using `name.trim()`, as the artwork and help editors do, would make this consistent.
5. **Tests.** Only the artwork editor test asserted the old string, and it's updated. None of the other changed strings are asserted anywhere. That's fine for copy, but one assertion on a Bid save toast (for example the lot form's "`<title>` saved") would stop this regressing to "Saved".
6. **Accessibility.** The toasts still render through the kit toaster, so nothing changes for assistive tech. The new text is more useful to screen reader users, because the live region now says which record changed.

## Gates I ran (head `6502c256`)

- `apps/shop-admin`: `tsc --noEmit` is clean. `vitest run --maxWorkers=2`, the full suite: 183 files and 2,009 tests passed. `lint` passes.
- `apps/web`: `tsc --noEmit` is clean. `vitest run --maxWorkers=2` over artist-form, category-form, event-rsvps, lot-form, sale-form, seller-proceeds, venue-form, categories, artists, lots and sales: 34 files and 185 tests passed.
- `apps/shop-admin` `next build`: passes (compiled with warnings only, in 108s).
- `biome check` on `apps/shop-admin/src` and `apps/web/src/components/admin`: clean.
- Root guardrails, all passing: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:staff-legacy-shell`, `lint:test-mocks`.

## Merge notes

- Conflicts with current `main` (#1620) in `order-actions.client.tsx` (finding 1). Merges cleanly with #1639 (which rewrites the failure path of the same seller proceeds dialog) and with #1636.
- Conflicts with #1631 in `help-confirm-dialogs.client.tsx`. It's one line: the reorder toast. The PR body names this overlap.

## Fixes after review

Head after fixes: `6b74235d` on `fix/staff-toast-copy-names-object`. Two normal commits on top of `6502c256`. There was no rebase and no force push: the owner rule is merge, never rebase.

1. **Blocker, the conflict with `main`: fixed by merging `origin/main`** (`31209acd`).
   - In `order-actions.client.tsx` I kept #1620's version of `RetryRefundButton`: `useAdminAction`, the confirm dialog, and its `Retry refund of ${label}?` title.
   - I changed only its success string, from `"Refund sent again"` to `` `Refund of ${label} sent again` ``.
   - The diff against `main` in that file is now that one line. `label` is still `formatGbp(amountPence)`.
   - `"Refund sent again"` still exists as the audit-log action label (`audit-log.vm.ts:17`). That's a log category, not a toast, so it's unchanged.
2. **Finding 3, same pattern outside the row: left as the follow-up the review describes.** Merchandise product, linked records, the Bid consignment note, and the two-sentence toasts that need a "no full stops" decision are not in this PR.
3. **Finding 4, the editorial name isn't trimmed: fixed.** `editorial-editor.client.tsx` now uses `name.trim()`, so a name that's only spaces gives "Changes saved", not "“ ” saved".
4. **Finding 5, one Bid toast assertion: added.** The new `apps/web/src/components/admin/lot-form/use-lot-form-submit.toast.test.ts` drives `submitLotForm` in edit mode with the save actions mocked. It asserts:
   - "Blue study saved" for a padded title;
   - "Lot saved" for a blank one.
   - `lint:test-mocks` passes.

### Gates after the fixes

| Check | Result |
|---|---|
| `apps/shop-admin`: `vitest run --maxWorkers=2`, the full suite | 191 files, 2,058 tests pass |
| `apps/web`: `vitest run --maxWorkers=2` over lot-form, sale-form, category-form, artist-form, venue-form, categories, artists, lots, sales, event-rsvps and seller-proceeds | 36 files, 193 tests pass (2 new) |
| `tsc --noEmit`: `apps/web`, `apps/shop-admin` | clean |
| `turbo build --filter=@auction/shop-admin --filter=@auction/web` (both `next build`s) | 38 of 38 tasks pass |
| `biome check` on the changed folders | clean |
| `lint:ui-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:staff-legacy-shell`, `lint:web-guardrails`, `lint:test-mocks`, `lint:deps` | pass |

- **Screenshots:** none.
  - The change is toast text only, through the unchanged kit toaster. No layout, colour or component changes.
  - The toasts appear only after an authenticated staff save against a back end, and there isn't one here.
  - The new unit test is the evidence for the copy.
- **Merge notes:** this now merges cleanly with `main`. The one-line overlap with #1631 in `help-confirm-dialogs.client.tsx` (the reorder toast) remains, as the PR body says.

## Final recheck
Verdict: FIX FIRST

Rechecked on 23 Nov 2026 at head `6b74235d` (`fix/staff-toast-copy-names-object`), against current `main` (`dde38e4e`). Nothing on the PR branch was changed.

- **New blocker: it no longer merges with `main`.** #1631 (`65a6de63`) merged after the fixes. `git merge-tree` now reports `CONFLICT (content)` in `apps/shop-admin/src/components/help/help-confirm-dialogs.client.tsx`.
  - #1631 rewrote `useHelpReorder` to use `action.run(() => …, \`Moved ${direction}\`, …)`.
  - This PR's side still has the old `toast.success(...)` body.
  - This is the one-line overlap the PR body predicted.
  - **Fix:** merge `origin/main` (no rebase, no force push). Keep #1631's version of `useHelpReorder`, and change only its success string from `` `Moved ${direction}` `` to `` `${categoryId ? "Question" : "Category"} moved ${direction}` ``. In #1631's version `categoryId` is a local, not `input.categoryId`.
  - Then re-run the shop-admin suite and `tsc`.
- **Everything else from the review is fixed and verified:**
  - **Retry refund:** the diff against `main` in `order-actions.client.tsx` is the one string, `` `Refund of ${label} sent again` ``.
  - **Editorial name:** `name.trim()` is used, with "Changes saved" as the fallback.
  - **Lot form test:** `use-lot-form-submit.toast.test.ts` asserts "Blue study saved" and "Lot saved".
  - The diff is 15 files, copy and one test only. No layout, colour or motion change, so screenshots, contrast and Lenis aren't affected. Lenis is untouched.
- **CI on `6b74235d`:** green. All 38 checks succeeded or were skipped by path filter, including `ci-result`, `build`, `static-checks`, the 8 web vitest shards and `browser-gates`. But that run predates #1631, so it doesn't cover the conflict.
- Once the merge above is pushed and CI is green, this is SHIP.

## Conflict resolution

Done on 23 Nov 2026. `origin/main` (`8b8c310a`) was merged into `fix/staff-toast-copy-names-object` as merge commit `a13858ec`, and pushed. There was no rebase and no force push.

- **The one conflict:** `apps/shop-admin/src/components/help/help-confirm-dialogs.client.tsx`, in `useHelpReorder`.
  - I kept #1631's version of the hook as it is: `useAdminAction`, `action.run(...)`, the step-up dialog, and the local `categoryId`.
  - The only change on top of it is this PR's success string. It was `` `Moved ${direction}` ``. It is now `` `${categoryId ? "Question" : "Category"} moved ${direction}` ``, using #1631's local `categoryId`, not `input.categoryId`.
  - Before taking #1631's side, I checked this PR's own diff of that file. The toast string was its only change there, so nothing else was dropped.
- **Everything else merged cleanly.** That includes `help-article-editor.client.tsx` and `order-actions.client.tsx`.
- `git merge-tree` against current `origin/main` now reports no conflict.

### Gates after the merge (at `a13858ec`)

| Check | Result |
|---|---|
| `apps/shop-admin`: `vitest run --maxWorkers=2`, full suite | 195 files, 2,078 tests pass |
| `apps/web`: `vitest run --maxWorkers=2` over lot-form, sale-form, category-form, artist-form, venue-form, event-rsvps, seller-proceeds, categories, artists, lots and sales | 36 files, 193 tests pass |
| `tsc --noEmit`: `apps/shop-admin`, `apps/web` | clean |
| `turbo build --filter=@auction/shop-admin --filter=@auction/web` (both `next build`s) | pass |
| `biome check` on the 15 changed files | clean |
| `lint:ui-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:staff-legacy-shell`, `lint:web-guardrails`, `lint:test-mocks`, `lint:deps`, `lint:client-boundary`, `lint:admin-capability-drift` | pass |

### The other recheck items still hold

- **Retry refund:** the diff against `main` in `order-actions.client.tsx` is still the one string, `` `Refund of ${label} sent again` ``.
- **Editorial name:** still uses `name.trim()`, with "Changes saved" as the fallback.
- **Lot form test:** `use-lot-form-submit.toast.test.ts` still asserts "Blue study saved" and "Lot saved", and it passes.
- **Scope:** the diff against `main` is still 15 files, copy and one test only. There is no layout, colour, motion or Lenis change, so screenshots and contrast aren't affected.
- **What's left:** CI on `a13858ec`. Once it is green, this is SHIP.
