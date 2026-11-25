# Review: PR #1732 (`fix/r2-bid-p2-bundle`)

This review checks the PR against the P2 findings (N6 to N33) in `origin/review-notes-audit-r2-bid-money-staff:audit.md`. The PR head is `fcefcee1`, on base `932e77db`. The PR has 10 commits.

## How it was checked

- I read every commit and the code around it, including callers, the web clients and the event producers.
- The suites ran with `--maxWorkers=2` against local Postgres 16, with migrations applied, and Redis 7. `DATABASE_URL` and `MIGRATION_TEST_DATABASE_URL` were set, so the integration tests ran rather than skipping.
- Results on the PR head:

| Package | Suites | Tests |
|---|---|---|
| api | payment-capture, blocked-capture-ops, intent-succeeded handler, telephone booking, step-up refusal, bid-eligibility integration, sale-ending integration | 97 passed |
| api | `src/lib/emergency-lot-add.integration.test.ts` with sale-ending and bid-eligibility, run together | 18 passed (N33 holds) |
| worker | media-asset-processor repository integration, payout fan-out | 7 passed |
| ws | redis-bridge | 16 passed |
| persistence | KYC pending exposure integration | 1 passed |

- Revert spot-checks: for each fix, I put the source file back to `origin/main`, reran the suite on the PR's tests, then restored the file. Every fix's test fails without it.

| Finding | Commit | Reverted file | Result |
|---|---|---|---|
| N30 | `6d241379` | `drizzle-media-asset-processor.repository.ts` | 1 failed (real Postgres) |
| N18 | `072affe9` | `payment-intent-succeeded.handler.ts` | 1 failed |
| N16 | `c4e2f689` | `payment-blocked-capture-ops.ts` | 1 failed |
| N16/N17 | `38ff6d2a` | `payment-capture.service.ts` | 2 failed |
| N8 | `14919c20` | `drizzle-kyc.repository.ts` | 1 failed (real Postgres) |
| N25 | `0728c5c0` | `dangerous-staff-actions.ts` | 1 failed |
| N21 | `714f58f9` | `clawback-fanout.ts` | 1 failed |
| N22 | `b456c12d` | `telephone-bid-booking-staff.service.ts` | 1 failed |
| N6 | `090a6112` | `redis-bridge.ts` | 1 failed |

## Commit by commit

- **`6d241379` N30, external lot-picture skip list.**
  - Correct. Each URL is now a bound parameter inside `array[...]::text[]`, so there is no row constructor and nothing is built into the SQL from the values. An empty list still adds no clause.
  - The integration test uses a non-empty `exclude`, as the audit asked.
- **`072affe9` N18, currency on single-invoice payments.**
  - Correct, and it fails safe: a missing or non-GBP currency becomes unapplied money and is never captured.
  - The hard-coded `"gbp"` matches the platform invariant (invoices are GBP everywhere in `services`).
  - Nit: reusing the reason `amount_mismatch` means finance can't tell a currency mismatch apart in the unapplied-money queue. A `currency_mismatch` reason, or a metric label, would help.
- **`c4e2f689` N16, the reinstate revert is now guarded.**
  - It fixes the reported path.
  - It reads and then writes (`findById`, then `updateStatus`). The audit asked for a conditional write (`WHERE status = 'pending'`). The repository already does that elsewhere (`holdOpenForManualReview` uses `inArray(payment.status, …)` and `returning`).
  - After `38ff6d2a`, a committed capture no longer throws into this catch, so the remaining window is small. Still, this is a money path; use the atomic form (see recommended fix 1).
- **`38ff6d2a` N16/N17, follow-ups after a committed capture.**
  - Correct. `capture()` now runs `afterCommit` through the shared `runAfterCapture`. It reports with error severity and the `payment_after_capture_failed` metric, and never throws.
  - The `input.tx` path still hands `afterCommit` back to the caller, as before.
  - The production container passes `errorReporter`. The integration-test constructors fall back to `console.error`, which is acceptable.
  - Nit: the constructor now takes 10 positional parameters, several of them optional. An options object would be safer the next time a dependency is added.
- **`14919c20` N8, outbid maximums leave KYC exposure.**
  - Correct. The new condition is `is_winning OR max_auto_bid_amount > current_price`. With proxy pricing, a non-leading maximum can only reach the price on a tie, and a tie is outbid, so the strict `>` is right.
  - The scheduled absentee branch of the query is unchanged.
  - The test is a real-Postgres integration test.
- **`0728c5c0` N25, step-up for Xero sync and job-queue operations.**
  - The API side is correct. All eight paths match real routes (`admin/finance.routes.ts`, `admin/failed-jobs.routes.ts`, `admin-queues.ts`). The refusal test covers them.
  - **Blocking:** the web callers don't handle the new refusal. See below.
