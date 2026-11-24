# Review: PR #1715 (payment races: duplicate `payment_intent.succeeded`, revoked checkout sessions; audit bid P1-7 / P1-8)

Reviewed head: `114f8bcd` (two commits on top of `9cd61ee3`).
Audit inputs: `review-notes-audit-bid-journey:audit.md` (P1-7, P1-8). `review-notes-audit-auth-account` and `review-notes-audit-payments-staff` have no finding for this area. Payments-staff mentions unapplied money in its "Checked" notes, and nothing there conflicts with this PR.

## Summary

The P1-7 race is closed. The succeeded handler now claims the event, takes `FOR UPDATE` on the payment row (the same lock that refunds, the group settlement and the capture paths take), and decides on the row it has just re-read. A capture that applies nothing now records unapplied money; before, it was swallowed. The "Pay several" settlement locks the member payment rows (`lockInTransaction`, ordered by id), so the single path and the group path serialise on the same row and cannot deadlock. A real-Postgres race test proves the second event becomes an `invoice_already_paid` finance task. It fails when the fix is reverted.

P1-8 is only partly closed:
- Revoking now expires every open session in the session ledger. This fixes the card case, where a session has no payment intent yet.
- Money arriving for an invoice in `requires_manual_review` with nothing recorded against it is no longer captured.

The new guard has a gap. It exempts any intent already written on the row, but the bank-transfer rail, and a card session that returned an intent, write their intent at session creation. That money is still captured over a compliance hold, which is the exact P1-8 outcome. I confirmed this with a real-Postgres probe. Two smaller ordering and failure-handling problems in the revoke path also leave late payments exposed.

No migration. tsc, biome, every static guard and the affected suites pass. The only full-suite failures (3 integration tests in seller proceeds / agreements) are environmental, a missing `api_app` DB role locally, and fail identically on the base commit.

## Findings

1. **A held invoice whose checkout recorded its intent at creation is still captured.** `apps/api/src/services/stripe-webhook/payment-intent-succeeded.handler.ts:134-149`
   - **Cause.**
     - The manual-review branch is skipped when `isRecordedMoney(paymentRow, pi, charge)` is true.
     - `isRecordedMoney` is true whenever `row.stripePaymentIntentId === pi`.
     - `bank-transfer-checkout.rail.ts:82` and `card-checkout.rail.ts:72` write the session's intent onto the row when the checkout opens, so there is no money yet.
     - The row therefore falls through to `paymentCapture.capture()`, which accepts `requires_manual_review`.
   - **Scenario.**
     1. A buyer opens a bank-transfer checkout. The row gets `pi_x`.
     2. An AML or settlement hold moves the invoice to `requires_manual_review` (`checkout-orchestrator.ts:135-136`).
     3. The revoke's intent cancel fails, or cannot take effect because the intent is already part-funded or processing. The error is only reported.
     4. The transfer completes and `payment_intent.succeeded` for `pi_x` arrives.
     5. The invoice is captured and fulfilment runs, over the hold.
   - **Proof.** I added a probe case locally to `payment-intent-succeeded.race.integration.test.ts`: a `requires_manual_review` row with `stripePaymentIntentId = pi`, then a succeeded event for `pi`. Result: `action: "payment_intent_succeeded"`, `status: "captured"`. Expected `payment_intent_succeeded_held` and the row left in review. The probe was not pushed.
   - **Fix.** The webhook never captures from `requires_manual_review`. Finance releases the invoice (`releaseManualReviewForCapture`), or captures it with "Capture and process".
     - Same intent, or no intent recorded: use `toManualReview`. `applyHeldMoneyInTransaction` already accepts the same intent through its `coalesce(...) = pi` clause, and records the charge.
     - A different intent already recorded: record it as unapplied (`invoice_already_paid`).
     - This is the condition I tried locally. All 538 tests in stripe-webhook, payment, payment-group and the webhook service pass with it, plus the probe:
       ```ts
       if (paymentRow.status === "requires_manual_review") {
         recordMoneyPathEvent("stripe_succeeded_for_invoice_in_manual_review");
         if (paymentRow.stripePaymentIntentId && paymentRow.stripePaymentIntentId !== paymentIntent.id) {
           return this.unapplied(tx, paymentRow, paymentIntent, chargeId, "invoice_already_paid");
         }
         return this.toManualReview(tx, paymentRow, paymentIntent.id, chargeId, hold ?? "finance_release_required");
       }
       ```
     - Add the probe as a permanent integration test.

