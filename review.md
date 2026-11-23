Verdict: SHIP

# Review: #1636 fix(web): Bid admin asks "Confirm it's you" in a dialog instead of a toast and redirect (STF-1, STF-2)

Reviewed head `1f14029d` against `main` (`e6d97e6c`). Plan: phase-4 fix plan §1.1, PR 2. Audit rows: STF-1, STF-2.

Note: the PR description was overwritten by another run. The current text was rebuilt from the commits, and the original test evidence is only in the edit history. This review relies on its own runs.

## Security: server enforcement stays authoritative

- **No server code changes.** The only file outside `apps/web` is a new test, `apps/api/src/middleware/bid-admin-step-up.refusal.test.ts`. No route, middleware or dangerous-action registry code changed.
- **The direct-API refusal test is real.**
  - It builds the actual Hono app (`createApp`) and reads routes from the real `DANGEROUS_STAFF_ACTIONS`.
  - It sends each of 11 action groups (about 30 action ids), plus the private-sale `issue_invoice` move, with a stale Identity session.
  - It expects 403 `step_up_required`, and expects that `isRecent` was asked with the server-side session id.
- **Mutation check:** I replaced the stale-session refusal in `require-recent-staff-auth.ts:58` with `return next()`. All 12 cases fail, so the test does guard server enforcement. The file was restored, and no PR branch was touched.
- **Client side only decides what staff see.** `useAdminStepUp` (`apps/web/src/lib/auth/step-up/staff-step-up.client.ts`) only controls the dialog. Nothing in the client can grant access.

## Fresh sign-in path: no loop

- Nothing redirects automatically any more. Only "Sign in again" calls `redirectToHostedReauth`, which goes to `/api/auth/login?intent=reauth`, then `prompt=login`.
- The guard is `lax:hosted-reauth-attempted-at` in sessionStorage, with a 2-minute window. If the API still answers `step_up_required` after a fresh sign-in, the dialog opens with the inline "We could not confirm your sign-in" error instead of redirecting again. That is STF-2.
- `next` is the same-origin `pathname + search`, and the server validates it with `isSafeNextPath`. There is no open redirect.

## Same kit mechanism as #1620

- `useAdminStepUp` is a five-line wrapper over the kit's `useStaffStepUp({ onReauthenticate, alreadyReauthenticated })`, using an option that already exists on `main` (`packages/staff-ui/src/panels/step-up.tsx:160-171`).
- #1620 (LAX Admin) uses the same kit hook and dialog.
- No kit file is changed here, and the two PRs share no files.
- `handleStaffStepUp`, the app-local `isStaffStepUpRequired`, the toast text and `STAFF_STEP_UP_REDIRECT_DELAY_MS` are all gone. `git grep` on the head finds no callers.

## Behaviour and accessibility

- Callers that used to close their form first now keep it open under the dialog, so Cancel returns to the typed work:
  - add staff role
  - email change
  - person actions
  - bulk operations
  - storage
- I found no caller that now swallows a failure that isn't a step-up.
- The dialog is the kit `StaffDialog`, a Radix modal, so it traps focus and hides the content underneath. The inline error is a kit `Notice` with `role="alert"`, and a test asserts it.

## Commands run (at the PR head)

| Check | Result |
|---|---|
| `apps/api`: `vitest run --maxWorkers=2 src/middleware` | 179 tests pass, including the new refusal test |
| `apps/web`: `vitest run --maxWorkers=2` on every changed test file plus `src/lib/auth`, `admin/people`, `admin/staff`, `exports` | 96 files, 747 tests pass |
| `apps/web`: `tsc --noEmit` | clean |
| `apps/web`: `next build` | pass |
| Guardrails (15 lints, listed below) | all pass |
| `biome check` on the 101 changed files | clean |
| CI on the head | `build`, all 8 web vitest shards, both api shards and `browser-gates` succeeded |

