# Review: PR #1727 (fix/r2-aml-hold-blocks-capture)

Reviewed head `618d6f99` against base `a38933a9` (origin/main). Scope: round-2 audit finding **N3**
(an AML hold or sanctions block set after a checkout opens does not stop the capture), from
`audit.md` on `review-notes-audit-r2-bid-money-staff`.

## What the PR changes

- `packages/finance-runtime/src/payment-eligibility.gate.ts` adds `IPaymentCaptureGate.captureBlock`.
  It applies the account rule (`check`) first. Then, for the payer plus any `alsoUserIds`, it reads
  `IAmlHoldStore.getHold`, and any status other than `none` (`hold` or `blocked`) gives
  `{ kind: "held", reason: "aml_hold" }`. `check()` is unchanged, so buyer-facing callers never see
  a compliance hold.
- `createPaymentEligibilityGate` now requires `amlHolds`. The API container
  (`create-payments-services.ts`) and the worker (`create-worker-stale-payment-expiry.ts`) pass
  `DrizzleAmlHoldStore`.
- These callers switch to `captureBlock`:
  - the single-invoice `PaymentIntentSucceededHandler.holdReason`, with
    `alsoUserIds: [row.buyerId]`;
  - `PaymentGroupSettlementService.accountBlock`, with the payer only;
  - `HeldInvoiceCheckouts.isHeld`, the sweep.

## Correctness, path by path

**Single invoice (`payment-intent-succeeded.handler.ts`).** A hold on the payer
(`paidByUserId ?? buyerId`) or on the winner (`buyerId`) now returns `aml_hold`, and
`toManualReview` keeps the money with the invoice in `requires_manual_review`. Nothing is captured,
so collection and payout never start.
- `aml_hold` is an existing `ManualReviewReason` (it is already used by the #1715 orchestrator
  path), so the stored reason, the staff UI filters and the finance release path all handle it
  already.
- A failed hold read throws before the transaction, so Stripe retries. The check fails closed.

**Pay several (`payment-group-settlement.service.ts`). Incomplete.** `accountBlock` calls
`captureBlock({ payerUserId: group.createdByUserId, buyerLegalEntityId })` with **no
`alsoUserIds`**.
- Checkout for the same group (`pay-several.service.ts` `complianceHold`) checks the payer **and
  each lot's winner** (`pay_several_winner_on_hold`). The single-invoice handler and the PR
  description ("and of the lot's winner, where it is someone else … used by every path") both say
  the winner is covered.
- Failure: an organisation's finance member opens a Pay several checkout for lots won by a
  colleague. Screening then puts that colleague on hold. The succeeded webhook checks only the
  payer, captures every member invoice and marks the group paid. That is exactly the N3 outcome,
  for the case the round-1 finding called out (payer is not the winner).
- The sweep partly hides this. `groupHasHold` checks the member payers and may close the session
  first, but it only runs with the stale-payment expiry job. The PR itself says the server-side
  refusal is what stops capture in between, so the webhook path must be complete.

**Sweep (`held-invoice-checkouts.ts`).** `isHeld` now treats an AML hold as held, so open sessions
and unfunded intents of held invoices and groups are closed through the existing
`closeAndRead`. That extends #1715, and the #1715 tests still pass.
- Gap (minor): `listUnpaidWithCheckout` returns only `payerUserId`, so a winner-only hold on a
  single invoice is not swept. The capture gate still catches it through `alsoUserIds`, so this is
  not blocking.