2. **The compliance hold is written after the revoke, and without a guard, so a payment completing during the revoke is captured and then over-written.** `apps/api/src/services/payment/checkout-orchestrator.ts:135-136`
   - **Cause.** `promotePendingToComplianceManualReview` revokes first, then calls `payments.updateStatus(paymentId, "requires_manual_review")`, an unconditional `UPDATE ... WHERE id = ?`.
   - **Scenario.**
     1. The buyer completes the card session while the revoke is running. `expireCheckoutSession` leaves a `complete` session alone.
     2. The succeeded webhook arrives before `updateStatus`, sees `pending`, and captures.
     3. `updateStatus` then sets the captured invoice back to `requires_manual_review`.
     4. The money is taken and fulfilment has run, but the hold looks in force and the row no longer says it was paid.
   - The new handler guard cannot help here, because the status changes only after the revoke. The unguarded write is the audit's P2-7, but here it is on the P1-8 path this PR claims to close.
   - **Fix.**
     - Write the hold first, with a guarded transition (`pending`/`authorized` → `requires_manual_review`, checked against the row count).
     - Then revoke. Any late money now meets the handler's manual-review branch (after finding 1).
     - If the transition matches no row (already captured), do not publish `payment.requires_manual_review`.

3. **One session that fails to expire skips the intent cancel.** `apps/api/src/services/stripe/stripe-payment-gateway.ts:375` and `:407-420`
   - **Cause.** `expireRecordedSessions` tries every session, but then throws before `revokeOpenCheckoutForPayment` reaches `expireOpenSessionsForIntent` / `cancelPaymentIntent`, or the `paymentIntents.search` fallback.
   - **Scenario.** A ledger session fails transiently, for example after Stripe retries run out. The bank-transfer intent recorded on the row is then never cancelled. The failure is logged as `stripe_checkout_revoke_failed`, but the intent stays fundable. After finding 1, that money is held rather than captured. Today it is captured.
   - **Fix.** Run every step (ledger sessions, intent sessions, intent cancel or search), keep the first error, and throw it at the end, the same way the ledger loop already does for sessions. Add a gateway test: one ledger session throws, and `paymentIntents.cancel` is still called.

## Nits

- **The race test does not prove the row lock.** With `lockPaymentInTransaction` removed from `lockedPayment`, every handler test, unit and integration, still passes, because the `captured === false` backstop records the unapplied money anyway. A case where only the lock matters: two concurrent succeeded events for a `requires_manual_review` invoice with no money. Without the lock, the second one's `applyHeldMoneyInTransaction` re-evaluates after the first commits, matches 0 rows and throws `held_money_not_applied`, so the webhook returns 500. Add that as a barrier test.
- **Layering.** `StripePaymentGateway` (a Stripe adapter) now owns ledger bookkeeping (`listSessions`, `markClosed`), and it duplicates what `HeldInvoiceCheckouts.close` already does. The audit suggested reusing that. A single "close this invoice's checkouts" service used by revoke, the held sweep and expiry would keep one rule in one place. This does not block shipping.
- **Second pool connection under the lock.** `lockedPayment` locks in `tx`, then re-reads through the pool (`payments.findById`), so it holds a second connection while holding the lock. Under a burst of webhooks for one invoice, the waiters hold transaction connections while the lock holder needs another. The capture service already does the same, so this is not new, but a `findByIdInTransaction` would remove the risk.
- **Two reads where one would do.** `unappliedWhenNotCaptured` re-reads the row although it is already locked; the `paymentRow` from `lockedPayment` would do, except for a capture-time status change, and the lock prevents that.

## Checked and correct

