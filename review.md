# Review of #1734: `fix/r3-bid-money` (round-3 bidding, money and staff fixes)

- **Reviewed head:** `737ab14d` (6 commits on `origin/main` at `049241f9`). Reviewed 2026-11-25.
- **Measured against:** `origin/review-notes-audit-r3-bid-money-staff:audit.md`, findings R3-P1-1, R3-P1-2 and the P2s.
- **Method:**
  - Read the whole diff and the code paths it touches.
  - Ran the tests with real Postgres 16 and Redis 7 and `--maxWorkers=2`.
  - Reverted each fix's source and re-ran its tests, to check that each test fails without its fix.
  - Wrote two scratch unit tests to check the capture-gate question. They were deleted afterwards.
  - Nothing was pushed to the PR branch. This branch adds only this file.
- **Public repo:** security gaps are described without reproduction steps.

## Result per audit item

| Item | Status on the PR | Evidence |
|---|---|---|
| **R3-P1-1:** Reinstate captures from a held payer | **Fixed for Reinstate.** But the PR's claim that "every path that captures money" now asks one gate is not true (see F1). | `payment-blocked-capture-ops.ts:98-100` calls `captureBlockForPayment`, which is the same helper the webhook uses, before it reopens the invoice. The API container passes the same `PaymentEligibilityGate` with the AML hold store (`create-payments-services.ts:345,407`), so a missing store fails closed. Three new unit tests; all 3 fail on revert. |
| **R3-P1-2:** a lowered maximum is ignored at the reserve lift | **Fixed** | `place-bid-pipeline.ts:242-251` rewrites the bidder's maximum on every row before the lift row is inserted. It runs in the placement transaction, under the lot lock, and uses the same repository call as the settings-only path. An unchanged maximum keeps its time, so the tie-break still holds. The integration test fails on revert (A leads at 910 above an 800 maximum). |
| P2-1: R-BJ5 E2E disabled | **Fixed** | The `fixme` was removed. The spec still runs only in the weekly stabilization workflow (not run here). |
| P2-8: Bid "mark paid" ignores the dispute hold | **Fixed (server)** | `payout-admin.ts:262-265`. Unit and integration tests both fail on revert. Still open: the admin page does not show a held state, and the web has no message for `payout_held_for_dispute` (F4). |
| P2-12: `lot_won` has `legalEntityId: null` | **Fixed** | `clerk-lot-outcome.service.ts:163-167`. Both integration tests fail on revert. |
| P2-14: check-in race mislabels the audit | **Fixed** | A transaction advisory lock on the registration's natural key (`drizzle-saleroom-check-in.repository.ts:134-139`), matching the unique key. The integration test failed 3 times out of 3 on revert. |
| P2-2, P2-3, P2-4, P2-5, P2-6, P2-7, P2-9, P2-10, P2-11, P2-13 | Not in this PR (the PR says so) | Still open. P2-13 (the hold is read before the row lock) now also applies to Reinstate, because its gate check runs before the reopen transaction. |

## Findings

### F1 (P1, must fix): two capture paths still skip the shared AML/sanctions gate

The new helper's doc says every capture path asks through `captureBlockForPayment`. That is not true. Two paths still capture money without asking the gate:

1. **The late-payment capture in stale-payment expiry (API).**
   - `create-payments-services.ts:440-451` wires `CapturingLatePaymentRecorder` with the raw `paymentCaptureService`.
   - Then `late-payment-recorders.ts:48` captures straight away when Stripe reports the invoice as paid. No eligibility, AML hold or sanctions check runs.
   - **When it happens:** money reached Stripe, but the webhook was never applied (a missed delivery, or retries that ran out), and the invoice is past its due date. The money is then captured and the seller becomes payable, even if the payer or the winner is held.
   - This contradicts `held-invoice-checkouts.ts`, which says money that arrives for a held invoice "goes to manual review, never straight to capture".
   - A scratch unit test confirmed that the recorder captures without any gate being asked.
2. **Release from manual review, and the two staff capture paths "Mark paid" and "Capture and process".**
   - All three use `complianceReleaseHold` (`payment-admin-ops.ts:159-181`). That checks the AML hold of `paidByUserId ?? buyerId` only.
   - The shared gate also checks the lot's winner (`alsoUserIds: [buyerId]`) and the account state.
   - **When it happens:** an organisation invoice where the payer is not the winner, and the winner is on an AML hold or sanctions block.
     - The webhook correctly sends the money to `requires_manual_review` / `aml_hold`.
     - If finance then presses Release, the payer's check passes and the money is captured.
   - A scratch unit test confirmed this. The capture ran, and the shared gate was never asked.

Both gaps existed before this PR. But the PR's stated goal is one gate on every capture path, and this review's bar is the same, so they block.

### F2 (P2): Reinstate and Mark paid now check different things

- Reinstate asks the shared gate: account state, plus AML holds on the payer and the winner. It does not check source of funds.
- Mark paid, Capture and process, and Release ask `settlementCompliance`: AML hold on the payer, plus source of funds.
- A finance user gets different answers for the same payer depending on the button. F1's fix also fixes this.