The 15 guardrail lints: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:web-guardrails`, `lint:client-boundary`, `lint:layers`, `lint:lib-admin-boundaries`, `lint:test-mocks`, `lint:deps`, `lint:web-barrel-imports`, `lint:admin-capability-drift`, `lint:client-copy`, `lint:datetime`, `lint:brand-name`.

## Should-fix (can be a follow-up)

1. **The a11y test doesn't prove what its commit says.** Commit `1f14029d` says the bulk confirm is "hidden from assistive tech", but `staff-bulk-operations.test.tsx:41` replaced `getByRole("alertdialog")` with `getByText("Publish all?")`. That only checks the confirm is still present.
   - Assert `queryByRole("alertdialog")` is null.
   - Assert `getByRole("alertdialog", { hidden: true })` is present.
   - The desk hand-over test already does this correctly.
2. **Step-up wording for private-sale moves.** `deal-action-dialog.tsx:94` passes `copy.confirm.toLowerCase()`, so staff read "To issue invoice, sign in again." and "To refund buyer, sign in again." Give `DEAL_ACTION_COPY` a verb phrase for this, such as "issue the invoice" or "refund the buyer". The refund wording also belongs with `refundConfirmCopy` (STF-60, §1.1 PR 4).
3. **Size against the plan.** The plan says to split past about 400 lines ("people, then sales and desk"), and this is +697/-422 across 102 files. The change is mechanical and uniform, and many of the edits are one-line test-mock additions, so I'm not blocking on it. Note the deviation.

## Nits

- The refusal test's header says "the action never runs", but nothing asserts it. Consider asserting that no use case was invoked.
- The re-auth guard isn't cleared after a successful action. Someone who abandons the sign-in page and retries within 2 minutes sees "could not confirm" straight away. It's harmless but slightly confusing.
- `export-jobs-provider.tsx`: a client-workspace export that got `step_up_required` would now show "Export failed". That's probably unreachable for clients, but it's a behaviour change worth a sentence.
- Restore the original PR description from the edit history so the record shows the full evidence.

## CI note

`account-browser-gates` in run 45158639585 (job 137638198778, head `1f14029d`) did not fail on a test. It was **cancelled** by the job's 30-minute `timeout-minutes` while still in the "Install pinned Chromium" step (`playwright install chromium --with-deps`), from 10:44:35 to 11:13:48 UTC. No migration, build or Playwright test ran.

Evidence from the job log:

- The Playwright browser cache missed (`Cache not found for input keys: playwright-chromium-…`), so the step ran `apt-get update` for the system dependencies.
- `azure.archive.ubuntu.com` returned `Ign:` for every `noble*` index. The fallback `archive.ubuntu.com` returned the `noble-security` InRelease, and then the log has nothing more until `##[error]The operation was canceled.` about 29 minutes later. apt hung on the Ubuntu mirrors.
- #1630 and #1636 both hit the same hang in the same window (10:14 to 11:14 UTC), and they touch unrelated code. Later runs of the same workflow pass, with the same lockfile and the same step: for example 45208741332, 45213132616, 45214073634 and the merge-group runs for #1639, #1645 and #1633.