- **The P1-7 race.**
  - Claim, then lock, then branch on the locked row, all in one transaction.
  - The amount-mismatch, terminal, paid-twice and hold branches now all read the locked row.
  - `captured === false` with money that is not recorded becomes unapplied with the right reason (`invoice_refunded` / `invoice_cancelled` / `invoice_already_paid`).
  - A replay of the recorded money creates no task.
- **Interaction with "Pay several".**
  - `PaymentGroupSettlementService.settle` locks the group, then the member payment rows `FOR UPDATE ORDER BY id`. The single path locks one payment row, so there is no lock-order inversion.
  - If the single path wins, the group's `captureInTransaction` finds the row captured. It throws and rolls back, then on retry `decidePaymentGroupSettlement` refuses and raises the alert. This behaviour is unchanged.
- **`applyHeldMoneyInTransaction`.**
  - The new `requires_manual_review` arm only matches when no intent is recorded or the same intent is recorded (`coalesce(nullif(pi,''), new) = new`).
  - A different intent matches 0 rows, so held money is never overwritten. The persistence integration test covers this.
- **Revoke.** Every unclosed ledger session is expired. `complete` sessions are left for their own succeeded event, and `markClosed` is only called on `expired`. All sessions are tried before the error is raised.
- **Wiring and mocking.**
  - `StripePaymentGateway` is constructed in one place only (`create-payments-services.ts:240`), and that place passes the ledger.
  - The Stripe mocks follow the existing `injectStripeClient` / `noopStripeFactory` pattern.
- **Tests fail without the fix.** I reverted the handler, gateway and repository changes locally and re-ran:
  - 7 api tests failed: 3 race integration tests, the 2 gateway ledger tests, the handler "capture applies nothing" test, and the webhook-service manual-review test.
  - 1 persistence integration test failed.
- **Migrations.** None.

## Commands run

```
git fetch origin main review-notes-audit-* pull/1715/head:pr1715
service postgresql start; createdb auction_test; pnpm install --frozen-lockfile
pnpm --filter "@auction/db..." build && pnpm --filter @auction/db db:migrate
pnpm turbo run build --filter="@auction/api^..."
pnpm exec biome check .                      # 0 errors (3 existing warnings in packages/staff-ui, unrelated)
pnpm turbo run typecheck --filter=@auction/api --filter=@auction/persistence --filter=@auction/worker   # pass
every ci:verify guard: lint:ui-guardrails lint:client-boundary lint:admin-capability-drift lint:deps lint:layers
  lint:web-guardrails lint:web-hop-links lint:lib-admin-boundaries lint:staff-legacy-shell lint:bid-public-kit
  lint:web-barrel-imports lint:datetime lint:staff-route-composition lint:z-schema-transform lint:e2e-portfolio
  lint:e2e-tags lint:test-mocks lint:client-copy lint:brand-name lint:seller-commission lint:compositor
  lint:route-js-budget ci:shop-architecture ci:seo-migration ci:docker-patches ci:identity-boundary
  ci:identity-extractability ci:identity-exit-criteria scripts/lint-queue-registry.mjs   # all pass
DATABASE_URL=... vitest run --maxWorkers=2 src/services/{stripe-webhook,stripe,payment-group,payment} src/services/stripe-payment-webhook.service.test.ts  # 68 files, 700 tests pass
DATABASE_URL=... (apps/api) vitest run --maxWorkers=2        # 790 files: 789 pass, 1 fail (record-signed-agreement: `set local role api_app` fails, local DB has no app role; fails identically on base 9cd61ee3)
DATABASE_URL=... (packages/persistence) vitest run --maxWorkers=2   # 190 files: 187 pass, 1 skipped, 2 fail (consignment-agreement-versions, staff-seller-proceeds reader: same `api_app` role error; fail identically on base)
revert-to-prove: git diff <base> pr1715 -- <handler, gateway, payment repo> | git apply -R; re-ran suites (8 failures, listed above); restored
lock-only probe: removed lockPaymentInTransaction from lockedPayment -> all handler tests still pass (see Nits); restored
finding-1 probe: local integration case -> captured; candidate fix -> 538/538 pass; not pushed
```

Verdict: FIX FIRST

## Fixes after review