### F3 (P2): the Reinstate refusal message says "release"

- The web maps `payment_release_blocked_aml_hold` to "Cannot release: buyer is on an AML/sanctions hold…" (`finance-action-errors.ts:5`). This text also shows on the Reinstate action.
- `payment_release_blocked_account` has no mapping, so the API's own message is shown. That message is acceptable.
- A small copy fix is optional.

### F4 (P2, the rest of audit P2-8): a held payout still looks like an ordinary scheduled payout

- The API now refuses with 409 `payout_held_for_dispute`.
- But the payouts page neither marks the payout as held nor maps the code to a readable message.

### Design and structure notes (no action needed)

- `captureBlockForPayment` is a small pure function over the `IPaymentCaptureGate` port. The webhook and Reinstate share it, and the webhook keeps its own fail-closed branch for the case where no gate is wired. This is a good seam to use for F1.
- `REFUSE_ALL_ELIGIBILITY` now implements both ports and refuses every capture. That fails closed and is correct.
- In `prepareOwnMaximumRaise`, the guard `if (input.autoBidStepAmount !== undefined)` can never be false, because the function has already thrown earlier when the step is missing. It is harmless.
- No visible page changed in this PR.

## Tests run

All runs used Postgres 16 (`auction_ci`, migrated, roles applied), Redis 7 and `--maxWorkers=2`.

| Run | Result |
|---|---|
| The PR's 7 changed test files in `apps/api` (unit and integration) | 92 / 92 pass |
| Full `apps/api` suite | 481 files, 4,600 tests pass |
| `apps/api` payment, payout, stripe-webhook, payment-group and admin-route tests | 120 files, 1,931 tests pass |
| `packages/bidding-runtime` | 141 pass |
| `drizzle-saleroom-check-in.repository.integration` | 12 / 12 pass |
| `tsc --noEmit` in `apps/api` and `biome check .` | clean (3 warnings that are already on main) |

**Revert checks.** Each fix's source was reverted to `origin/main`, and the affected package was rebuilt where needed:

| Reverted fix | Tests that failed |
|---|---|
| R3-P1-1 | 3 Reinstate unit tests |
| R3-P1-2 | the R3-P1-2 proxy-rules integration test |
| P2-8 | the unit test and the integration test |
| P2-12 | both suspended-leader integration tests |
| P2-14 | the racing check-in integration test (3 runs out of 3) |

**Scratch tests (deleted).**
- The manual-review release captures while the winner is held, and the gate is never asked.
- `CapturingLatePaymentRecorder` captures without asking any gate.

## Exact fixes required

1. **Stale-expiry late capture.**
   - Give `CapturingLatePaymentRecorder` (or the API wiring in `create-stale-payment-expiry.ts`) the capture gate.
   - Before capturing, read the payment row and call `captureBlockForPayment`.
   - When it returns a block, move the invoice to `requires_manual_review`, with the webhook's reason mapping (`held` gives its reason; `refused` gives `finance_release_required`), and do not capture.
   - Add a unit test (hold, then late money, then no capture and manual review) and a no-hold control test.
2. **Staff release and capture paths.**
   - In `payment-admin-ops.ts`, make `complianceReleaseHold` also call `captureBlockForPayment(deps.paymentEligibility, p)`. Map `held` to 403 `payment_release_blocked_aml_hold` and `refused` to 409 `payment_release_blocked_account`.
   - Keep the existing source-of-funds check.
   - This covers Release, Mark paid and Capture and process, and leaves one gate on every path.
   - Add a test: an organisation invoice whose winner is held and whose payer is not; Release refuses and nothing is captured.
3. **Make the helper's comment true.** Update the doc comment on `captureBlockForPayment` so it lists the real callers once fixes 1 and 2 land.

Optional, not blocking: the copy fix in F3, the held state and the error message in F4, and moving the Reinstate gate read inside the reopen transaction (audit P2-13).

Verdict: FIX FIRST

## Fixes after review

- **Fix 1 (stale-expiry late capture).** `CapturingLatePaymentRecorder` now takes a capture gate (`ILateCaptureGate`, implemented by `LateCaptureGate` in the API). It reads the payment row and asks `captureBlockForPayment`. On a block the invoice moves to `requires_manual_review` with the webhook's reason (`held` gives its reason; `refused` gives `finance_release_required`), a `payment.requires_manual_review` event is published, and nothing is captured. If the invoice can no longer take the money, finance gets an unapplied-money task; still no capture. An unreadable invoice fails closed. Tests: unit (hold gives no capture and manual review; no-hold control; invoice-moved case), `LateCaptureGate` unit tests, and a real-Postgres integration test (held gives `requires_manual_review` and no capture; clear gives capture).
- **Fix 2 (staff paths).** `complianceReleaseHold` now also calls `captureBlockForPayment(deps.paymentEligibility, p)`: `held` gives 403 `payment_release_blocked_aml_hold`, `refused` gives 409 `payment_release_blocked_account`. The source-of-funds check is kept. This covers Release, Mark paid and Capture and process. New tests: winner held with a clear payer (refused, nothing captured), refused account, and a no-block control. The first two fail on revert.
- **Fix 3.** The doc comment on `captureBlockForPayment` now lists the real callers.
- **Not done (optional):** F3 copy, F4 held state in the payouts page, P2-13.
- **Checks.** After merging `origin/main` (clean): tsc clean for api, finance-runtime and worker; biome clean (3 existing warnings); all CI lint guards pass. With real Postgres 16 and Redis 7, `--maxWorkers=2`, `CI=true` and packages rebuilt: full `apps/api` 806 files, 8,272 tests pass; finance-runtime 275; finance-cron-app 3; worker store role-contract suite passes (worker stores unchanged; its DB-backed cases are skipped here).

