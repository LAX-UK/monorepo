# Shop Phase 2–4 ops alerts

Monitor these signals after Phase 2–4 flags are enabled on test or production. Wire dashboards and paging to the listed Sentry messages, metrics, or log patterns.

## Refund submission failures

**Source:** `apps/shop-api` scheduler task `submit-pending-refunds` (`createSubmitPendingRefundsRunner`).

| Signal | Meaning | Action |
| --- | --- | --- |
| Sentry `shop_refund_submit_terminal_failure` | Refund outbox row exceeded `MAX_SUBMIT_ATTEMPTS` (8) or Stripe returned a non-retryable error | Open the order in LAX Admin (Overview > Failed refunds): the Refunds list shows the reason. Fix the cause (for example the payment is already refunded in the Stripe Dashboard), then choose Retry refund. If the customer was already refunded another way (for example from the Stripe Dashboard) and retrying cannot work, finance chooses Mark as refunded outside LAX, with the refund's reference and a reason; the refund then counts as paid and the artist's payout is settled as for any successful refund. If staff refunded the customer again in LAX Admin instead, choose Replaced by another refund on the failed refund, pick the later refund and add a note: the failed refund closes and the later one holds the payout. A replacement must be at least as large as the failed refund, and one replacement closes only one failed refund. The artist's payout for a cancelled item stays held until one of the three happens |
| Elevated `submit_attempts` without terminal event | Backoff in progress (`refundSubmitBackoffMs`) | Usually self-heals; investigate if sustained >24h |

**Refunding part of an order from the CLI:** `shop-ops refund request` takes `--purpose delivery` (refund the delivery charge, no `--order-line-id`) and `--refund-reason <reason>` (`customer_request`, `damaged_in_transit`, `not_as_described`, `duplicate_payment`, `goodwill`, `other`). A part of a whole order with no item needs one of them: `--purpose delivery`, or `--refund-reason goodwill`. `--reason` is your reason for running the command, not the refund's.

**Suggested alert:** count of `shop_refund_submit_terminal_failure` ≥ 1 in 15 minutes (page finance + on-call).

## Stripe money webhook 5xx

**Source:** `POST /webhooks/stripe` money path (`createDrizzleStripeMoneyWebhookProcessor`).

| Signal | Meaning | Action |
| --- | --- | --- |
| HTTP 5xx rate on `/webhooks/stripe` | Handler threw (DB, domain event guard, persist failure) | Check Stripe webhook delivery log; replay after fix; verify idempotency via `shop_processed_payment_event` |
| Spike in `ShopPaymentWebhookError` with `retryable: true` | Transient DB or race | Stripe retries; confirm duplicate events return 2xx without double effects |

**Suggested alert:** 5xx ratio > 1% over 5 minutes on shop-api webhook route, or any sustained 5xx burst > 10 events.

## Stuck payouts

**Source:** payout eligibility scheduler (`run-payout-eligibility.handler`) and `shop_payout_ledger` status transitions.

| Signal | Meaning | Action |
| --- | --- | --- |
| Rows in `pending_refund_period` or `due` older than policy window + SLA | Eligibility job not running, compliance block, or refund/dispute hold | Verify `SHOP_PAYOUTS_ENABLED`, scheduler health, payee compliance fields |
| `blocked_reason` in (`clawback`, `dispute`) without matching terminal refund/dispute | Stale block after webhook processing | Reconcile order/refund/dispute state; manual finance review |
| `blocked_reason = 'refund_review'` on an unpaid payout | Left by the old refund review flow, which nothing clears | Run the refund review backfill below: dry run first, then run it. A `paid` or `cancelled` payout with the flag is not handled by it: review by hand |
| A refund adjustment in `to_review` or `refund_failed` for more than 5 working days | A refund is waiting for finance, or failed and was not retried or replaced | Review it in LAX Admin › Payouts › Needs refund review, or retry or replace the failed refund on the order |

### Backfill payouts held by the old refund review flag

Payouts that were partly refunded before refunds got their own adjustments carry `blocked_reason = 'refund_review'`, which nothing clears. `shop-ops payout backfill-refund-review` hands each refund that touches such a payout to the same code that writes refund adjustments for new refunds, so finance can review them in LAX Admin, and puts back the hold the flag replaced (waiting for delivery, or the cancellation period and due date once the item is handed over). It handles unpaid payouts (`pending_refund_period`, `due`) only. Refunds made before the purpose was recorded are `not_stated`, so the reviewer chooses the split; a refund of the whole order given the reason goodwill is recorded as goodwill.