Branch `fix/bid-payment-races`, main merged in (`ad1a3659`). Fix commits: `5ee8ab8c` (findings and nits), `235ee316` (duplicate-delivery fixture wiring).

1. **Held invoice whose intent was written at checkout creation was captured** — fixed in `5ee8ab8c` as proposed. The handler never captures from `requires_manual_review`: a different recorded intent becomes unapplied money; the same or no intent keeps the money in review. One refinement: a replay of money the review invoice already holds (same intent and charge recorded) is a no-op, so it does not republish `payment.requires_manual_review`. Evidence: your probe is now a permanent integration test (fails on the old handler: `payment_intent_succeeded` instead of `_held`), plus handler unit tests for the creation-time intent, a different intent, and the replay (two fail without the fix).
2. **Compliance hold written after the revoke, unguarded** — fixed in `5ee8ab8c`. New `holdOpenForManualReview` (pending/authorized only, row-count checked) runs first, then the revoke. If it matches nothing and the invoice is not already in review, no revoke and no `payment.requires_manual_review` event. Evidence: unit tests "writes the hold before it revokes" and "announces no hold for a captured invoice" fail without the fix; a persistence integration test covers which statuses match.
3. **One failing session skipped the intent cancel** — fixed in `5ee8ab8c`. Every step (ledger sessions, intent sessions, cancel or search) is attempted; the first error is raised at the end. Evidence: gateway test "still cancels the recorded intent when a ledger session fails to expire" fails without the fix.
- **Nit, race test did not prove the lock** — fixed: new integration test with two events racing on a review invoice with no money (barrier). Removing the lock makes it fail; with it, one is held and one is a finance task.
- **Nit, second pool connection** — fixed: `findByIdInTransaction` on the payment repository; the handler reads under the lock on the transaction connection.
- **Nit, two reads** — fixed: `unappliedWhenNotCaptured` uses the locked row. One handler unit test that simulated a status change between reads was updated, since the lock rules that out.
- **Nit, layering (gateway owns ledger bookkeeping)** — not changed. Merging revoke, held sweep and expiry into one "close this invoice's checkouts" service touches paths outside this PR and was flagged as non-blocking; better as its own change.

Evidence run: `tsc` api/persistence/worker pass; `biome check .` 0 errors (3 existing warnings); every `lint:*`/`ci:*` guard in `ci:verify` incl. `lint:e2e-tags` and the queue registry pass. Suites with `--maxWorkers=2`: the webhook-duplicate-delivery fixture failures were caused by this change (fixture lacked `findByIdInTransaction`) and are fixed in `235ee316` (68/68 pass). The other failures (api 1, persistence 2, worker 8) need an `api_app` DB role absent locally; the worker ones fail identically on the merge-base.

## Final recheck (head 235ee316)

Independent recheck of `fix/bid-payment-races` at `235ee316`. The branch merges cleanly with current `origin/main` (`e5ce9cd5`, 4 commits ahead of the PR base). No file overlaps, so nothing was merged or pushed to the PR branch.

### Findings

1. **A held invoice with an intent written at creation was captured.** Fixed. The handler no longer captures from `requires_manual_review` under any condition:
   - A different recorded intent becomes `invoice_already_paid`.
   - A replay of the money already held is a no-op.
   - Anything else goes to `toManualReview`.

   Reverting only `payment-intent-succeeded.handler.ts` to `ad1a3659` makes 3 tests fail: the integration test "money for the intent a checkout wrote on a review invoice at creation is held, never captured", and 2 handler unit tests (creation-time intent, replay no-op).
2. **The compliance hold was written after the revoke, without a guard.** Fixed. `holdOpenForManualReview` (`pending`/`authorized` only, row count checked) runs before the revoke. An invoice that is captured, cancelled or refunded is skipped, with no revoke and no event. Proof:
   - Reverting `checkout-orchestrator.ts` makes 5 tests fail: "writes the hold before it revokes the checkout", "announces no hold, and revokes nothing, for an invoice that was already captured", and 3 existing promote tests that now assert the guarded write.
   - Removing the status guard from `holdOpenForManualReview` makes the persistence integration test "holds only an invoice that is still open for manual review" fail.