**Hold set → invoices moved to review immediately** (the audit's first fix bullet). Not done. The
PR relies on the capture refusal plus the next sweep. I accept this: capture is refused at once,
and a new checkout is already refused by `issueCheckoutForPendingPayment`. Say so in the N3
tracking.

## Money and concurrency

- The hold is read in `holdReason` **before** the payment lock and transaction (line 44, the same
  as the existing account check). A hold written in the gap between that read and the capture is
  not seen. The window is milliseconds, and `setHold` does not touch invoices, so it is acceptable.
  Note it as residual risk.
- Group settlement reads `accountBlock` before its transaction as well. Same note.
- No double capture or new lock order was introduced. The money is applied once, to manual review.

## Security and compliance

- `check()` stays free of compliance state, and the new gate test asserts that. The buyer's manual-review
  email (`payment-manual-review-buyer-notice` in
  `apps/worker/src/projectors/notification-fanout/manual-review-fanout.ts`) does not include the
  reason. `payment_group.settlement_refused` with reason `account_aml_hold` is staff-only, and its
  reason field is already on the PII allowlist. I found nothing new that tells the buyer about the
  hold.
- Fail-open risk: `PaymentEligibilityGateOptions.amlHolds` is **optional**. A gate built with
  `new PaymentEligibilityGate(...)` and no store silently skips compliance holds.
  `createPaymentEligibilityGate` requires it, and the only direct construction
  (`apps/api/src/services/payment.service.ts:220`, a fallback) is used as `IPaymentEligibilityGate`
  for `check` only. So this is not exploitable today, but it is a trap for later callers.

## SOLID and design

- The narrow `IPaymentCaptureGate` port is good (ISP). `IHeldEligibility` becomes an alias of it,
  which is fine.
- The hold read duplicates `AmlSettlementCompliancePolicy.peek`'s AML branch
  (`packages/finance-runtime/src/settlement-compliance.policy.ts`): both read `getHold` and test for
  `status !== "none"`. That is two definitions of "on hold" in one package. Prefer injecting the
  existing policy (`peek`, AML part only), or extracting one shared `isOnAmlHold(hold)` predicate.

## Tests that fail without the fix (verified)

These were run against a local Postgres 16, migrated with `db:migrate` and `db:roles`.

- With the PR as is, all of these pass:
  - `finance-runtime`: the gate and payment-expiry tests (54 tests);
  - the worker's `create-worker-stale-payment-expiry.test.ts`;
  - `apps/api`: `stripe-webhook/**`, `stripe-payment-webhook`, `payment-group/**`,
    `checkout-orchestrator` and `stripe-payment-gateway` (21 files, 316 tests, including the race
    integration).
- With only the hold check in `captureBlock` disabled (rebuilt), these fail:
  - three `PaymentEligibilityGate.captureBlock` cases (payer hold, payer block, winner hold);
  - `payment-intent-succeeded.race.integration … an AML hold set after the checkout opened keeps
    the money out of capture`.
- Restoring the check makes them pass again.
- The handler, webhook-service, group and sweep unit tests mock `captureBlock` directly, so they
  check how a hold result is routed, not the hold detection itself. No test covers a group whose
  member's winner (not the payer) is on hold, which is why the gap above was missed.
- `tsc --noEmit` passes for `finance-runtime` and `apps/api`, and `biome check` is clean on the 20
  changed files. The `apps/worker` tsc errors here come only from the unbuilt
  `@auction/image-processing` package in this environment, not from this diff.

## #1714, #1715 and #1716 behaviour

- **#1715:** `stripe-payment-gateway.test.ts`, `checkout-orchestrator.test.ts` and
  `held-invoice-checkouts.test.ts` all pass. Revoking still expires every open session, and
  account-rule holds still close checkouts.
- **#1714 and #1716:** this diff does not touch them. It touches no lot-lifecycle or bidding code.

## Fixes required before merge

1. **Check each member's winner in group settlement.** In
   `apps/api/src/services/payment-group/payment-group-settlement.service.ts`, `accountBlock`
   should load the group's member invoices and pass their winners. Do this with the member's
   `buyer_id`: add `buyerId` to `PaymentGroupMember` in
   `packages/persistence/src/interfaces/payment-group.repository.ts` and its Drizzle query, or use a
   small reader that returns the member winners. Then call:
   ```ts
   captureBlock({ payerUserId: group.createdByUserId, buyerLegalEntityId: group.buyerLegalEntityId,
                  alsoUserIds: members.map((m) => m.buyerId) })
   ```
   This matches `pay-several.service.ts` `complianceHold`.
2. **Test the group case.** Add a test in `payment-group-settlement.service.test.ts`: the payer is
   clear and one member's winner is on hold, so the result is `account_aml_hold`, nothing is
   captured, and `captureBlock` is called with that winner in `alsoUserIds`. Ideally also add a
   Postgres case next to the single-invoice race integration test, using the real gate.
3. **Make the hold store required.** In `packages/finance-runtime/src/payment-eligibility.gate.ts`,
   make `amlHolds` required in `PaymentEligibilityGateOptions`, or make `captureBlock` throw when
   it is absent. Either way, a gate without the store fails closed instead of silently skipping
   holds. Update the `payment.service.ts` fallback accordingly.

Recommended, not blocking:

- Reuse one AML-hold predicate shared with `AmlSettlementCompliancePolicy`.
- Return the winner from `listUnpaidWithCheckout` so that the sweep also closes single-invoice
  checkouts whose winner is the one on hold.
- Record the read-before-lock window and the "on the next sweep, not immediately" behaviour as
  residual risk in the N3 tracking.

Verdict: FIX FIRST

## Fixes after review

Fixed on `fix/r2-aml-hold-blocks-capture`, each with a test that fails without it (verified by removing the change):

1. **Group settlement checks each member's winner.** `PaymentGroupMember` now carries `buyerId` (added to the Drizzle member query). `accountBlock` loads the group's members and passes their winners as `alsoUserIds` to `captureBlock`, matching checkout's `complianceHold`.
2. **Group tests.** Unit test in `payment-group-settlement.service.test.ts`: payer clear, one winner on hold gives `account_aml_hold`, nothing captured, and the winners are passed to `captureBlock`. Real-Postgres test in `payment-group.integration.test.ts` with the real gate and `DrizzleAmlHoldStore`: the group stays unpaid and no invoice is captured. The persistence integration test also asserts `listMembers` returns the winners.
3. **Hold store can no longer be skipped.** `captureBlock` throws `payment_capture_gate_aml_holds_missing` when the gate has no hold store (`check()` is unchanged, so the `payment.service.ts` fallback, which only calls `check`, still works; its comment now says so). Test added in `payment-eligibility.gate.test.ts`. The group integration test gates now use the hold store.

Checks run against local Postgres 16 (migrated, roles applied): `tsc` for finance-runtime, persistence and api (worker only shows the known unbuilt `@auction/image-processing` errors); `biome check .`; `lint:deps`, `lint:layers`, `lint:test-mocks`, queue registry; finance-runtime suite; persistence payment-group suites; api `payment-group`, `stripe-webhook` and `payment` suites including integration; worker stale-payment-expiry test. All pass.

Not done (recommended items): shared AML-hold predicate, winner in `listUnpaidWithCheckout`, residual-risk notes in the N3 tracking.

## Final recheck

Rechecked head `041e2270` (fix commit on top of `618d6f99`). Scope: only the three items under
"Fixes required before merge" and the "Fixes after review" section. Run against local Postgres 16
(migrated with `db:migrate`, roles applied with `db:roles`); Stripe is mocked in these suites.

**1. Group settlement checks each member's winner — correct.** `PaymentGroupMember.buyerId` is
added to the interface and to `MEMBER_COLUMNS` in the Drizzle repository (`payment.buyer_id` is not
null, so the type is accurate). `accountBlock` loads `listMembers(groupId)` and passes
`members.map((m) => m.buyerId)` as `alsoUserIds`, matching checkout's `complianceHold`.
- Without the `alsoUserIds` line: the new unit test, the updated "settles every invoice" test and
  the new Postgres test (`keeps a group unpaid when the payer is clear but a lot's winner is put on
  an AML hold`) fail (3 failures). Restored: pass.
- Without `buyerId` in the Drizzle member query (persistence rebuilt): persistence `tsc` fails, the
  persistence integration assertion on `listMembers` fails, and the api Postgres group test fails.
  Restored and rebuilt: pass.

**2. Group tests — present and meaningful.** The unit test asserts `account_aml_hold`, no capture,
one refusal record, and that `captureBlock` received the winners. The Postgres test uses the real
`PaymentEligibilityGate` with `DrizzleAmlHoldStore`, puts only a non-payer winner on hold, and
asserts the group stays `processing` and both invoices stay `authorized`. Its `finally` block clears
the hold and restores the fixture.

**3. Hold store can no longer be skipped — correct.** `captureBlock` throws
`payment_capture_gate_aml_holds_missing` before any check when the gate has no hold store, so it
fails closed. `check()` is unchanged. Every production `captureBlock` caller (API container, worker
sweep) builds its gate with `createPaymentEligibilityGate`, which requires `amlHolds`. The
`payment.service.ts` fallback and the routes test gate are typed and used for `check` only.
- Without the throw: `fails closed when the gate has no hold store` fails. Restored: pass.

**Regression (fixed head, `--maxWorkers=2`):**
- `finance-runtime`: whole suite, 268 passed (4 skipped: the Redis-only Zoho limits test, unrelated).
- `persistence`: `drizzle-payment-group` suites, 26 passed (Postgres).
- `apps/api`: `payment-group`, `stripe-webhook`, `payment`, `payment.service`,
  `payments.organisation-checkout` routes, 48 files, 523 passed, including the payment-group and
  single-invoice race integration tests against Postgres.
- `apps/worker`: `create-worker-stale-payment-expiry`, 3 passed.
- `turbo build` (tsc) for api, worker and their dependencies succeeds on the fixed head.

The recommended, non-blocking items (shared AML-hold predicate, winner in `listUnpaidWithCheckout`,
residual-risk notes in the N3 tracking) are still open, as the author states. They do not block
merge.

Verdict: SHIP
