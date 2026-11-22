Verdict: SHIP

# Review of #1582: use the staff kit form dialog instead of the local fork

Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.2, PR 1 ("LAX Admin: delete the `StaffFormDialog` fork and import the kit one (STF-59)").
Reviewed head: `ba2d1000`. Base: `5af55edf`. `origin/main` (`f391b695`) has only added the plan doc and a worker fix since then, so nothing new imports the fork.

## Matches the plan

- `apps/shop-admin/src/components/staff-form-dialog.tsx` is deleted. All 16 importers listed in the audit (STF-59: "16 importers") now import `StaffFormDialog` from `@auction/staff-ui`. Nothing in the repo still references `@/components/staff-form-dialog`.
- The kit dialog (`packages/staff-ui/src/panels/staff-form-dialog.tsx:51-53`, `:80`) ignores `onOpenChange` and `onSubmit` while `pending` is true. That is the fix STF-59 asks for, so **STF-59 is closed**.
- Scope is right. The PR only changes imports, with no new props, no restyle and no copy changes. The kit markup is the same as the fork's (same `StaffDialog`, footer buttons, `flex flex-col gap-4` form). The only added attribute is `aria-label` on the `<form>`, which gives it the `form` landmark role. That is harmless and slightly better.
- Design rules: no shared element restyled (rule 1). No fonts added (rule 5): the dialog computes to Outfit and the heading to Montserrat. The kit is reused, not forked. There is no new visual design.

## Checked in a browser (production build, not committed)

I rendered the real `DeclineQuoteDialog` on a local harness page with a fake `decline` that waits 4s and then fails. I checked light and dark (staff theme cookie), at 1280px and 375px:

| State | Result |
| --- | --- |
| Open | Focus lands in the textarea. Form named "We can't deliver LAX-1042". No horizontal overflow at 375px. |
| Validation (empty submit) | "Tell the buyer why we can't deliver there" shows beside the field. |
| Idle Esc | Closes. |
| Submitting | Submit shows a spinner with `aria-busy="true"`. Cancel is disabled. **Esc and a click outside no longer close the dialog** (they did with the fork). |
| Error | `Notice` with `role=alert` "Shop API could not be reached." shows inside the dialog. Typed text is kept. |
| Esc after error | Closes. |

## No regressions to the 16 dialogs

Every caller passes the same props it passed to the fork (`open`, `onOpenChange`, `title`, `description`, `submitLabel`, `pending`, `onSubmit`, `size`, `initialFocusRef`). The kit has the same names and defaults (`size="sm"`, `cancelLabel="Cancel"`, `tone="default"`). Success paths close the dialog through the parent's own setter, not the guarded `onOpenChange`, so they still close after a save.

`pending` comes from `useAdminMutation` (`setPending(false)` in `finally`), so a failed request cannot leave a dialog stuck open. The one wider `pending` is `agreement-dialog.client.tsx`, which is `write.pending || upload.state === "uploading"`. That means Esc now waits for an upload as well. The fork already disabled Cancel during an upload, so this matches the intent.

## Tests and checks (apps/shop-admin)

- `vitest run --maxWorkers=2`: 181 files, 1978 tests passed.
- `biome check .`: clean. `tsc --noEmit`: clean. `next build`: passes.
- Kit `packages/staff-ui/src/panels/staff-form-dialog.test.tsx`: 2 passed. It covers the pending guard (Esc, Cancel, re-submit) at the lowest useful layer. The PR rightly adds no app-level duplicate.

## Non-blocking notes

- `apps/shop-admin/src/components/delivery-quotes/decline-quote-dialog.client.tsx:44`: STF-59 also notes that "no dialog can have a red (danger) submit". The kit's `tone="danger"` is now available, but no caller uses it. "Turn down request" is a candidate. This is out of scope for 1.2 PR 1 (import swap only). It could go in a later 1.2 PR if the owner wants it.