3. **One failing session skipped the intent cancel.** Fixed. Every revoke step is tried, and the first error is raised at the end. Reverting `stripe-payment-gateway.ts` makes "still cancels the recorded intent when a ledger session fails to expire" fail.
- **Nit: the race test did not prove the row lock.** Fixed. With `lockPaymentInTransaction` removed from `lockedPayment`, the barrier integration test "two events racing on a review invoice with no money" fails. It passes with the lock.
- **Nits: second pool connection, and two reads.** Fixed. `findByIdInTransaction` reads under the lock on the transaction connection, and `unappliedWhenNotCaptured` uses the locked row.
- **Nit: layering.** Deliberately left, as agreed. It does not block shipping.

I checked the fix logic by reading the code:
- The manual-review branch now runs after the amount-mismatch, terminal and paid-twice checks, all on the locked row.
- The replay check requires a recorded charge, so the first arrival for a creation-time intent is always routed to `toManualReview`.
- `applyHeldMoneyInTransaction`'s same-intent `coalesce` arm accepts it.

### Regressions

None found. Every revert was local only and restored with `git checkout`. Nothing reverted was pushed.

### Commands run (head `235ee316`, Postgres 16, `DATABASE_URL` local)

```
pnpm install --frozen-lockfile; db build + db:migrate; turbo build --filter=@auction/api^...
pnpm exec biome check .                    # 0 errors, 3 existing warnings
turbo typecheck api/persistence/worker     # pass
every ci:verify guard incl. lint:e2e-tags, lint:test-mocks, lint:layers, ci:identity-*, lint-queue-registry   # all 29 pass
vitest --maxWorkers=2 stripe-webhook, stripe, payment-group, payment, stripe-payment-webhook.service, payment.service   # 68 files, 708/708 pass
race integration file (verbose)            # 6/6 pass, none skipped
apps/api full        --maxWorkers=2        # 789 files pass, 1 fail: record-signed-agreement (`set local role api_app`, role absent locally)
packages/persistence --maxWorkers=2        # 187 pass, 2 fail: consignment-agreement-versions, staff-seller-proceeds reader (same api_app role)
apps/worker          --maxWorkers=2        # 305 pass, 2 files fail: bid-refunds-books, payout-bills-books (api_app role missing / 22023); unrelated to this PR
revert-to-prove: handler, orchestrator, gateway, repo guard, row lock -> each fails its tests as listed above; restored
```

The environmental failures are the same set the earlier review and fix notes recorded on the base commit.

### Non-blocking observations

- In the narrow race where an invoice is captured between the pending check and `holdOpenForManualReview`, `promotePendingToComplianceManualReview` still returns `manualReviewReason` to the caller. The buyer may briefly see an "under review" response for an invoice that is actually paid. No money or state is affected. It is cosmetic.
- When the invoice is already in review, the promote path revokes again and republishes `payment.requires_manual_review`. This behaviour is unchanged from before the PR and is harmless.
- As the PR body says, the P1-8 Checkout-session behaviour has only been checked against mocked Stripe. A manual check in Stripe test mode before release is still advisable.

Verdict: SHIP

## CI fix

**Cause:** `worker-role-contract` failed in `worker-store-role-contract.integration.test.ts` ("reports the calls that never reached PostgreSQL") at the PR head. The PR adds `DrizzlePaymentRepository.applyHeldMoneyInTransaction`, and the probe called it with default arguments. Its `money` argument was missing, so the statement failed with `syntax error at or near ")"` before the privilege check ran, and the call counted as not proven.

**Fix:** Added an `ARGUMENTS` entry for `applyHeldMoneyInTransaction` that passes a transaction, the nil payment id and a payment intent and charge id, so the UPDATE runs as `worker_app`. No new `worker_app` grants were needed, and the guard is unchanged. The test now reports `not proven (0 of 368)`. Checked against Postgres 16 with the CI migrate, seed and roles steps: the 21 worker role-contract suites pass (711 tests), and tsc, biome, `lint:test-mocks` and `check-layers` pass.