## Final recheck

- **Rechecked head:** `e8a8d859` (the fixes on top of a clean merge of `origin/main`). Rechecked 2026-11-25.
- **Scope:** only the items under "Exact fixes required" and the "Fixes after review" section, plus the Reinstate check asked for. The rest of the PR was not reviewed again.
- **Environment:** real Postgres 16 (`auction_ci`, migrated, roles applied) and Redis 7, `--maxWorkers=2`, `CI=true`, packages rebuilt.

### Fix 1: stale-expiry late capture

- **Correct.**
  - `CapturingLatePaymentRecorder` now asks `ILateCaptureGate.blockReason` before any capture.
  - The API's `LateCaptureGate` reads the payment row and calls `captureBlockForPayment` on the same `paymentEligibility` instance the webhook and the payment service use (`create-payments-services.ts`). So the account state and the AML/sanctions holds on both the payer and the winner are checked.
  - On a block, the invoice moves to `requires_manual_review` through the webhook's own repository call (`applyHeldMoneyInTransaction`). It uses the webhook's reason mapping and publishes the same `payment.requires_manual_review` event.
  - If the invoice can no longer take the money, finance gets an unapplied-money task. Nothing is captured either way.
  - An unreadable row fails closed. A gate that throws stops the capture.
  - Only the API wires `CapturingLatePaymentRecorder`. The worker uses `FinanceTaskLatePaymentRecorder`, which never captures.
- **Tests fail on revert.** With the gate check removed from `recordPaid`:
  - 2 recorder unit tests fail: the hold case, and the case where the invoice can no longer take the money.
  - The real-Postgres integration test "keeps late money for a held winner in manual review and does not capture it" fails.
  - The no-hold control tests still pass.
  - With the fix, all pass. The integration test ran 2 tests, none skipped.

### Fix 2: staff release and capture paths

- **Correct.**
  - `complianceReleaseHold` now also calls `captureBlockForPayment(deps.paymentEligibility, p)`. `held` gives 403 `payment_release_blocked_aml_hold`, and `refused` gives 409 `payment_release_blocked_account`.
  - The existing source-of-funds check is kept.
  - Both callers go through it: `markPaid`, and `releaseManualReviewForCapture`, which serves both Release and the `/admin/payments/:id/capture-and-process` route. So all three staff paths now use the one gate.
- **Tests fail on revert.** With the gate call removed, "refuses to capture when the lot's winner is on a hold, though the payer is clear" and "refuses to capture for an account that cannot pay (409)" fail. The control test still passes.

### Fix 3: the helper's comment

- Done. The comment now lists the webhook, Reinstate, `LateCaptureGate` and the three staff paths through `complianceReleaseHold`. Those are the real callers.

### Reinstate payment refuses a held payer through the same gate

- **Confirmed.** `reinstateBlockedCapture` calls `captureBlockForPayment(deps.paymentEligibility, payment)` before it reopens the invoice. That is the same helper and the same gate instance the Stripe webhook's normal capture uses.
  - The gate checks AML holds and sanctions blocks for the payer and the winner, and it fails closed without a hold store.
  - On a block, Reinstate returns the refusal and does not reopen the invoice or capture.
- **Tests fail on revert.** With the gate call removed, 3 tests fail: "does not capture money from a payer on an AML hold or sanctions block", "refuses when the payer's account cannot pay yet" and "asks the shared capture gate about the payer and the winner".

### No regressions in the touched suites

| Run | Result |
|---|---|
| `packages/finance-runtime` | 37 files, 275 tests pass |
| `apps/api` `src/services/payment`, `src/services/stripe-webhook`, `src/services/payout`, `src/container`, `src/routes/admin` | 131 files, 1,970 tests pass |
| `tsc --noEmit` for `apps/api` and `finance-runtime`; `biome check .` | clean (3 warnings that are already on main) |

### CI

All checks on `e8a8d859` pass, including `ci-result` and `browser-gates` (`art-browser-gates` was skipped by its path filter). The branch is one commit behind `origin/main` (an E2E-only commit). It merges cleanly.

### Not required, still open

- F3 (the Reinstate refusal copy says "release"), F4 (the held payout state and its message on the payouts page) and P2-13 (the hold is read outside the reopen transaction) are optional and unchanged.
- The unlisted P2s stay open, as the PR says.

Verdict: SHIP
