Verdict: SHIP

# Review: PR #1631, LAX Admin failures stay on the page (STF-65, STF-67)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.2 (Feedback: toasts, form errors, dialogs), PR 4: "LAX Admin: show framing, production, help and enquiry failures inline (LAX part of STF-65). Always pass every error to the summary on forms with two or more fields (STF-67)."
- Audit rows (`staff-admins.md`):
  - STF-65, LAX part: framing showed no error, "Send to production" toasted every failure, and the artwork, help and enquiry refusals were toasts.
  - STF-67: the refund and set-consignor dialogs hid the summary for one error, and the one-field "Add a note" form showed one.
- Head reviewed: `b15fcb04` on `fix/lax-admin-inline-failures`. Merge base `b7ed45a8`. `main` is now `e6d97e6c`; GitHub reports no conflict.
- I reviewed this on my own. I ran every gate and took my own captures. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 18 files (+758 −128), all in `apps/shop-admin/src/components`. 11 source files and 7 test files. No kit, token or CSS change.

## Findings

No blockers and no bugs. Every line the audit cites is dealt with, and the patterns are the ones already on `main`.

1. **It matches the plan row and both audit rows.**
   - `order-actions.client.tsx`: "Send to production", "Start framing" and "Mark framed" now use `useAdminAction`. A refusal is a danger `Notice` (`role="alert"`) under the button. A step-up opens the kit "Confirm it’s you". The generic toast is gone.
   - `artwork-editor.client.tsx:527-538` and `help-article-editor.client.tsx:259-275`: publish, unpublish and archive refusals stay in the confirm dialog. The dialog now closes only on success.
   - `help-article-editor.client.tsx:233-240` and `:289-303`: a failed "load their version" goes to the form notice, and a failed preview link is a dismissable page notice.
   - `help-confirm-dialogs.client.tsx:139-166`: a refused reorder is a list notice, with its own key per move.
   - `use-enquiry-actions.client.tsx`: assign, unassign, reopen and close refusals stay on the page, or in the close dialog. A conflict still gives the existing reload offer.
   - `refund-dialog.client.tsx:199` and `set-consignor-dialog.client.tsx:103`: the `length > 1` guard is gone, so one error shows in the summary. The note form drops its summary and puts focus back on the textarea.
   - Step-up opening on top of a confirm dialog that stays open is the same as `HelpPublicationDialog` and `HelpDeleteDialog` on `main`.
2. **Look, contrast and 375px: checked in Chromium.**
   - How I captured: the shop-admin dev server needs the signed-in stack, so I used a short vitest (jsdom) harness. It renders the real components with refused or step-up server actions stubbed, clicks the control, and writes `document.body.innerHTML`. I then loaded that HTML into Playwright with the CSS from this branch's `next build` (`.next/static/css`), with `html.dark` for dark mode, at 1280px and 375px. That gave 28 captures, kept out of the repo:
     - an order line with "Send to production" refused;
     - a framing line with "Start framing" refused;
     - the real `FramingDueList` with a refusal;
     - "Confirm it’s you" after a production step-up;
     - the help reorder notice;
     - the enquiry assign notice;
     - the close-enquiry dialog holding a refusal;
     - the refund dialog with one error in the summary.
   - The harness has no `next/font` variables, so the type falls back to the system font. Fonts are not changed by this PR.
   - Notice text contrast, composited over the surface: 6.20:1 in light and 7.41:1 in dark.
   - There is no horizontal overflow at 375px in any capture.
   - The notices and the summary are the kit's own. There's no new colour, font or accent.
   - With no error, `InlineActionFailure` returns the button unchanged, so the healthy page looks the same as `main`.
3. **nit: at 375px the button jumps to the right when a failure appears** (`order-actions.client.tsx:198`).
   - On a phone the order line stacks, and the healthy button sits on the left. Once there is a failure, `items-end` with `w-full` moves the button to the right edge, above a full-width notice.
   - On desktop, the "Due …" label and the status badge in a framing row now centre against the button and notice together, not against the button alone.
   - Both look tidy enough, and Retry refund (`:310`) already uses `items-end`.
   - Fix if you want: `items-start sm:items-end` keeps the button where it was on phones.