- **`714f58f9` N21, clawback notice payload.**
  - Correct. The production producer (`packages/finance-runtime/src/stripe/connect-transfer-initiation.service.ts:172`) sends `netAmount` (a numeric column read as a string) and `currency`, so real events pass the schema.
  - Validation runs before any email, so a retry can't send a duplicate.
  - A throw stops the notification fan-out until `projectorFailureRecorder` decides to skip the event. That is the existing policy for any failing event, and the audit asked to alert rather than send.
  - The seed event is fixed.
- **`b456c12d` N22, approval records the actor and both limits.**
  - Correct. The actor goes in the event envelope's `actorUserId`, and the old and new maximums go in the payload.
  - The audit's second half ("consider limiting approval to `auction.manage`") is neither fixed nor listed as skipped.
- **`090a6112` N6, `bid.proxy_cancelled` goes to the bidder's room only.**
  - Correct. `lotLiveDeliveries` sends nothing to the lot room for this type, the early `return` skips the generic room emit, and the test asserts that the only target is `user:<id>`. A message that fails validation is no longer emitted anywhere, which fails closed.
  - The web client does not consume `proxy_cancelled`, so nobody loses a frame they relied on.
- **`fcefcee1` N33, per-file fixture ids.**
  - Fine. The bid-eligibility legal-entity ids are now unique. The ids that `sale-ending` and `emergency-lot-add` still share sit in different tables (an entity id in one file is a sale id in the other), and the three files pass together.

## Blocking issue: N25 breaks the finance UI for anyone past the 15-minute step-up window

- The staff step-up lasts `STAFF_STEP_UP_MAX_AGE_SECONDS = 900`.
- After this PR the API answers 403 `step_up_required` for these routes, but the web server actions don't recognise it:
  - `apps/web/src/lib/actions/admin/admin-failed-jobs.ts` `decide()` turns any non-OK answer into `actionFailure(fallback, …, res.status)`. This affects retry, discard and restore.
  - `apps/web/src/lib/actions/admin/admin-payments.ts` `adminPaymentXeroSyncResultAction` returns `actionFailure(r.message, …)`. The other actions in the same file use `stepUpErrorCode(r)` and `redirectToStaffReauth`.
- Finance staff more than 15 minutes into a session get a generic "couldn't retry" or "Xero sync failed" message, and no re-authentication prompt, on almost every attempt.
- The job-queue routes have no web caller, so they need no web change.
- No CI guard pairs entries in `DANGEROUS_STAFF_ACTIONS` with web handling, which is how this slipped through.

## Skipped and deferred lists

These are reasonable overall, with the notes below.

- **N7, N10, N11, N12, N23, N24, N26, N31.** Each needs a secret rollout, a UI change, a contract or versioning decision, a migration, new event types, or a policy or product decision. Those are fair reasons.
- **N28.** Fine to skip. It is the same item as the auth audit's N-P2-1, which #1731 defers. Track it once.
- **N29.** Correct: the document is in #1702, not on `main`. Leave a comment on #1702 instead of dropping it.
- **N19 is mislabelled.** It sits under "plausible or unmeasured", but it is a concrete finding from code reading: a Stripe call while the payment row is locked. Deferring it is fine. Call it a confirmed P2 in the next batch.
- **N22's `auction.manage` half** is missing from the lists. Add it to "Skipped (policy)".
- **N9, N13, N14, N15, N20, N27, N32.** These are reasonable to defer until there is a reproducing test or a load measurement.

## Required fixes

1. **N25, failed jobs.** In `admin-failed-jobs.ts` `decide()`, add `if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();` before the `!res.ok` branch, as `admin-deliveries.ts:132` does. Make sure the failed-jobs dialogs (`use-failed-job-actions.tsx`) act on `STAFF_STEP_UP_REQUIRED` and send the person to re-authenticate. Add an action test with a 403 `step_up_required` answer.
2. **N25, Xero sync.** In `adminPaymentXeroSyncResultAction`, do the same as the other actions in that file: `if (stepUpErrorCode(r)) await redirectToStaffReauth("/admin/payments");` before the generic failure, or return `stepUpRequiredFailure()` if the caller is a client component that handles it. Add a test.

## Recommended (not blocking)

1. **N16.** Replace the read-then-write in `reinstateBlockedCapture` with a conditional update. For example, add `cancelIfPending(id)` to the payments repository, updating `WHERE id = $1 AND status = 'pending'` with `RETURNING`, and use it there.
2. **N18.** Use a distinct unapplied-money reason or metric for a currency mismatch.
3. **N19 and N22.** Fix the deferred and skipped lists as described above.