What a run writes follows the refund adjustment rules, not the flag:

- A flagged payout that belongs to LAX, or whose item has no share of the refund, gets **no** adjustment. It loses the flag and goes back to its normal hold, and it does not appear under Needs refund review.
- **Other artist payouts of the same order can become held for review.** A refund of the whole order is shared over every item, so its adjustments are also written on the order's other artist payouts, including ones that were never flagged or are already paid. An unpaid payout with such a row is held until finance reviews it.
- Every figure in the output and every audit entry counts rows actually written, on any payout. `payout.refund_review_backfilled` is written for each flagged payout; `payout.refund_review_backfill_added_adjustments` for each other payout that got rows.

1. **Dry run on test.** It does the real work in one transaction and rolls it back, so it keeps nothing and its counts are what a run would report. It prints counts only, never names or amounts, and needs database write access (to roll back) but no finance capability:

   ```
   pnpm --filter @auction/shop-api shop-ops payout backfill-refund-review --dry-run --operator ops:<email> --reason "<why>"
   ```

   Check that `payouts` equals the unpaid payouts that are flagged:

   ```sql
   select count(*) from shop_payout_ledger
   where blocked_reason = 'refund_review' and status in ('pending_refund_period', 'due');
   ```

   `adjustmentsOnOtherPayouts` and `otherPayoutsReached` say how many rows went to, and how many payouts were newly held on, the rest of the affected orders.
2. **Run it on test.** Same command with `--apply` instead of `--dry-run`. It needs `SHOP_OPS_FINANCE_CLI_ENABLED=true` and an operator with `payout.mark_paid`. Each flagged payout is changed in its own transaction. The counts equal the dry run's.
3. **Check.** The query above now returns 0, and a dry run prints `payouts: 0`. Flagged payouts that are `paid` or `cancelled` are not touched by the backfill and still carry the flag; list them for finance to look at by hand:

   ```sql
   select id, status from shop_payout_ledger
   where blocked_reason = 'refund_review' and status in ('paid', 'cancelled');
   ```

   The rows written (`adjustmentsToReview` + `adjustmentsRefundFailed` + `adjustmentsWaitingForRefund`) show under Needs refund review in LAX Admin › Payouts, on the flagged payouts and on the other payouts of those orders. A payout with no row (see above) does not.
4. **Production.** Dry run first. If `payouts` is 0 there is nothing to do; otherwise run it with `--apply` the same way.

It is safe to run again: a payout it has handled no longer carries the flag, so a re-run changes nothing.

**Suggested alert:** count of `shop_refund_submit_terminal_failure` ≥ 1 in 15 minutes (page finance + on-call).

## Stripe money webhook 5xx

**Source:** `POST /webhooks/stripe` money path (`createDrizzleStripeMoneyWebhookProcessor`).

| Signal | Meaning | Action |
| --- | --- | --- |
| HTTP 5xx rate on `/webhooks/stripe` | Handler threw (DB, domain event guard, persist failure) | Check Stripe webhook delivery log; replay after fix; verify idempotency via `shop_processed_payment_event` |
| Spike in `ShopPaymentWebhookError` with `retryable: true` | Transient DB or race | Stripe retries; confirm duplicate events return 2xx without double effects |

**Suggested alert:** 5xx ratio > 1% over 5 minutes on shop-api webhook route, or any sustained 5xx burst > 10 events.

## Stuck payouts

**Source:** payout eligibility scheduler (`run-payout-eligibility.handler`) and `shop_payout_ledger` status transitions.

| Signal | Meaning | Action |
| --- | --- | --- |
| Rows in `pending_refund_period` or `due` older than policy window + SLA | Eligibility job not running, compliance block, or refund/dispute hold | Verify `SHOP_PAYOUTS_ENABLED`, scheduler health, payee compliance fields |
| `blocked_reason` in (`clawback`, `dispute`) without matching terminal refund/dispute | Stale block after webhook processing | Reconcile order/refund/dispute state; manual finance review |
| `blocked_reason = 'refund_review'` on an unpaid payout | Left by the old refund review flow, which nothing clears | Run the refund review backfill below: dry run first, then run it. A `paid` or `cancelled` payout with the flag is not handled by it: review by hand |
| A refund adjustment in `to_review` or `refund_failed` for more than 5 working days | A refund is waiting for finance, or failed and was not retried or replaced | Review it in LAX Admin › Payouts › Needs refund review, or retry or replace the failed refund on the order |

