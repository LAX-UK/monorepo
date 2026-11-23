Verdict: SHIP

# Review: PR #1639, Bid admin form errors show in a summary on the form, not a toast (STF-68, STF-65)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.2 (Feedback: toasts, form errors, dialogs), PR 3: "Bid admin: remove `notifyAdminFormValidation` toasts and add `FormErrorSummary` to sale setup, attach lot and the role dialog (STF-68). Move Bid's errors out of toasts (Bid part of STF-65)."
- Audit rows: STF-68 (closed), and the Bid half of STF-65 (closed for every Bid site the row cites).
- Head reviewed: `86b3d7eb` on `fix/bid-admin-form-errors-inline`. Base `main` at `e6d97e6c`. It merges cleanly with `main`.
- I reviewed this on my own and ran the gates below. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 24 files (+838/−284). 10 are tests. One helper is new (`useActionFailureNotice`) and one is deleted (`admin-form-validation-notify.ts` and its test).

## Does it match the plan and the audit rows?

| Row | What the audit cites | On this branch |
|---|---|---|
| STF-68 | `notifyAdminFormValidationFailure` toast, called from `use-sale-setup-submit.ts:82,114`, `attach-existing-lot-review.tsx:205-211` and `use-catalog-form-submit.ts:80` | The helper and its file are gone. `git grep` finds no caller. `notifyCatalogActionFailure` and `useCatalogValidationBanner`, which only fed it, are gone too. |
| STF-68 | Sale setup shows errors twice (toast and summary) | The toast is gone. The issues go on their fields through `humanizeSetupError`, the existing `FormErrorSummary` takes focus (`focusKey` bumps once per failed save), and the wizard moves to the step that holds the first invalid field. |
| STF-68 | Attach existing lot: inline errors, no summary | `FormErrorSummary` now links to `attach-review-startTime` and `attach-review-endTime`. Those ids exist: `LotWindowFields` sets `${idPrefix}-startTime` and `-endTime`. |
| STF-68 | Role dialog: inline error, no summary | The dialog has two fields (Role, Staff role), so it gets a summary. The summary links to `person-role-staff-role` and uses the same words as the inline error. |
| STF-65 (Bid) | `lot-seller-proceeds-section.tsx:166` | The failure stays in the dialog as an `alert` Notice, and what was typed is kept. |
| STF-65 (Bid) | `enquiry-view.tsx:123` | A failed status change stays above the record. A stale edit gets Reload, and the wording no longer mentions a box when nothing was typed. |
| STF-65 (Bid) | `category-detail/use-category-actions.tsx:45,65` | Archive, restore and undo-archive failures go to a page Notice with Try again, through the `DetailPage` `notice` slot. |
| STF-65 (Bid) | `submissions/use-submission-actions.tsx:50` | Start review, assign and unassign failures go to a Notice with Try again. It is wired into the list and the detail shell. |

It follows the form-error rule as the owner approved it: one-field forms inline only, two or more fields get a summary plus inline errors. Every form touched here has two or more fields. Nothing adds a summary to a one-field form.

## Findings

1. **No blocker found.** The behaviour changes are deliberate and each one has a test:
   - Attach is no longer disabled while the times are wrong (FRM-6). Pressing it shows the errors. After that, the times are checked again as they change, until another lot is picked or the selection is cleared. This is safe: the sale-window check that used to disable the button (`attachReviewScheduleViolation`) is also inside `safeParseSaleSetupLotRowForApi` (`lot-row-schema.ts:190-206`), so `validateAttachReviewSchedule` still stops an out-of-window attach before any request is made.
   - A refused publish keeps the publish dialog open with the reason. A refused save inside publish closes the dialog, so the form's summary and "The sale was not saved" Notice show.
   - On a 409 in "Mark as settled outside LAX", the dialog stays open with the reason and the page refreshes behind it. The dialog's mount condition is `canSettleOutside && lotId`, not the action kind, so the refresh does not unmount the dialog and lose the message.
2. **Accessibility is right.** The summary is the kit `FormErrorSummary`: `role="alert"`, focused once per attempt, with each entry linked to a field id. Server failures are `Notice alert`. Inline errors keep `aria-invalid` and `aria-describedby` through `Field`. A11y risk is low.
3. **Design is clean.** `useActionFailureNotice` is small and single-purpose: state, `fail`, `clear`, and a kit `Notice` with an optional Try again. It removes four copies of `notify.error`. It lives in `components/admin/staff`, next to `use-staff-confirm`, which is the right place for now. If LAX Admin needs the same thing in #1631, it belongs in `@auction/staff-ui`.
4. **Merge conflict with #1636, worth fixing at merge time.** The PR body says the overlap with #1636 (step-up dialog) "is mechanical". `git merge-tree` shows a real textual conflict in `lot-seller-proceeds-section.tsx`. #1636 rewrites the `else if (!handleStaffStepUp(result))` branch, and this PR rewrites the same lines. The fix is small: keep #1636's step-up call and this PR's `setSettleFailure(result.error)` plus the 409 refresh. Whichever PR merges second has to fix this by hand. `use-person-actions.tsx` merges cleanly. #1640 merges cleanly with this PR.
5. **Follow-up, not this PR.** Sale setup's lot rows still show failures as toasts: `use-sale-lot-row-form.ts:66` and `use-sale-lot-rows-editor-state.ts:118` call `notifySaleSetupActionFailure`. The audit row doesn't cite them, so they are out of scope here. They are the last Bid admin sites with the same FBK-1 pattern. They should go on the 1.2 backlog so STF-65 isn't reported as fully closed for Bid.
6. **Nit.** In the attach review's "Check the lot details" Notice, the text says "Edit the full lot details to fix this." but there's no link. A `TextLink` to the lot's edit page would let staff do that in one click.
7. **Nit.** `restore` and `archive` in `use-category-actions.tsx` are no longer wrapped in `useCallback`. That's harmless, because `items` is rebuilt on every render anyway, but `remove` in the same hook still uses `useCallback`. Pick one style.

## Gates I ran (head `86b3d7eb`)

- `apps/web` `tsc --noEmit`: clean.
- `apps/web` `vitest run --maxWorkers=2` over every touched area (`attach-existing-lot-review`, `category-detail`, `enquiries`, `people`, `sale-form`, `seller-proceeds`, `submissions`, `submission-detail`, `catalog`, `staff`, `lib/admin`): 328 files and 2,183 tests passed.
- `apps/web` `next build`: passes (compiled with the usual Sentry/OpenTelemetry warnings only).
- `apps/web` `lint` (biome, dashboard error copy, no direct `useSession`, native form controls, query usage, colour utilities): passes.
- `biome check` on the changed files: clean.
- Root guardrails, all passing: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:client-boundary`, `lint:staff-legacy-shell`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:compositor`, `lint:datetime`, `lint:layers`, `lint:lib-admin-boundaries`.
- Not run: Playwright e2e and admin visual snapshots, which need the signed-in stack. The admin visual baselines may need refreshing if any of these states is captured.

## Merge notes

- Merges cleanly with `main` and with #1640.
- Conflicts with #1636 in `lot-seller-proceeds-section.tsx` (finding 4).