Verdict: FIX FIRST

## Fixes after review

1. **N25, failed jobs.** `decide()` in `admin-failed-jobs.ts` now returns `stepUpRequiredFailure()` for a 403 `step_up_required`, before the generic failure. `useFailedJobActions` passes that result to `useAdminStepUp`, so retry, discard and restore open the "Confirm it's you" dialog. Tests: an action test for retry, discard and restore plus a non-step-up failure, and a list test that a refused retry opens the dialog instead of the generic failure.
2. **N25, Xero sync.** `adminPaymentXeroSyncResultAction` returns `stepUpRequiredFailure()` when the API refuses with the step-up code. Its caller is a client component, so `PaymentQuickView` now uses `useAdminStepUp` and opens the dialog. Tests: an action test and a panel test.
3. **CI `api vitest (1/2)`.** Root cause: the N18 currency check (`072affe9`) sends a payment intent with no or non-GBP currency to unapplied money. 11 tests in `stripe-payment-webhook.service.test.ts` built intents with no `currency`, so they no longer reached capture. The handler is right; the fixtures now set `currency: "gbp"`. The suite passes (43 tests).

Each new test fails with its source change reverted (6 failures across the new and changed test files).

Checks: tsc (web, api, worker), biome, all `ci:verify` guards, web admin, auth and actions suites (1822 tests), and the api webhook and capture suites, all with `--maxWorkers=2`. No store, SQL or worker code changed, so the worker role-contract suites were not affected. The integration files in the webhook folder skip without `DATABASE_URL`, which was not set in this run. Main was merged into the branch (clean).

Not done (recommended, not blocking): the atomic `cancelIfPending` for N16, a distinct unapplied-money reason for a currency mismatch (N18), and the skipped-list corrections for N19 and N22.

## Final recheck

I checked only the blocking N25 issue, "Required fixes", "Fixes after review" (including the CI fix for `api vitest (1/2)`) and the merge with main, at head `fb8bfa14`. That head includes the merge of `origin/main` at `94e175c1`, and the branch is not behind main. The runs used `--maxWorkers=2`, with real Postgres 16 and Redis where a suite uses them.

**Required fix 1, failed jobs (fixed)**
- `decide()` now checks `isStaffStepUpResponse(res)` before `!res.ok`. That check reads a clone of the response, so the body stays readable.
- `useFailedJobActions` routes a refused retry, discard or restore through `useAdminStepUp`, and `stepUp.dialog` is rendered with the dialogs.
- With `admin-failed-jobs.ts` put back to its pre-fix version, 3 tests fail (retry, discard and restore return `step_up_required`).
- With `use-failed-job-actions.tsx` put back, 1 test fails: "asks the person to sign in again when the API wants a fresh staff sign-in".
- Only retry is covered at the UI level. Discard and restore are covered at the action level. This is a nit.

**Required fix 2, Xero sync (fixed)**
- `adminPaymentXeroSyncResultAction` returns `stepUpRequiredFailure()` when `stepUpErrorCode(r)` is set.
- `PaymentQuickView` passes that result to `stepUp.handle`.
- With `admin-payments.ts` put back, 1 test fails. With `payment-quick-view.tsx` put back, 1 test fails.
- On the head, all 4 files pass: 36 tests.

**CI fix (correct)**
- With the pre-fix fixtures in `stripe-payment-webhook.service.test.ts`, 11 of 43 tests fail. These are the intents with no currency that the N18 check now sends to unapplied money.
- With `currency: "gbp"` all 43 pass. The handler was not weakened.
- I also ran the webhook integration folders against real Postgres, since the notes said they had skipped: `src/services/stripe-webhook`, `src/test/webhook-duplicate-delivery` and `src/routes/webhooks`, 17 files and 219 tests, all passed.

**Merge with main.** The merge `f00d5da2` is clean: the combined diff is empty. `turbo run typecheck --filter=@auction/web` (34 tasks), api `tsc` and `biome check` on the 31 changed TS files are clean.

**CI on `fb8bfa14`.** All checks are green: `static-checks`, `test`, both `api vitest` shards, all 8 `web vitest` shards, `worker-role-contract`, `browser-gates`, `account-browser-gates`, `build` and `ci-result`. `art-browser-gates` was skipped by path filter.

**Still open, as recorded (recommended, not blocking)**
- `cancelIfPending` for N16.
- A distinct unapplied-money reason for a currency mismatch (N18).
- The N19 and N22 list corrections.

Verdict: SHIP