### Backfill payouts held by the old refund review flag

Payouts that were partly refunded before refunds got their own adjustments carry `blocked_reason = 'refund_review'`, which nothing clears. `shop-ops payout backfill-refund-review` gives each of them the refund adjustments it should have had, so finance can review them in LAX Admin, and puts back the hold the flag replaced (waiting for delivery, or the cancellation period and due date once the item is handed over). It handles unpaid payouts (`pending_refund_period`, `due`) only. Refunds made before the purpose was recorded are `not_stated`, so the reviewer chooses the split; a refund of the whole order given the reason goodwill is recorded as goodwill.

1. **Dry run on test.** It reads only and prints counts, never names or amounts:

   ```
   pnpm --filter @auction/shop-api shop-ops payout backfill-refund-review --dry-run --operator ops:<email> --reason "<why>"
   ```

   Check that `payouts` matches the number of payouts with `blocked_reason = 'refund_review'`.
2. **Run it on test.** Same command with `--apply` instead of `--dry-run`. It needs `SHOP_OPS_FINANCE_CLI_ENABLED=true` and an operator with `payout.mark_paid`. Each payout is changed in its own transaction and gets an audit entry (`payout.refund_review_backfilled`).
3. **Check.** Dry run again: `payouts` is 0. The payouts now show under Needs refund review in LAX Admin › Payouts.
4. **Production.** Dry run first. If `payouts` is 0 there is nothing to do; otherwise run it with `--apply` the same way.

It is safe to run again: a payout it has handled no longer carries the flag, so a re-run changes nothing.

**Suggested alert:** SQL or metric on payout ledger rows in `due` with `updated_at` older than 7 days (tune to cancellation policy).

## Dead identity merge inbox

**Source:** `process-identity-merge-inbox` scheduler (`process-identity-merge-inbox.runner`).

| Signal | Meaning | Action |
| --- | --- | --- |
| `shop_identity_merge_inbox` rows with `processed_at` null and `created_at` > 1h | Domain event consumer lag or handler failure | Inspect linked `domain_events` row; replay merge after fixing identity/subject mapping |
| Repeated failures for same `event_id` | Poison message | Quarantine event; manual merge via ops procedure |

**Suggested alert:** count of unprocessed inbox rows older than 1 hour ≥ 1 (warn at 1, page at 10).

## Stale in-flight admin commands

**Source:** `shop_admin_command` table and `admin-command-prune` scheduler.

| Signal | Meaning | Action |
| --- | --- | --- |
| Rows with `status = 'in_flight'` and `started_at` older than 15 minutes | Worker crash mid-command or hung transaction | Prune job should mark failed; verify handler idempotency before retry |
| High rate of `idempotency_conflict` (409) on admin API | Clients reusing keys with different payloads | Client bug; audit `request_hash` mismatches |

**Suggested alert:** any `in_flight` command older than 30 minutes (page ops); weekly report of prune job deletions.

## Related configuration

- `SHOP_OPS_ALERT_EMAIL` on shop-api for enquiry and ops email paths (Phase 1+).
- Stripe webhook signing secret rotation: update env and verify delivery success rate after deploy.

See also [shop-v1-phase-gates.md](./shop-v1-phase-gates.md) and [shop-stripe-setup.md](./shop-stripe-setup.md).

## Returns and stock

A cancelled print goes back on sale by its position, not by its refund. A refund on its own, including a goodwill refund where the customer keeps the work, never changes stock.

| Situation | What happens | Action |
| --- | --- | --- |
| The item never left the gallery (in storage, awaiting dispatch, ready for collection) | Cancelling puts the print back on sale at once, and anyone waiting for the edition is emailed on the next notify-me run | None |
| The item was dispatched or collected | Cancelling opens a return on the order page (Returns panel). Operations marks it in transit, then received | On receipt choose Back on sale (the default) or Withdraw (damaged) |
| A receipt is refused as "no longer marked as sold", "belongs to someone else" or "checkout open" | The print changed hands or was reserved after the cancellation | Check the edition in the catalogue before trying again |