4. **nit: the step-up sign-in URL is now written three more times.**
   - `artwork-editor.client.tsx:289`, `help-article-editor.client.tsx:152` and `use-enquiry-actions.client.tsx:57` each build `/api/auth/login?returnTo=…` by hand.
   - `useAdminMutation` already has `stepUpHref`.
   - Fix: a small `useLaxStepUp()` in `src/components` that wraps `useStaffStepUp` with that href, so the route is in one place.
5. **nit: the help reorder notice can't be dismissed** (`help-confirm-dialogs.client.tsx:163`).
   - It stays until the next move. The enquiry notice and the preview-link notice in this PR both have "Dismiss".
   - Add the same ghost "Dismiss" so the list behaves like the others.
6. **nit: one sibling toast is left.**
   - The artwork editor's `reloadTheirs` (`artwork-editor.client.tsx:498`) still toasts a failed reload. This PR moved the matching help `loadTheirs` inline.
   - The audit didn't cite it, so it's not in scope. It's a one-line follow-up for the same rule.
7. **Tests are good.** There are four new files and new cases in three more. They cover:
   - a refusal shown inline;
   - step-up opening the kit dialog with the right verb phrase;
   - the error clearing on the next success;
   - a fresh reorder key on each move;
   - the one-error summary, linked to `#refund-reason`;
   - focus going back to the note field.

   Each one also asserts that `toast.error` was not called.

## Gates I ran

- `apps/shop-admin`:
  - `vitest run --maxWorkers=2`: PASS, 187 files and 2,029 tests (after building its workspace dependencies).
  - `tsc -p tsconfig.json --noEmit`: PASS.
  - `next build`: PASS.
- Guardrails on the branch, all PASS:
  - `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`;
  - `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:lib-admin-boundaries`;
  - `lint:datetime`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`;
  - `ci:shop-architecture`, `lint:admin-capability-drift`, `lint:web-hop-links`, `lint:web-barrel-imports`, `lint:bid-public-kit`;
  - `lint:z-schema-transform`, `lint:seller-commission`, `ci:identity-boundary`;
  - `biome check .`: no errors, 3 warnings, all outside this PR.
- PR CI: `ci-result`, `static-checks`, `build`, `test` and every vitest shard pass.
  - `browser-gates` was **cancelled** after 50 minutes, so the Playwright e2e and visual suites have not run on this head. Re-run it before merging.
  - `art-browser-gates` and `account-browser-gates` were skipped, which is right for an admin-only change.
- Owner rules: one LAX identity, no accent or font change, the lax.art logo is not touched, and the design is kept. PASS.

## CI note

The `browser-gates` job in run 45154651922 (job 137625522670, head `b15fcb04`) is an infrastructure failure, not a regression from this PR. The PR's code was never exercised.

- The job got as far as step 9, "Install pinned Chromium". On the runner that step is `pnpm --filter @auction/web exec playwright install chromium --with-deps`. Every step before it passed: checkout, install and "Fast static checks".
- Inside step 9, the `--with-deps` `apt-get update` hung on the Ubuntu mirrors:
  - The last log line is `Get:5 https://archive.ubuntu.com/ubuntu noble-security InRelease` at 10:20:19.
  - Before that, every `us-east-2.ec2.archive.ubuntu.com` index returned `Ign`.
  - The next line is `##[error]The operation was canceled.` at 11:09:32. Nothing was logged for 49 minutes, and then the job timeout cancelled the run.
- Every step after that was skipped: migrate and seed, build, the browser gates, and the LAX Admin accessibility and role checks. The job's conclusion is `cancelled`, not a test failure.
- To retrigger, I merged `origin/main` (5e92f591) into `fix/lax-admin-inline-failures`, giving merge commit 446357db. Because #1620 has merged, this was not an empty merge.
  - It conflicted in `apps/shop-admin/src/components/orders/refund-dialog.client.tsx`, as the PR body predicted.
  - I resolved it by taking main's file (#1620's `useAdminAction` and step-up refund dialog) and re-applying this PR's one-line change: `FormErrorSummary errors={summaryErrors}` without the `length > 1` guard.
  - All other files merged cleanly.
- After the merge, these all pass:
  - In `apps/shop-admin`: `vitest run --maxWorkers=2` (192 files, 2,056 tests), `tsc --noEmit` and `next build`.
  - `biome check` on the resolved file.
  - These lints: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime`, `lint:client-boundary`, `lint:layers`, `lint:brand-name`, `lint:test-mocks`, `lint:deps`, `lint:admin-capability-drift`, `lint:compositor` and `lint:client-copy`.