Cause: a short Ubuntu apt mirror outage on the GitHub runner. The PR did not cause it, `main` did not cause it, and it is not a flaky test, so no test fix applies. I merged `origin/main` into the branch (no rebase) to start CI again; the new head is `4ebd0683`. The merge had one conflict, in `apps/web/src/components/admin/seller-proceeds/lot-seller-proceeds-section.tsx`. `main` (#1639) keeps a refused "Mark as settled outside LAX" in the dialog; this PR sends `step_up_required` to the kit "Confirm it's you" dialog. The resolution keeps both: `stepUp.handle(result, "mark this sale as settled outside LAX")` runs first, and any other refusal goes into the dialog's notice. Server-side step-up enforcement is unchanged; this is only the client's display. A new test in `lot-seller-proceeds-section.test.tsx` checks that a `step_up_required` refusal opens Confirm it's you with no notice, toast or refresh. After the merge, `@auction/web` typecheck, biome, and the seller-proceeds, step-up, staff and exports tests (13 files, 54 tests, plus the new one) pass locally.

Possible follow-up, not done here: the `--with-deps` apt step has no timeout of its own, so a hung mirror uses up the whole 30-minute job. A `timeout-minutes` on that step, or apt `Acquire::Retries` and `Acquire::http(s)::Timeout` settings, would make it fail fast. The same step is in 11 workflows, so that belongs in its own PR.

## CI note: web vitest (6/8), run 45230001340

**Not flaky. The PR's merge with `main` caused it, and it's fixed on the PR branch.**

- **Failure:** `src/components/admin/category-detail/use-category-actions.test.tsx`, all 5 tests in the file. At head `4ebd0683`, every test failed with:

  ```
  [vitest] No "recentReauthAttempt" export is defined on the "@/lib/auth/step-up/use-step-up-coordinator" mock.
   ❯ useAdminStepUp src/lib/auth/step-up/staff-step-up.client.ts:27
   ❯ useStaffConfirm src/components/admin/staff/use-staff-confirm.tsx:65
   ❯ useCategoryActions src/components/admin/category-detail/use-category-actions.tsx:40
  ```

- **Cause:** #1639 (now on `main`) added this test with a module mock that returns only `redirectToHostedReauth`.
  - This PR's `useAdminStepUp` also reads `recentReauthAttempt` from that module, for the two-minute loop guard.
  - This PR had already added the export to every other mock of the module. This file arrived only with the merge of `main` in `4ebd0683`, so it was missed.
  - Each run fails the same way, so it isn't flaky.
- **Fix:** commit `54ca3f70` on `fix/bid-admin-step-up-dialog`, a normal commit with no force push. It touches only the test file:
  - The mock now returns `recentReauthAttempt: () => false`, like the other mocks this PR updated.
  - **New test:** "opens Confirm it's you when the API wants a fresh sign-in to delete". When Delete category answers `step_up_required`, the kit "Confirm it’s you" dialog opens, with no toast, no navigation and no refresh. It also checks that the delete action was called with the category id.
  - **Mutation check:** with `stepUp.handle` disabled in `use-staff-confirm.tsx`, the new test fails. The file was restored afterwards.
  - **Server-side step-up enforcement is untouched.** No API, middleware or `DANGEROUS_STAFF_ACTIONS` change. Category routes aren't in the dangerous-action registry; this only pins what the client shows.
- **Checked:** the merged tree (`54ca3f70` with `main` at `dde38e4e`) has no other test that mocks `use-step-up-coordinator` without `recentReauthAttempt` while rendering `useAdminStepUp`. (`hosted-login-sync.test.tsx` mocks it, but only uses `clearHostedReauthLoopGuard`.) No reference to the deleted `handleStaffStepUp` remains either.
- **Local gates at `54ca3f70`:**
  - `use-category-actions.test.tsx`: 7 of 7 pass.
  - `apps/web` `tsc --noEmit`: clean.
  - `biome check`: clean.
  - The full `apps/web` suite (`vitest run --maxWorkers=4`): 1,581 of 1,582 files and 10,586 tests pass.
  - The one failure was a 5-second timeout in `schedule-times-section.test.tsx` ("explains an empty search"). It's unrelated to this PR, which doesn't touch the sale form. It ran while two `next build`s shared the machine, and it passes on its own (11 of 11). It passed on every CI shard of this PR's earlier heads, and #1640's description reports the same load-only timeout. So no flake fix is needed for this CI failure. If it ever times out in CI, it deserves its own small PR from `main`.
- `git merge-tree` of the new head with `main` (`dde38e4e`) is clean. CI re-runs on the push of `54ca3f70`.
