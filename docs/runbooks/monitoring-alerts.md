# Money-path monitoring and alerts

This runbook ties **Prometheus metrics** (admin `/metrics` on `apps/api`) to **operational response**. Sentry org-level alert rules for bespoke filters are configured in the Sentry UI when Terraform issue alerts are insufficient — use this doc as the checklist.

**Primary inboxes:** `support@lax.bid` and `OPS_ONCALL_EMAIL` (production env).

---

## Prometheus counters (`auction_api_money_path_events_total`)

Emitted from `apps/api/src/middleware/metrics.ts` via `recordMoneyPathEvent`. Labels are the `event` string.

| `event` value | Meaning |
|---------------|---------|
| `veriff_webhook_decision_4xx` / `_5xx` | Veriff KYC decision webhook errors |
| `veriff_webhook_event_4xx` / `_5xx` | Veriff KYC event webhook errors |
| `stripe_webhook_connect_4xx` / `_5xx` | Connect webhook errors |
| `stripe_webhook_payments_4xx` / `_5xx` | Payments (dispute/refund) webhook errors |
| `stripe_connect_transfer_failed` | Stripe `transfer.failed` received |
| `stripe_connect_account_create_failed` | `POST /stripe-connect/account` rejected by Stripe |
| `stripe_connect_account_orphan_created` | Stripe account created but DB persist failed (retry ensure or reconcile) |
| `stripe_connect_account_deauthorized` | Seller revoked Connect access (`account.application.deauthorized`) |
| `payout_transfer_status_cas_miss` | Stripe transfer created but payout row status CAS failed — finance reconcile |
| `stripe_connect_webhook_unhandled_event` | Connect webhook received unsupported event type |
| `payout_reconciled_failed` | Payout moved to `failed` during Stripe reconciliation |
| `payout_clawback_required` | Negative-net payout path emitted `payout.clawback_required` |
| `payment_intent_amount_mismatch` | Stripe PI amount ≠ local payment row; webhook not claimed (Stripe retries) |
| `stripe_succeeded_for_terminal_payment` | Stripe took money for a payment already `cancelled` or `refunded`; finance gets a work-inbox item |
| `stripe_checkout_revoke_failed` | Closing an open Stripe checkout failed (also reported to Sentry as `stripe_checkout_revoke_failed`) |
| `blocked_capture_reinstate_failed` | Finance reinstated a blocked capture and recording the payment failed; it was put back as cancelled |
| `refund_db_persist_failed` | Stripe refund succeeded but local DB txn failed; row enqueued in `payment_refund_reconcile` |
| `refund_reconcile_queue_occupied` | Log message (not a counter), only until migration `0422` ships: a refund could not be queued because another refund still held the payment's single queue row; nothing was overwritten |
| `refund_reconcile_queue_failed` | Stripe refunded, but the refund could not be written to `payment_refund_reconcile` (database error); the full refund details are in the log line just before it |
| `xero_payment_record_failed` | Stripe capture OK but Xero bank payment sync failed |
| `xero_refund_credit_note_failed` | Admin refund OK locally but Xero credit note failed |
| `staff_bid_refusal_audit_failed` | A staff-placed bid was refused at a limit and the `bid.staff_bid_refused_at_limit` audit row could not be written (the clerk was still told the limit) |

`auction_api_suspension_sign_out_failures_total` counts suspended accounts that could not be signed out (also reported to Sentry as `suspension-sign-out`, with the account id). The suspension stands and every request is refused; once the issuer is reachable, select the account in Bid admin › People and run Suspend again (it stays suspended).

### Example PromQL (Grafana / Mimir)

```promql
sum(rate(auction_api_money_path_events_total{event=~"stripe_webhook_.*_5xx"}[5m])) > 0.1
```

```promql
sum(increase(auction_api_money_path_events_total{event="payout_reconciled_failed"}[1h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="payout_clawback_required"}[24h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="refund_db_persist_failed"}[1h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="refund_reconcile_queue_failed"}[1h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="xero_payment_record_failed"}[1h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="stripe_succeeded_for_terminal_payment"}[15m])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="stripe_checkout_revoke_failed"}[1h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="invoice_pdf_total_mismatch"}[1h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event="staff_bid_refusal_audit_failed"}[1h])) > 0
```

`staff_bid_refusal_audit_failed`: the audit of staff-placed bids refused at a limit is best-effort. The clerk's answer never depends on the write, and there is no job queue for domain events to retry it, so a lost row is not retried. Find the refusal in the API logs (`[StaffBidLimitRefusalRecorder] refusal audit failed`, with the lot and channel) and check the database connection pool. The rows that were written carry `request_key` (the bid request's idempotency key): count distinct keys, not rows, since a retried request writes the same key again.

`invoice_pdf_total_mismatch`: a stored Bid invoice's lines do not add up to its total, so its PDF was refused (the member sees "we can't show this invoice just now"). Open the invoice in admin, find which line or total is wrong and correct it through finance; the PDF works again once the record is consistent.

```promql
sum(increase(auction_api_money_path_events_total{event="invoice_pdf_refund_exceeds_total"}[1h])) > 0
```

`invoice_pdf_refund_exceeds_total`: the refunds recorded for a payment (Bid's `payment_refund` table, written in the same transaction as each `payment.refunded` event) add up to more than its invoice total. The sum is the raw one; nothing trims it before the alert. The PDF shows the total as refunded, never more, so the member sees a plausible figure. The API log line with the same `event` carries `paymentId`, `lotId`, `invoiceId`, `totalPence` and `refundedPence`; read the payment's rows in `payment_refund` (`source` says which path wrote each one), compare them with the refunds on the charge in Stripe, and correct the extra refund or the invoice through finance. For a "Pay several" charge the refunds are the ones naming this invoice.

```promql
sum(increase(auction_api_money_path_events_total{event=~"invoice_pdf_refund_currency|invoice_pdf_refund_missing"}[1h])) > 0
```

```promql
sum(increase(auction_api_money_path_events_total{event=~"invoice_not_raised_.*"}[1h])) > 0
```

`invoice_not_raised_missing_seller_legal_entity`, `invoice_not_raised_missing_buyer_legal_entity`, `invoice_not_raised_invalid_payment_amount`, `invoice_not_raised_hammer_above_bid_ceiling`: a sold lot has no invoice because its data needs fixing (for `hammer_above_bid_ceiling`, the hammer is above the lot's bid ceiling, so check the hammer; if it is right, raise the lot's or sale's bid ceiling in staff settings; the event `bid.invoice_refused_above_ceiling` is recorded once per lot, hammer and ceiling), so the buyer has no invoice, due date or reminder. The count rises on every try of the invoice job (every 5 minutes), so alert on it being above zero over an hour, not on its size. Each lot is also listed once in the finance Work inbox as "Sold lot has no invoice" (after an hour), and the API or worker log carries one `invoice_not_raised` line a day per lot and reason, with the lot id. Fix the lot (seller or buyer account, or the total); the job raises the invoice on its next run and the inbox item leaves.

`ensure_lot_invoices_backlog_truncated`: a run of the invoice job stopped after 10 pages of 50 with sold lots possibly still waiting. The next run starts again from the oldest, so a short backlog clears; if this keeps firing, many lots cannot be invoiced: open the Work inbox items above.

`invoice_pdf_refund_currency`: a refund is recorded for the payment in a currency other than GBP. The PDF is refused (the member sees "we can't show this invoice just now") rather than add pence of another currency to pounds. The log line carries the `currencies`; check the refund in Stripe and the payment's rows in `payment_refund`.

`invoice_pdf_refund_missing`: the payment is marked refunded but `payment_refund` holds nothing for it. It was refunded before refunds were recorded and the payout ledger had no refund line to copy (no seller to claw back from), or a refund the previous release processed has not been copied yet (see the backfill below). The PDF shows it as refunded with no amount.

There is no admin tool for this yet (a follow-up: an audited finance action that writes the row). Until then a database admin adds the row by hand, with a second person confirming the figures:

1. Re-run the backfill first; for each payment it adds one `payout_topup` row for the amount by which its refund payout lines exceed its `payment_refund` rows, and nothing else (nothing where the buyer side is already the higher). It is safe to repeat and to run beside live refunds, because it locks payments in id order a batch at a time. Run it first without flags: that is a read-only dry run (no locks, no writes) that lists, per payment, `line_pence - recorded_pence`, and marks each as `would top up` only where `--apply` would insert a row (a positive gap with no row under the `payout_ledger_topup:<payment>:<line_pence>` key yet; one that already has it is listed as such and `--apply` adds nothing for it). Check the target host and database it prints, then write with `--apply`: `DATABASE_URL=... pnpm --filter @auction/db db:backfill-payment-refund -- --apply`. Each batch sets `lock_timeout` (5s; change it with `--lock-timeout=10s`, `500ms` or milliseconds), so a slow live refund cannot hold the run (`0` disables the timeout; the largest value is 2147483647 ms). Every flag is checked before the run connects, and a bad or empty value exits non-zero with nothing opened. The dry run covers every payment, or only those after the cursor when `--resume-after` is given, and ignores `--batch-size` and `--lock-timeout`. If a payment lock is held longer, or the batch fails for any other reason (a dropped connection, say), the batch is rolled back with nothing written, the run exits non-zero and prints the failed batch and the resume cursor (the last payment id committed). The run prints a resume command that repeats the `--batch-size` and `--lock-timeout` in effect. Run the same command again, or add `--resume-after=<cursor>` to skip the batches already committed; both are safe because the run is idempotent. Do not use the function's no-argument form (`SELECT payment_refund_backfill_from_payout_lines();`) on a live database: it takes no payment locks and can deadlock with a refund in flight. Read the payment's rows again; if there is one now, stop.
2. In the Stripe dashboard (read only) open the payment's charge (`payment.stripe_charge_id`) and note each refund: its id (`re_...`), amount and currency. For a "Pay several" charge only the refunds whose metadata names this payment count. A payment staff marked paid has no charge and so no card refund to find: the amount is what finance repaid, from the bank record.
3. Add one row per refund as the database owner, in one transaction, taking the payment's lock first so a refund arriving at the same moment is measured against it:

```sql
BEGIN;
SELECT id FROM payment WHERE id = '<payment id>' FOR UPDATE;
INSERT INTO payment_refund (payment_id, idempotency_key, stripe_refund_id, amount_pence, currency, source)
VALUES ('<payment id>', 'manual:<payment id>:<re_... or a finance reference>', '<re_... or NULL>', <pence>, 'GBP', 'staff')
ON CONFLICT (idempotency_key) DO NOTHING;
COMMIT;
```

   The key makes the statement safe to repeat. Use `staff` as the source. Do not edit `payout_line` or `payment`: this row repairs the invoice record only, it never moves seller money.
4. Check the invoice PDF now shows the amount, and note the payment id, the row and who confirmed it on the incident.

Wire each to PagerDuty / email per your observability stack.

---

## Alert matrix (what / when / do what)

| Alert | Trigger | Meaning | Immediate action |
|-------|---------|---------|------------------|
| **Failed payout** | `payout_reconciled_failed` or DB `payout.status='failed'` | Stripe transfer did not complete | Open payout in admin; read `failureReason`; check Connect account; see [dispute-clawback](./dispute-clawback.md). |
| **Stripe webhook errors** | Any `stripe_webhook_*_5xx` sustained 5m | Signature OK but handler threw | Check API logs + Sentry for stack; replay event from Stripe dashboard if safe. |
| **Settlement queue backup** | Redis `LLEN bull:payout-settlement:wait` + `active` > 10 for 30m | Worker not draining settlement | Inspect worker logs; check `CRON_INTERNAL_SECRET` match; see [redis-queue-replay](./redis-queue-replay.md). |
| **Transfer failures** | `stripe_connect_transfer_failed` | Stripe reported transfer failure | Correlate `transfer.id` with payout; reconcile job. |
| **Dispute clawback** | `payout_clawback_required` | Manual money movement needed | Finance war room; [dispute-clawback](./dispute-clawback.md). |
| **Refund DB persist failed** | `refund_db_persist_failed` | Stripe refunded but ledger not updated | Check `payment_refund_reconcile` table; run `POST /internal/jobs/retry-refund-reconciles`. |
| **Refund queue could not take a refund** | `refund_reconcile_queue_failed` (any, 1h); until `0422` ships also the log message `refund_reconcile_queue_occupied` | Stripe refunded but the refund is on no finance list: the record failed and so did the queue (occupied = another refund of the same payment holds the one queue row; failed = database error). Nothing was overwritten | Finance: take payment id, Stripe refund id, amount and who from the `refund_db_persist_failed` or `refund_not_recordable` log line just before it, and settle by hand as in [staff-refund-reconcile](./staff-refund-reconcile.md). Ops: for `occupied`, no action beyond that; it stops once `0422` is applied. For `failed`, check database health and Sentry. |
| **Xero capture sync failed** | `xero_payment_record_failed` | Invoice exists but Xero payment not recorded | Run `POST /internal/jobs/retry-xero-stripe-capture-sync`; check `payment_external_ref.last_error`. |
| **Money taken on a closed payment** | `stripe_succeeded_for_terminal_payment` (any, 15m) | The buyer was charged for a payment we had cancelled or refunded; the capture was blocked and nothing reached the purchase | Open the item in the admin work inbox (Finance, "Payment taken on a closed payment"). Choose **Reinstate payment** so the purchase goes ahead, or **Refund** to return the money. If the payment was already `refunded`, check the charge in Stripe by hand. |
| **Checkout revoke failed** | `stripe_checkout_revoke_failed` | A cancelled payment's Stripe intent could not be closed, so the buyer may still be able to pay it | Check the intent in Stripe; cancel it, or let finance handle a later blocked capture as above. |
| **PI amount mismatch** | `payment_intent_amount_mismatch` | Metadata/amount drift on capture | Compare Stripe PI vs `payment.amount`; fix data; Stripe will retry unclaimed events. |

---

## JWKS signing key age

The JWT signing key is rotated quarterly ([jwks-rotation.md](./jwks-rotation.md)). Auth exposes no metric for key age yet, so this rule runs as a scheduled read-only query against the auth database (daily, as a role that can read `jwks_key`) and notifies the on-call inbox.

```sql
SELECT kid, status, now() - created_at AS age, now() - rotated_at AS since_rotation
FROM jwks_key
WHERE status IN ('active', 'rotating');
```

| Alert | Trigger | Meaning | Immediate action |
|-------|---------|---------|------------------|
| **Signing key due** | `active` key older than 100 days | Quarterly rotation is due within about 10 days | Schedule the rotation; follow [jwks-rotation.md](./jwks-rotation.md) on test first. |
| **Signing key overdue** | `active` key older than 120 days | Rotation was missed | Rotate now, outside the quarterly slot. |
| **Rotation not finished** | `rotating` key with `rotated_at` older than 45 minutes (30-minute window plus one 15-minute tick) | The retirement schedule is not running | Check `jwks_retirement_tick` and `jwks_retirement_tick_failed` in `apps/auth` logs and the advisory lock; see the runbook's step 6. |
| **No active key** | No `active` row, or more than one | Rotation was interrupted | Treat as an incident: restore from the latest snapshot (`pnpm jwks:restore <env>`) or rerun the rotation. |

---

## Sentry (Terraform-managed)

Issue and metric alerts are defined in:

- `infra/terraform/modules/sentry-issue-alerts/` — new high-severity issues, regressions
- `infra/terraform/modules/sentry-metric-alerts/` — error rate, p95 latency, Stripe webhook 5xx, `payout_reconciled_failed`

Money-path filters previously tuned manually in the Sentry UI are now codified on the **api** project. After changing webhook handlers, re-test with Stripe CLI (`stripe trigger charge.dispute.created`).

### Sentry vs. App Platform logs

Sentry receives errors, `console.error`/`warn`, transactions, and cron check-ins. Raw structured log lines (`pino` stdout) remain in **DigitalOcean App Platform** component logs (~30 day retention) and are not searchable from Sentry.

**Web route error boundaries** (`apps/web` `error.tsx`, `global-error.tsx`, and shared `AppRouteError` / `AdminRouteError` / `DashboardRouteError`) call `useReportRouteError`, which reports to Sentry via `captureException`. Expect grouped issues when users hit recoverable UI failures (marketing, dashboard, admin, auth `(task)` segments).

---

## Stripe dashboard checks

- **Developers → Webhooks:** delivery success rate &gt; 99%.
- **Connect → Transfers:** failed transfers list empty after settlement window.

## Production: Postgres connection slot exhaustion

**Sentry issues:** `LAX-PROD-API-*`, `LAX-PROD-AUTH-*` (e.g. `remaining connection slots are reserved for SUPERUSER` during JWT / `getJwks`).

**Symptom:** Auth or API requests fail with Postgres error `53300` / “remaining connection slots are reserved for roles with the SUPERUSER attribute”. The cluster `max_connections` is exhausted — often after a deploy that raised per-process pool sizes or scaled API replicas.

**Connection budget (prod, `db-s-2vcpu-4gb`, ~97 `max_connections`):**

| Component | Pools | Per pool (`DATABASE_POOL_MAX`) | Max connections |
|-----------|-------|--------------------------------|-----------------|
| API ×2    | `db` + `authDb` | 8 | 32 |
| Auth ×2   | `authDb` | 8 | 16 |
| Worker ×1 | `db` | 8 | 8 |
| **Total** | | | **56** (headroom for admin/migrate) |

Lot/sale lifecycle runs once via **worker → `POST /internal/jobs/lot-lifecycle-tick`** (not per-API `setInterval`) when `CRON_INTERNAL_SECRET` is set.

**Mitigations:**

1. Confirm `DATABASE_POOL_MAX=8` on api, auth, and worker in Terraform (`infra/terraform/ephemeral/prod/main.tf`).
2. Restart api/auth/worker after changing pool env vars so idle connections drop.
3. If exhaustion persists at higher replica counts, lower `DATABASE_POOL_MAX` further or add **PgBouncer** (transaction pooling) in front of Postgres — required before scaling past ~2 API instances on the current cluster size.
4. Resolve Sentry issues after the fix is live and connection count is stable.

## Test environment: Postgres connection slot exhaustion

**Sentry issues:** `LAX-TEST-API-*` (e.g. `remaining connection slots are reserved for SUPERUSER`).

**Symptom:** API or auth requests fail in the **test** environment with Postgres error `53300` / “remaining connection slots are reserved for roles with the SUPERUSER attribute”. This is **not** a production bug — the test DB `max_connections` is exhausted.

**Mitigations:**

1. Lower per-app pool size in test env config (`DATABASE_POOL_MAX=4` on API, auth, worker in `infra/terraform/ephemeral/test/main.tf`) so total connections stay below `max_connections` minus the superuser reserve.
2. Ensure idle connections are released (restart test app pods/containers after heavy test runs).
3. If needed, bump `max_connections` on the DigitalOcean test Postgres cluster.
4. After infra is fixed, **resolve or ignore** these issues in Sentry — they should not recur.

## Post-deploy Sentry cleanup (2026-05 Sentry follow-up)

After the web vitals metrics + auth resend error-handling deploy is live, bulk-resolve stale issues in [Sentry unresolved](https://lax-bid.sentry.io/issues/?query=is%3Aunresolved):

| Issue | Action |
|-------|--------|
| `LAX-PROD-WEB-1` … `LAX-PROD-WEB-6` | Resolve — legacy `web-vitals.*` captureMessage noise (replaced by metrics) |
| `LAX-PROD-WEB-C` | Resolve after verify-pending try/catch deploy — `Failed to fetch (auth.lax.bid)` on resend |

Filter tip: `message:web-vitals.` selects all six web-vitals issues at once.

## Identity sign-in (`auction_auth_*`, scraped from the issuer)

```promql
sum(increase(auction_auth_social_policy_read_failures_total[10m])) > 0
```

`auction_auth_social_policy_read_failures_total`: the issuer could not read the staff, two-step or email facts a Google or Apple sign-in depends on (the identity database is unavailable or slow). The sign-in is stopped on purpose, so while this rises **Google and Apple sign-in fails for everyone**; password and email-link sign-in are unaffected. People see "Sign-in with Google or Apple isn't available just now" on the hosted sign-in page. Check the identity database first (`social_policy_read_failed` in the issuer log carries the reason), then the issuer's database pool.

## Re-offer sweep: re-awarded lot has no invoice (`reoffer_invoice_not_raised`)

The worker's re-offer sweep (every 15 minutes) raises the invoice of an accepted re-offer whose award went through but whose invoice did not. It never lists a buyer account that already has a payment on the lot, cancelled ones included (a buyer who relinquished the win, a stale checkout), unless the cancelled payment's invoice was voided by a default. When `ensureForLot` still does not raise the invoice, the sweep logs `reoffer_invoice_not_raised` and sends a Sentry warning (tag `reason`, tag `retry`), and only then marks the offer in `lot_reoffer.close_reason`:

- `retry: false`, marker `invoice_not_raised:<reason>`: an invoice already exists or the award has gone (`payment_already_exists`, `already_refunded`, `lot_moved`, `no_winner`, `lot_not_found`, `lot_not_ended`, `missing_buyer_legal_entity`). The offer is never listed again. Nothing to do unless the reason is unexpected.
- `retry: true`, marker `invoice_not_raised:retry:<reason>`: the invoice is owed but blocked (`missing_seller_legal_entity`, `invalid_payment_amount`, `hammer_above_bid_ceiling`, or a reason the sweep does not know). The sweep tries again 24 hours after the mark and warns once per try. Fix the cause (seller account, lot amount); the invoice is raised on the next try.

To try again straight away after a fix, or to re-arm an offer marked for good by mistake:

```sql
UPDATE lot_reoffer
   SET close_reason = NULL, updated_at = now()
 WHERE id = '<reoffer id from the Sentry event>'
   AND status = 'accepted'
   AND close_reason LIKE 'invoice_not_raised:%';
```

## Failed jobs: restore window and payload purge

A discarded failure can be restored for 90 days (`FAILED_JOB_RESOLVED_RETENTION_DAYS`); after that Restore is refused with `restore_window_closed`. The worker's daily `purge-failed-job-payloads` job clears `failed_jobs.payload_json` on retried and discarded jobs resolved more than 90 days ago, in batches of 500 (at most 200 batches a run). The record, error text and audit trail stay; jobs still in Needs review keep their payload. It needs no migration: `worker_app` already holds `UPDATE` on `failed_jobs`. The restore window applies to background jobs only, because only their payload is purged. Integration deliveries and webhooks keep their payload in their own tables, which this job does not touch, so a discard of theirs can be restored at any time and the page shows no restore deadline for them. Add `purge-failed-job-payloads` to `SENTRY_MONITOR_SLUGS` and create the cron monitor (daily, about 30 minutes margin); without the entry the job runs unmonitored.

## Held enquiry email purge (`purge-enquiry-inbound-quarantine`)

Inbound replies to enquiry emails that could not be matched safely wait in `enquiry_inbound_quarantine` for staff (Enquiries › Held email). The worker's daily `purge-enquiry-inbound-quarantine` job (03:40 London) deletes rows past their `purge_at` date (30 days after arrival), reviewed or not, in batches of 500, and logs counts only. The same run deletes unsent staff reply drafts (`marketing_enquiry_reply_draft`) last saved 30 days ago. Add `purge-enquiry-inbound-quarantine` to `SENTRY_MONITOR_SLUGS` and create the cron monitor (daily 03:40 Europe/London, about 30 minutes margin); without the entry the job runs unmonitored. A missed check-in means held email, which can carry a sender's personal text, is kept past its 30 days: check the worker is running and the job's failures under Failed jobs, then let the next run catch up (each run is bounded and idempotent). See [Postmark inbound](../integrations/postmark-inbound.md).

## Failed jobs growing (`failed_jobs_growing`)

Failures can pile up on Bid admin › Failed jobs for weeks without anyone looking, many of them the same failure over and over. The worker's `failed-jobs-watch` job reads the Failed jobs stores every day at 08:00 London and raises **one** alert (Sentry warning `failed_jobs_growing`, logged at `warn`) when, in Needs review:

- **a new group appears**: a job type and error code first seen in the last 24 hours, or
- **a group grows**: one group gained 10 or more failures in the last 24 hours, or
- **the whole list grows**: Needs review gained 25 or more in the last 24 hours, whatever the groups.

A group is one job type (the Failed jobs **Job type** filter value, such as `send-email` or `delivery:zoho`, with the job name or event type) and one error code. The error code is the code the error starts with when it has one (`ZOHO_INVALID_DATA`), otherwise `err-` and a fingerprint of the error line Failed jobs shows. The alert carries no error text and no payload, only names, codes, counts and times.

**What the alert says.** `groups` lists up to 10 groups, most new failures first, each with `jobType`, `job` (label), `errorCode`, `count`, `newInWindow`, `firstSeen`, `lastSeen`, `reasons` (`new`, `grew`) and `page`, the Failed jobs link filtered to that job type; `moreGroups` counts the rest. `total` and `totalNewInWindow` are for all of Needs review; `totalGrew` says the whole-list threshold was crossed, and when only that fired, `groups` shows the groups that grew most.

**What to do.**

1. Open the `page` of the first group (Bid admin › Failed jobs, Needs review, filtered to the job type) and open one failure to read the full error.
2. Fix the cause first: a configuration or credential (Zoho, Xero, Postmark), a field the other side refuses, a bug in the handler. A failure that will fail again is not worth retrying.
3. Then retry the group (or select the rows and retry), or discard it with a reason when it should never run again, such as a test record. Either takes the rows out of Needs review.
4. If the cause needs a code change, open a ticket with the job type and error code from the alert and leave the rows in Needs review until it ships.

Zoho Books documents also show on Failed jobs but are not counted here: the accounting watch alerts on them (`accounting_needs_person_overdue`).

**When it alerts again.** A group, and the whole-list alert, stays quiet once it has alerted until its count is higher than when it alerted, or 7 days have passed. What was alerted is kept in Redis (`ops:failed-jobs-watch:alerted`); losing it costs at most one repeat alert.

**Thresholds.** Worker env, with these defaults: `FAILED_JOBS_ALERT_GROUP_GROWTH=10`, `FAILED_JOBS_ALERT_TOTAL_GROWTH=25`, `FAILED_JOBS_ALERT_WINDOW_HOURS=24`, `FAILED_JOBS_ALERT_REPEAT_DAYS=7`.

**Set-up.** Add a Sentry issue alert on the worker project for the message `failed_jobs_growing` routed to on-call. Add `failed-jobs-watch` to `SENTRY_MONITOR_SLUGS` and create the cron monitor (daily, 08:00 Europe/London, about 30 minutes margin); a missed check-in means the watch stopped. Without the entry the job runs unmonitored. The job has no heartbeat, like the alert digest: a daily job would fail a freshness check 23 hours a day.

## Bid invoice late for Books (`accounting_bid_invoice_delayed`)

**What it means.** A buyer's Bid invoice was queued for Zoho Books more than 30 minutes ago and is
still not issued with LAX's copy of its PDF stored. With Books live, the buyer's invoice card on
their purchase now reads "This is taking longer than usual. Our team has been told. Your payment is
not affected." (In dry run or the test organisation buyers keep LAX's own invoice and are told
nothing; the alert is then for staff only.) The accounting watch (cron `accounting-watch`, every 15 minutes) raises it at most once a run, with
`count`, `oldestSince`, the Books `modes` and the `page` (Finance › Accounting).

**What to do.** Open Finance › Accounting. A document in **Needs a person** says why (a totals
difference reads "Books worked out £…. The totals must match before it can be issued."); one in
**Waiting** for long means the sender or Books is stuck (see `accounting_sender_missed`). An invoice
issued in Books whose PDF could not be fetched shows as issued: the worker asks for it again after a
wait that doubles each time (30 seconds, then 1, 2, 4 minutes and so on, up to 6 hours;
`accounting_copy_unavailable` in the logs names the document and the reason), and stops after 12
failures (see `accounting_copy_given_up` below). Paying is never blocked by any of this.

**Set-up.** Add a Sentry issue alert on the worker project for the message
`accounting_bid_invoice_delayed`, routed to finance on-call.

### PDF copy given up (`accounting_copy_given_up`)

**What it means.** LAX asked Books for an issued invoice's (or Bid credit note's) PDF 12 times and
every attempt failed, so it stopped asking: no stored copy, so the buyer's invoice card and the
"Your invoice" email wait. Fetching is limited this way so a PDF that never arrives cannot use up
the day's Books calls (it is also fetched within a share of the day's budget that always leaves
room for sending). It is an error alert, raised on every worker run while any document is given up,
with `count`, `documentIds` (up to 10), `oldestGaveUpAt`, `lastReason` and the `page`.

**What to do.** Open the document in Finance › Accounting and in Books: the reason says what Books
answered (`zoho_books_not_found_not_found`: the id is not in that organisation; `zoho_books_pdf_not_available`:
Books has no PDF for it). Fix the cause in Books, then have a database owner delete the document's
row in `accounting_document_copy_attempt`: the next run fetches it again, from the first attempt.

**Set-up.** Add a Sentry issue alert on the worker project for the message
`accounting_copy_given_up`, routed to finance on-call.

### The "Your invoice" email (Bid, Books live only)

Once LAX holds the stored copy of an invoice Books issued **live**, the worker emails it once to the
payer (an organisation's current member with the owner, admin or finance role; a former member gets
nothing) and to the account's billing inbox. Dry run and the test organisation email no one.

Each stored copy's email is settled exactly once in `accounting_document_copy`: queued
(`email_queued_at`, `email_outbox_id`) or skipped for good (`email_skipped_at`, `email_skip_reason`:
`invoice_cancelled`, `invoice_missing`, `no_recipient`, `unreadable_document`). A skip logs the
warning `accounting_invoice_email_skipped` with the document id and the reason; nothing is retried,
so a skipped invoice never holds up the ones behind it. An outbox error is not a skip: the copy stays
due and is tried next tick (`accounting_invoice_email_failed`). A trigger makes the four columns
write-once (NULL to a value, never changed or cleared), for every role.

The `no_rehearsal_email_ck` CHECK refuses to *record* a rehearsal as emailed. It does not stop a
send: the worker enqueues the email before it notes it, so the guards that keep a rehearsal (or a test
organisation's invoice) out of the outbox are the worker's due-list query (`target_mode = 'live'`,
`rehearsal = false`) and the service, which only sends while Bid is aimed at Books live.

### Bid payments to Books (Finance › Accounting)

- **Card, or a bank transfer once all of it is applied** (`payment.captured`): one customer payment
  into the Stripe clearing account, `LAX-BID-PAY-<payment>`, applied in full to its invoice.
- **Pay several** (`payment_group.settled`, written in the settlement transaction, references only):
  ONE payment, `LAX-BID-PAY-grp-<group>`, applied to each invoice by its own payment row's amount.
  The allocations must equal the group's stored total to the penny, or the event goes to the failed
  deliveries (`allocation_mismatch`).
- **Order.** An invoice or credit note is sent only once its contact is issued in the same books
  (a credit note also waits for its invoice: see the refunds section below),
  and a payment only once every invoice it pays is. Until then it waits in **Waiting** without using
  an attempt; a refused invoice keeps its payment waiting with it, and trying the invoice again lets
  the payment follow.
- **Parked, in Needs a person** (never sent, no Try again). The recovery is **Release** on the row
  (finance write permission, like Try again). Release checks the reason against what Bid holds now
  and, only if it is settled, queues the same document under the same LAX reference; otherwise it
  says why and nothing changes. The decision and the move are one: if the rows it was decided on
  change before the move commits (say the invoice is voided again in Bid), it is refused as "no
  longer matches" and stays parked; press Release again once it is settled. Each release is in the
  document's history (`release`, who asked) and the staff audit log ("Parked accounting document
  released"). Do not cancel a parked document to recover it: a cancelled document keeps its
  reference and is never sent.
  - **Rolling back** `0382_rollback.sql` (after `0383_rollback.sql`, if 0383 is applied) keeps
    every parked document parked: nothing is cancelled. While rolled back, no one can move a parked
    document (the earlier release knows nothing of parking); apply 0382 again and Release works as
    before. It refuses to run once 0383 has written `apply_remainder` history: then roll back 0383
    only.
  - **Waiting for the accountant** (VAT on delivery): a courier quote paid with the lots makes a
    delivery invoice, `LAX-BID-INV-dlv-<quote>`; it and the Pay several payment that includes it are
    parked until the accountant says how delivery is booked (`DELIVERY_BOOKING` in the accounting
    domain). The lots' invoices go as usual. When the answer is in: an engineer sets
    `DELIVERY_BOOKING` and deploys; then press Release on each delivery invoice (it is rebuilt from
    the stored rows with the booking; what was charged must not change), then on the payment. The
    payment is sent once its invoices are in Books.
  - **The invoice this pays was cancelled after it was paid**: refund the buyer (then cancel the
    parked payment), or reinstate the invoice in Bid and press Release on the payment. A payment
    whose invoice was cancelled in Accounting cannot be released: refund the buyer.
- **Bank transfers part received** are listed above the documents on the page. Nothing goes to
  Books for them until the whole amount has arrived; the payment then arrives through
  `payment.captured` (or the group's `payment_group.settled`). Money that could not be applied stays
  a finance task (unapplied money) and makes no Books document.

### Bid refunds and buyer defaults to Books (credit notes)

Books stays dry run; nothing here reaches a real Books organisation or a buyer until Bid is live on
Books.

- **A refund that went through** (staff, card webhook, blocked capture, or one lot of a Pay several
  charge; `payment.refunded`): one credit note per `payment_refund` row, `LAX-BID-CN-<refund row>`,
  for exactly that refund, on the invoice's lines (hammer first, then premium), never more than the
  payment took for the invoice. A refund that is still pending has no row, so nothing is made; one
  counted and then taken back (Stripe reported it failed) is left out with its compensating row.
  A refund's credit note already registered is kept exactly as stored, and later refunds are
  credited after it. A credit note an earlier release stored for the same refund (dry run or test
  organisation only, no `refund` on it) is recognised as that refund's; it carries no refund from
  clearing, so in the test organisation refund it by hand in Books if it matters.
  A taken-back refund that cannot be matched to its refund goes to the failed deliveries
  (`refund_reversal_unmatched`): look at the payment's refunds and decide by hand.
- **Order.** A credit note is sent only once its contact **and the invoice it credits** are issued
  in the same books. If that invoice is cancelled in Accounting, the credit note is parked
  ("The invoice this credits was cancelled…"): cancel it, or ask engineering.
- **Never more credit than the invoice charged, or than was refunded.** Registering a credit note is
  checked, under a lock per invoice, against every other credit note for the invoice in the same
  books (any state but cancelled). Under the same lock it is also checked against the facts it was
  built from: the other credit, the payment's refund rows, and for a courier refund the quote's
  refunded total read again (the notes never credit more than it). If any changed, the event is
  tried again with the facts read afresh (`credit_prior_changed`), so two projections that
  interleave never both credit the same money.
- **Money back from clearing.** Once a refund's credit note is issued, the worker refunds its whole
  gross from the Stripe clearing account in Books, once (history `refund_credit_note`). It reads
  the credit note's refunds first, so a lost answer is recognised, never refunded twice.
  `accounting_credit_note_refund_delayed` (warning) is raised when one issued more than six hours
  ago is still not refunded.
- **`accounting_credit_note_refund_refused`** (error). Books refused to refund an issued credit note
  from clearing (it already holds another refund, say). The credit note is held in **Needs a
  person** ("Books refused to refund this credit note…"); nothing retries it. Refund it by hand in
  Books from Stripe clearing, matching the credit note's number and amount, then ask engineering to
  record it.
- **`accounting_refund_reversed_after_credit`** (error). A refund was taken back (Stripe reported it
  failed, or the Pay several refund repair took it back) after its credit note was **issued** in
  Books. The buyer never got the money, but Books shows the credit (and maybe a refund from
  clearing). The plan defines no reversing document yet, so nothing is reversed automatically: the
  credit note is held in **Needs a person** and is never refunded from clearing from then on. Check
  its history for `refund_credit_note` (already refunded from clearing or not), and ask the
  accountant how to reverse it in Books. If the credit note was **never sent**, it is simply
  cancelled (`payment.refund_reversed`), and nothing needs a person.
  - If the credit note was **being sent** (or its outcome unknown) when the refund was taken back,
    the event waits for it to settle without using up delivery attempts. Whatever happened to the
    event, the clearing-refund step reads the refund itself again before refunding (a
    `refund_reversal` row for that refund, or a courier total now below the credit note), and holds
    the credit note with this alert instead of refunding it.
  - **`accounting_refund_reversal_stuck`** (warning). A reversal queued more than six hours ago
    (`REFUND_REVERSAL_STUCK_AFTER_MS`) is now waiting for such a credit note: it never uses up attempts, so it is
    never dead-lettered and would otherwise wait silently. The accounting watch (every 15 minutes)
    raises it once per stuck delivery (`deliveryId`, `sourceEvent`, `waitingSince`, and
    `lastError`, which names the credit note); a worker restart raises each one still stuck once
    more. Open the credit note in Finance › Accounting: an **unknown** outcome is settled by the
    Books lookup (check the note in Books and whether the sender is running); one **sending** for
    hours means the sender is stuck (see `accounting_sender_missed`). Once the note settles the
    reversal goes through on its own (cancelled, or held with the alert above); nothing to redrive.
  - If the credit note is read as issued when the reversal is decided but is **missing** from the
    books when it is held (`credit_missing`: it is no longer found under its reference in the books
    the product goes to), the reversal does **not** wait: this is not a note being sent but one
    that should be there. The delivery is retried with backoff, using up its attempts, and each
    retry decides afresh (a note truly gone reads as absent and nothing is held). If it is still
    missing after the usual 12 attempts it is **dead-lettered** on purpose, so a person looks at it
    rather than it waiting forever: find the credit note by reference, fix what removed or moved
    it, then redrive the delivery from the failed deliveries. Unlike `credit_in_flight`, this is
    intended to dead-letter.
  - If the credit note was **already held** for another reason (Books refused its refund from
    clearing, its totals differ), it is held again with this reason and the alert. **Do not refund
    it by hand**: the buyer never got the money. Its history keeps the earlier reason
    (`heldBefore`).
  - A credit note held with this reason no longer counts against the invoice when a later refund is
    credited, so a refund that did go through is credited and refunded from clearing as usual. If a
    later `payment.refunded` delivery was dead-lettered while the credit note counted
    (`credit_exceeds_invoice`), redrive it from the failed deliveries once the credit note is held
    with this reason.
- **Courier refund inside Pay several** (`payment_group.delivery_refunded`): the delivery invoice
  `LAX-BID-INV-dlv-<quote>` is credited up to the quote's stored refunded total
  (`payment_group_delivery.refunded_pence`), never above its charge, one credit note per rise
  (`LAX-BID-CN-dlv-<quote>-r<total>`). If the refund repair lowers the total
  (`payment_group.refund_reversed`), the newest credit notes never sent are cancelled until the
  credit fits and the rest is credited again; one already issued is held for a person with
  `accounting_refund_reversed_after_credit`. A cancelled step's reference stays taken, so raising
  the total back to that exact figure with a different amount goes to the failed deliveries
  (`reference_in_use`): decide by hand. While VAT on delivery waits for the accountant these credit
  notes are parked with the delivery invoice; Release says so. Once `DELIVERY_BOOKING` is set,
  engineering decides how the parked credit notes are rebuilt before they are released.
- **Refunds not matched to an invoice** (`payment_group.refund_unattributed`) make no document.
  They are listed on the Accounting page under "Assign refund". Once a person assigns one to the
  invoice or courier quote it was for, that record moves and its credit note follows as above.
- **Buyer default** (`payment.cancelled` with `reason: buyer_default`): if the invoice was never
  sent to Books, its document is cancelled there and nothing is made. If it is being sent, the event
  is tried again once that settles. If it was issued, a **full** credit note
  (`LAX-BID-CN-dft-<invoice>`, no money back) is built and **parked** ("Waiting for the accountant")
  until `BID_DEFAULT_ACCOUNTING_TREATMENT` (accounting domain) is set. Unset means it is never sent.
  When the accountant answers "credit note", an engineer sets it to `credit_note` and deploys; then
  press Release on each parked default credit note. If the answer is "void", voiding in Books is not
  built: the credit notes stay parked and Release says so. Until Bid is live on Books, finance keeps
  crediting voided invoices by hand ([buyer default runbook](./buyer-default-and-reoffer.md)).
- **Buyer's card** (Bid live only, same rule as the invoice): "Refunded −£[amount] · Download credit
  note [number] (PDF)" per refund, and "Cancelled after a default" with its credit note once issued.
  A card payment's refund adds "to your card"; a bank transfer's names no destination (LAX does not
  choose where Stripe returns it). A credit note held only because Books refused its refund from
  clearing stays on the card (the buyer was refunded); one held because its refund was taken back
  does not. LAX keeps its own copy of each credit note's PDF; no credit note is emailed.
- **Database pin.** The database refuses api_app moving a parked buyer default credit note, a credit
  note whose invoice was cancelled, or a courier refund's credit note, even unchanged (0385). The
  migration that ships the accountant's answer lifts the matching line; until then Release cannot
  move them even if the application were changed.
- **Rolling back** `0385_rollback.sql` restores 0383's history actions (NOT VALID, so
  `refund_credit_note` and `hold` rows stay) and 0383's api_app rule with the 0385 refusal kept, so
  those credit notes stay parked. Roll the release back first: the earlier release does not run the
  refund step. **Order:** roll back 0385 before 0383, and stop there if you can. Rolling back
  **0383** after 0385 restores the function as it was before 0383, without the 0385 refusal, so
  the database no longer stops api_app moving those parked credit notes. If 0383 must go too, ask
  engineering to apply 0385 again (or its refusal alone) straight after, and do not press Release
  on a parked credit note until it is back.

## Shop invoices to Books (London Art Exchange)

**What happens.** When a Shop order is paid, the Shop writes `shop.accounting.order_paid` in the
same transaction (references only: the order and its line ids). With the Shop aimed at Books, the
worker books, in London Art Exchange's organisation only:

- the buyer's contact;
- the order's invoice under the Shop's own number (`LAX-INV-…`, Books' automatic numbering off for
  it), its lines exactly as stored on the order: each print or product, each frame at the price it
  was sold for, and UK delivery (or the collection charge), VAT-inclusive with the VAT stored;
- the customer payment of the whole order into the Stripe clearing account, applied to that invoice.

Books' totals are checked against LAX's; a difference holds the invoice in **Needs a person** with
Books' figure, as for Bid. So does an invoice Books holds under another number than LAX's
(`zoho_books_number_differs`, an organisation setting that renumbers): check the organisation's
numbering, never edit the number by hand. Lines that are not the ones the event named, or that do
not add up to the order's total, are refused for a person, never booked.

**Order.** The Shop uses the same claim as Bid: an invoice is sent only once its contact is issued
in the same books, and a payment only once its contact and every invoice it pays are. Until then a
document waits in **Waiting** without using an attempt, whatever order it was stored in and however
many senders run.

**Delivery outside the UK.** A delivery quote's VAT waits for the accountant. It is never put on
the order's invoice and never sent as it stands: it is stored as its own invoice
(`LAX-SHOP-INV-<order>-delivery`, number `LAX-INV-…-D`), parked in **Needs a person** as "Waiting
for the accountant: VAT on outside-UK delivery", with no VAT stated, and it cannot be tried again.
The payment still books every penny the buyer paid, applied to the order's invoice; the quote's
part stays unapplied on the buyer's account in Books until the delivery invoice is issued.

**After the accountant answers** (outside-UK delivery). Do not cancel the parked invoice to
recover it: a cancelled document keeps its reference and is never sent.

1. The accountant states, in writing, how a Shop delivery outside the UK is booked (its VAT
   treatment). LAX does not choose one.
2. An engineer sets `SHOP_OUTSIDE_UK_DELIVERY_BOOKING` in the accounting domain to that answer
   (a treatment that takes VAT needs the VAT stored on the order; without it the release is refused,
   never worked out), and deploys. Until this is deployed, Release says "The accountant has not yet
   confirmed how outside-UK delivery is booked" and nothing changes.
3. In Finance › Accounting, press **Release** on each parked delivery invoice (finance write
   permission). Release rebuilds it from the order's stored delivery with the booking, under the
   same LAX reference and for the same amount, and queues it; it is in the document's history
   (`release`, who asked) and the staff audit log. If the order no longer charges that delivery,
   Release refuses ("no longer matches"): ask engineering.
4. The worker sends it once its contact is in Books. Then, by itself, it applies the order
   payment's unapplied rest to it (Books "apply credits", from `LAX-SHOP-PAY-<order>`), once: the
   step reads the payment first, so a repeat is "already applied", and it is recorded in the
   invoice's history as `apply_remainder`.
5. If the worker logs `accounting_remainder_refused` (the payment no longer holds enough
   unapplied, say it was applied elsewhere by hand), the history says why: apply the remainder by
   hand in Books, from that payment to that invoice, and note it on the order.
6. The step only looks at a delivery invoice once the order's payment is issued in the same
   books. If Books' answer cannot be read (`accounting_remainder_unknown`), nothing is recorded,
   the attempt is noted, and the invoice goes behind the others to be asked again next run. If a
   delivery invoice has been issued for more than six hours with no `apply_remainder`, the watch
   raises `accounting_shop_remainder_delayed` (delayed accounting, routed to finance on-call):
   check the order's payment in Books and the worker's `accounting_remainder_*` logs.

Rolling back migration 0383 (`0383_rollback.sql`) keeps every parked outside-UK delivery parked:
nothing is cancelled. While rolled back, api_app may not move one at all (no requeue, no release),
because the earlier release knows nothing of outside-UK delivery; apply 0383 again (with the release
that knows it) and Release works on them as before.

**The buyer's card and email.** On the Shop order page the buyer sees the same card as on a Bid
purchase (being prepared, late after 30 minutes, issued with "Download invoice (PDF)" from LAX's
stored copy, cancelled), only while the Shop is aimed at Books **live**. A refund does not cancel the
invoice (it is credited later): a refunded order keeps the issued card and its download, with "A
refund was made on [day].", and LAX's own document under "Help with this order" as "Order receipt
(PDF)". On an order delivered outside the UK the card also says "Delivery outside the UK is
invoiced separately." (the delivery invoice is issued on its own once released). In dry run or the
test organisation the page is unchanged and nobody is emailed. With Books live the worker emails
"Your invoice [number] from LAX Shop" once, with the stored copy attached and that invoice's own
total, to the order's owner now (the guest, or the account that claimed the order; an erased guest,
or an account that is disabled, being deleted or merged gets nothing, as nothing in LAX follows a
merge yet), settling every copy as queued or skipped exactly as for Bid. A released delivery
invoice is not emailed (`not_order_invoice`).

Before Shop goes live, set the worker's `SHOP_STOREFRONT_URL` to the Shop's public https address
(there is no default) and give the Shop API read access to the document storage's
`accounting/london_art_exchange/` keys. While the address is unset or local, no Shop invoice email
is sent: the Shop's copies are left out of each run's list, so they never hold Bid invoice emails
back, and each stays due. While any waits, every run raises `accounting_shop_invoice_email_refused`
(an error alert sent to Sentry, routed to finance on-call like the other accounting alerts). Set
the address and the waiting emails go on the next run.

### Shop refunds, cancellations and returns to Books (credit notes, flow 21)

**What happens.** When a Shop refund goes through (Stripe confirms it, or staff mark a failed one
"refunded outside LAX"), the Shop writes `shop.refund.completed` with the refund (ids only). With
the Shop aimed at Books, the worker replays every refund of the order that went through, in the
order they went through, and books, in London Art Exchange's organisation only, one credit note
per refund (`LAX-SHOP-CN-<refund>`) against the order's invoice, after the credit notes already
there (kept as stored). Once the credit note is issued, its money is refunded in Books from Stripe
clearing, once (`refund_credit_note` in its history), exactly as for Bid.

- **Never more than charged.** A credit note only takes what is left on the invoice's lines; the
  registry also refuses, under the invoice's credit lock, a note built from refunds or credit that
  changed meanwhile (`credit_prior_changed`, tried again with fresh facts).
- **Only where certain.** A refund naming a line is credited on that line (a return of one print,
  or of a frame while the print is kept). Lines the books cannot tell apart (the same name, VAT
  treatment and VAT rate, two identical frames say) are treated as one: the refund is credited on
  them together, never above what they charged. A refund naming no line is credited when it takes
  everything left on the order (a cancellation), or when only one line has credit left and it fits
  there. Anything else is refused on its own event as `refund_unattributed` (failed deliveries,
  for a person). Nothing is guessed.
- **Waiting for a person.** Once a refund of an order is refused as `refund_unattributed`, every
  refund of that order that goes through after it is refused too ("waits behind refund …"), and
  none of them is ever credited automatically later. To book them: credit each by hand in Books
  against the order's invoice, in the order they went through, and note them on the order. Do not
  redrive their deliveries: they are refused again. Before booking by hand, check the order has no
  other refund still pending in the Shop; one that went through at the same moment as the refused
  one is the only case the order is not certain (ask engineering).
- **Delivery outside the UK.** The delivery is its own invoice, parked
  (`vat_on_outside_uk_delivery`) until the accountant answers. A refund naming no line is credited
  only when it is everything left on both invoices (a whole-order refund or cancellation): the
  order's part on the order's invoice, and the delivery's part as `LAX-SHOP-CN-<refund>-delivery`,
  parked with the delivery invoice. Release refuses that credit note, and api_app may not move it
  (migration 0388); it is released with the delivery invoice when the accountant's answer ships.
  Any other refund naming no line on such an order is `refund_unattributed`, as above.
- **Settled outside Stripe.** The money did not go back through clearing, and LAX does not hold the
  account it went back from. The credit note is stored parked in **Needs a person** ("This refund
  was settled outside Stripe…"), with no refund from clearing, and is never sent. Release refuses it,
  and api_app may not move it at all (migration 0388). Do not cancel it: it keeps the invoice from
  being credited twice. Naming the account is a later change; until then ask engineering.
- **Refund reversed after it succeeded** (`accounting_refund_reversed_after_credit`). Stripe can
  report a refund failed days after it succeeded (the card issuer could not return it); the money
  is back in the Stripe balance. The Shop keeps the refund `succeeded` (what the order shows as
  refunded is the Shop owner's call), records `reversed_at` and writes `shop.refund.reversed`. The
  worker then cancels the refund's credit notes never sent, and holds an issued one for a person
  with the alert, never refunded from clearing, exactly as for a Bid refund taken back: ask the
  accountant how to reverse it in Books. The refund is left out of the order's other refunds from
  then on.
- **Backstop.** Before refunding a Shop credit note from clearing, the step reads the refund again
  under the note's row lock: only a refund that went through by Stripe (succeeded, not settled
  outside, not reversed) is refunded; otherwise the note is held as
  `accounting_refund_reversed_after_credit` with the alert. This covers a reversal recorded while
  the note was being sent.

Rolling back migration 0388 (`0388_rollback.sql`, after the release) removes only its own ledger
row: `shop_refund.reversed_at` stays (the earlier release does not read it, so a reversal Stripe
reports while it runs is not recorded: check Stripe's failed refunds by hand until 0388 is back), and
api_app's rule keeps both refusals, so a note parked as settled outside Stripe or with an outside-UK
delivery invoice stays parked under the earlier release. Roll back 0388 before 0386 and 0385;
restoring 0385's function by hand would let api_app release such a note unchanged, so do not while
any is parked.

**Renumbered before merge.** This migration was 0386 on its branch (ledger row `1811505600000`,
which is now 0386 Stripe fees and payouts on main) and is 0388 on main. A database that ran the
branch before the renumber holds this migration under 0386's ledger row, and would then skip main's
0386. Before deploying main there, as the owner run
`DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1811505600000;` (on that database the
row is this migration's), then migrate: 0386 and 0388 both apply (0388 replaces the function with
the same body). The buyer's Shop order page does not
show credit notes yet.

## Shop originals invoiced in Books (flow 22)

**What happens.** Staff issue an original's invoice in Shop Admin › Sales. Only while the Shop is
aimed at Books **live** does Books invoice it: no Stripe Invoice is made; Stripe makes a single-use
Payment Link for the stored price, and Shop Admin shows it ("Nothing was emailed. Send … this
payment link …"). Send the buyer that link. Once they pay, the sale takes the next `LAX-INV-` number
from the Shop's counter, and the worker books the contact, the invoice and the payment, and emails
the invoice to the address staff confirmed in the dialog (not to the buyer's LAX account, which
they may not have). In dry run, in the test organisation and with Books off, the buyer gets the
Stripe Invoice, emailed by Stripe, exactly as before: a rehearsal never changes what a buyer gets.

- **A second payment** for an original already paid (another Checkout Session of its link) is
  never applied: finance gets an unapplied-money task and alert (`shop_original_paid_twice`).
  Refund the second payment in Stripe.
- **`accounting_original_invoice_unsent`** (worker error log). An original's Books invoice had
  nobody to go to (a sale issued before the recipient was stored, whose buyer has no reachable
  account). Download the invoice from Finance › Accounting and send it to the buyer by hand.
- **`shop_original_money_returned`** (Shop API log, and an ops alert email "Shop original refunded
  or disputed (not credited in Books)"). A refund, failed refund or dispute of an original paid
  through its link. Refunds of originals are not built yet: Books keeps the invoice and the payment,
  and nothing credits them. Make the credit note (and its refund from Stripe clearing) by hand in
  Books, against the original's invoice, and note it on the sale.
- **Rollback** of the migration keeps every column and its data (issuer, link, number, payment,
  recipient) and removes only the numbering trigger and the attribution function. Roll the release
  back first; apply the migration again with the release that knows it.

## Books notices and the nightly status check (Zoho Books, rehearsal)

Books is still in rehearsal (dry run, or the test organisation only). Nothing below changes
production, and no Books credentials live in the repository. The steps from rehearsal to launch are
in [Zoho Books go-live](./zoho-books-go-live.md).

### Books notices (`POST /webhooks/zoho-books/notices`, Bid API)

**What happens.** A Zoho Books workflow webhook tells LAX that a document changed. Books signs each
request with the webhook's secret token in `X-Zoho-Webhook-Signature`. The Bid API checks the
signature in constant time against `ZOHO_BOOKS_NOTICE_SECRET` and stores a good notice once, in
`webhook_event` (source `zoho_books`), keyed on Books' ids. It keeps only Books' ids and the change
time. A notice is never trusted for money: the worker reads that document's state from Books again
and records what Books says (below). Every answer has no body and `Cache-Control: no-store`.

- **Not configured.** Without `ZOHO_BOOKS_NOTICE_SECRET` the route refuses every notice (503) and
  stores nothing. Set it, 32 characters or more, to the same value as the secret token on the Books
  workflow webhook. Use the test organisation only while Books is in rehearsal.
- **Body.** The workflow sends JSON with `organization_id`, `module` (`invoice`, `creditnote` or
  `customerpayment`), `entity_id` and `event_time` (required: it is inside the signed body, so it is
  the one time a copied notice cannot change). A notice without it, with an `event_time` more than
  24 hours old, or more than 5 minutes ahead of our clock, is refused with a bare 400 and nothing is
  stored. A body over 16 KiB is refused with 413 before it is read. A notice for another
  organisation, or for a document LAX did not issue, changes nothing.

### Setting the Books values on the test environment

Terraform passes both values to the test API and worker; production does not read them (its
variables default to empty, so nothing changes there).

| What | GitHub secret (test environment) | Terraform variable | App setting |
| --- | --- | --- | --- |
| Organisation settings (JSON) | `ZOHO_BOOKS_ORG_CONFIG_TEST` | `zoho_books_org_config` | `ZOHO_BOOKS_ORG_CONFIG` (api, worker) |
| Notice secret (32+ characters) | `ZOHO_BOOKS_NOTICE_SECRET_TEST` | `zoho_books_notice_secret` | `ZOHO_BOOKS_NOTICE_SECRET` (api) |

Both are sensitive and default to empty. Empty means accounting does not run and the notice route
refuses every notice, so applying with the secrets unset changes nothing.

1. **Validate the JSON before storing it.** An invalid value stops the worker at start-up, so run
   `pnpm books:validate-org-config < candidate.json` (or `ZOHO_BOOKS_ORG_CONFIG='…' pnpm
   books:validate-org-config`). It applies the same checks as the worker and prints only the
   entities found. It needs the workspace built once (`pnpm turbo run build --filter=@auction/finance-runtime...`).
2. Save the values as the secrets above on the `test` GitHub environment.
3. Run a **terraform apply on test** (the apply-test workflow). The secrets only take effect on the
   app after that apply; the plan and drift jobs read them for test only.

### Notice signature refused (`zoho_books.notice_signature_failed`)

**What it means.** A request reached the Books notice route with no signature, or one that does
not match the configured secret. It was refused with a bare 401 and nothing was stored. The alert
gives only `reason` (`missing` or `invalid`), never anything from the request. The route is public
and rate limited per client address, like the Xero and Postmark webhooks.

- `missing`: logged at warn only, never sent to Sentry. This is what ordinary internet scanning of
  a public route looks like.
- `invalid`: logged at error and sent to Sentry as a warning, every one grouped into one issue. The
  Sentry alert rule should page on a rate of these (for example more than 10 in an hour), not on
  each event. Until that rule exists (see the PR's known gaps), watch the issue's event count.

**What to do.** A burst of `invalid` right after the secret token changes in Books means the two
copies no longer match: set the same value in Books and in `ZOHO_BOOKS_NOTICE_SECRET`. Rotate it in
Books first, then in the API. Until both match, notices are refused, and the nightly check still
reads every document. A sustained rate of `invalid` with no change on our side goes to security
on-call. Routed to finance on-call with the other accounting alerts.

### The nightly status check (cron `accounting-books-status`, 02:15 London)

**What happens.** The worker reads back from Books each issued Books invoice, credit note and
payment that is due. That is one read per document. Each Books account (one organisation per legal
entity) gets its own page of due documents and its own share of that account's day: at most 300
reads, and none once the account's day would leave fewer than 400 calls for sending. The reads are
taken from the accounts in turn (one each, then the next), so a backlog in one company's account
never fills the page or spends the reads of the other: an account at its cap drops out and the rest
carry on. It stops an account as soon as its share or that account's budget is spent, and the rest
is read the next night. A document a notice named is read first. The run's finish log carries the
reads per account and `accountsAtCap`, so a run stopped on one account's cap can be told from a
quiet night.

Reads a notice asks for during the day draw on a separate share: at most 50 a day, with the same 400
calls kept free, so notices can never spend the night's share or the sender's calls. A notice for a
document read in the last 10 minutes does not read it again: the mark stays and the night's run
reads it first. In the dry run no share is spent, because nothing is read. For each one the worker records the state Books shows (`accounting_books_status`) and
each change (`accounting_books_status_change`, append-only), such as an invoice voided or a document
deleted in Books. Each run is a row in `accounting_books_status_run`. In the dry run nothing is
read and each run says `rehearsal`.

**A payment recorded in Books by hand.** When Books shows a payment against one of LAX's invoices
that LAX did not send (a gallery sale or a cheque entered in Books), the check opens a **finance
task**: "Money received that could not be applied", reason `books_payment_recorded_by_hand`. The task
names the LAX invoice reference, the amount Books applied to that invoice, and Books' payment mode
and date. It is opened once per Books payment and LAX invoice: one cheque split across two invoices
is two tasks, one for each part. **Nothing in LAX is marked paid**, and the check cannot mark a lot, invoice or payment
paid.

A Books payment is LAX's own, and never a task, when its Books id belongs to any LAX payment
document, whatever state that document is in, or when it carries the reference of a LAX payment
whose Books id LAX never learnt. While any LAX payment applied to the invoice is not settled
(pending, sending, unknown, needs review or failed), the check opens no task for that invoice's
other Books payments and does not remember them: it logs `accounting_status_payments_held_back` (a
warning) and looks again on the next read. The hold lasts at most **3 days** from when the payment
was first held (kept per Books payment in `accounting_books_status.held_since`). After that the check
opens the finance task anyway, marked **"Possibly LAX's own payment"**, and raises the warning
`accounting_books_payment_held_back_too_long` once for that payment. A LAX payment stuck in needs
review or failed therefore delays a hand payment's task by 3 days at most, never for good.

**A task marked "Possibly LAX's own payment".** A LAX payment on that invoice has been unresolved
for more than 3 days, so this Books payment may be LAX's own. Check that unresolved LAX payment on
the accounting attention list first: if the Books payment is it, resolve LAX's payment document and
close the task without recording anything. Otherwise handle the task as below.

**What to do with the task.** First check that it is not a LAX card payment whose Books document is
still unresolved: look up the invoice reference on the accounting attention list and in Books, and
compare the payment's reference, amount and date with LAX's own payments for that invoice. If it is
LAX's own payment, resolve LAX's payment document and close the task; do not record it again. Only
then, for a real payment entered in Books, check that the money arrived and record the payment in
LAX the usual way, or correct Books if the payment was entered by mistake.

### Status check missed (`accounting_status_check_missed`)

**What it means.** While Books is aimed at for some product, no nightly status check has finished
for more than 26 hours. The check's Sentry cron monitor (`accounting-books-status`) also shows the miss.

The 26 hours count from the last run that finished. If none ever finished, they count from the
first run that ever started (`accounting_books_status_run`), a stored time that worker restarts do
not move. If no run has ever started, the alert can only count from the worker's start, so with
deploys inside a day it stays silent: **a cron that never fires is caught by the Sentry cron
monitor `accounting-books-status`, not by this alert.** That monitor's slug must be configured for
this case to reach anyone: add `accounting-books-status` to `SENTRY_MONITOR_SLUGS` and create the
cron monitor (daily, 02:15 Europe/London, about 60 minutes margin). The check runs on its own
queue (`accounting-books-status`), apart from the daily Stripe reconciliation, and has no
heartbeat: a nightly job would fail a freshness check most of the day.

**What to do.** Look at the worker logs for `accounting_status_check_finished`, or for the job's
failure on Failed jobs. A run that keeps failing is recorded with outcome `failed`. A run stopped
by the budget (`budget_spent`) still counts as run: the rest is read the next night. Books being
unavailable for a while is not an error, and those documents are read again next time. Nothing
waits on this check: sending, invoices and payments go on without it.

### The status check's migration (0387)

`0387_accounting_books_status.sql` adds the three tables above. **Rollback:** stop the worker's
`accounting-books-status` job, then run `0387_rollback.sql`. It drops the three tables (what Books
said is lost; the finance tasks already opened stay) and deletes only this migration's ledger row
(`created_at = 1811592000000`), so a later deploy applies it again. It does not depend on 0385 or
0386, and rolling it back leaves them in place.

**Renumbered before merge.** This migration was 0385 on its branch and is 0387 on main (0385 is
the Bid refunds migration, 0386 the Stripe fees one). A database that ran the branch before the
renumber (the rehearsal test database, say) holds these tables under 0385's ledger row, and cannot
migrate to main as it is: its ledger row has the same time as main's 0385, so main's 0385 would
be skipped. Before deploying main there, run the branch's old rollback (the branch's
`0385_rollback.sql`, not main's: it drops these three tables), then, as the owner, make sure that
ledger row is gone: `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1811419200000;`
(on that database the row is this migration's, not the refunds one). Then migrate: 0385, 0386 and
0387 all apply.

## Stripe fees, payouts and the daily reconciliation (`accounting_reconciliation_mismatch`)

Plan v2, flow 25. Rehearsal only: Books stays in dry run, and the job only ever **reads** Stripe.

**What happens.** Every day at 05:30 Europe/London the worker's `accounting-reconcile` job:

1. Reads each Stripe account's balance transactions created since its stored cursor
   (`accounting_stripe_cursor`), a day's window and 100 a page at a time, up to ten minutes ago.
   The cursor moves only once a window is fully recorded, so a dropped connection is read again
   next run.
2. Decides each transaction once (`accounting_stripe_balance_txn`, append-only, keyed on the
   Stripe account and transaction id), in one database transaction with its documents:
   - Stripe's fee (on a charge, a dispute, an instant payout, or one of Stripe's own fees) becomes
     an **expense** paid from Stripe clearing, `LAX-<P>-EXP-<balance transaction>`;
   - a payout becomes a **transfer** from Stripe clearing to the bank, `LAX-<P>-TRF-<payout>`.
   Stripe ids keep their case in the reference (each capital is written `-` and the letter:
   `txn_1AbC` is `txn_1-ab-c`). Amounts are whole pence, exactly as Stripe reported them. The
   charge, refund or dispute amount itself is never booked here.
3. Reports yesterday for each company aimed at Books (see below), stores the report and records it
   (`accounting_reconciliation_report`).

Two runs at once, or a run repeated, book nothing twice: whichever inserts a transaction's row
books it; the other finds the row and does nothing.

**The "not issued" figure.** The daily report's "not issued" count and amount cover only
documents still on their way: state `pending` (queued), `sending` (handed to the sender) or
`unknown` (the send's outcome is not known yet). Parked documents (`needs_review` with a
`accounting_parked_*` reason) have their own "parked" line. `failed` documents, and
`needs_review` documents for any other reason, are on no line of their own: they show up only as
a difference (`differencePence`) or a count mismatch for their type, and so raise the
`accounting_reconciliation_mismatch` alert; a difference with nothing "not issued" or parked
usually means one of them. What to do with each: `pending` and `sending`
need nothing unless they stay put for more than a day (then check the worker logs and the Failed
jobs list); an `unknown` document is read again by the status check, so leave it until the next
run and ask engineering if it is still `unknown` after two; parked, `failed` and other
`needs_review` documents need a person (see "Needs a person" in the admin accounting view), and
the report's totals are not clean until they are cleared.

**Books call budget.** Each expense or transfer costs one to two Books calls (the create, and a
lookup when the sender needs one). A day brings one expense per card payment (Bid and Shop), one
transfer per payout (usually one a day per account), and Stripe's own fees (a few a month): 150
card payments a day is about 150 to 300 calls of the default `ZOHO_BOOKS_DAILY_CALL_BUDGET` of
1,000. Two limits keep this from crowding out buyer-facing documents: the sender hands out
expenses and transfers only after every other document waiting, and one run books at most 200
transactions **per Books account** (each company's organisation has its own daily budget and rate
window, so the cap is counted per account too: a catch-up in one company's Stripe account can
never spend the other's share, and each account's own backlog goes on over its next runs). Until an
account is through, the report shows it `not_read_through`. Check these figures against real volumes
before the test organisation step.

**Which company.** Only stored LAX rows decide, never a guess:

- a payout, and Stripe's own fees: the Stripe account's row in `accounting_stripe_account`;
- anything from a charge (a fee on a card payment, a refund, a dispute): the Bid payment or payment
  group, or the Shop order, that LAX stored with that charge or PaymentIntent. (The worker cannot
  read a Shop order's PaymentIntent; the definer function `accounting_stripe_shop_order` answers
  only which order holds one.)

**Parked for a person** (`outcome = 'parked'`, the reason in `park_reason`), never booked:

| Reason | What it means | What to do |
| --- | --- | --- |
| `unattributable` | No stored row names the charge (a payment taken outside LAX, a private sale charge, a Stripe adjustment). | Find what it is in Stripe; book it by hand in the company's Books. |
| `attribution_conflict` | Stored rows name two companies, or one company's charge is in the other company's Stripe account. | Check the account and the charge; book it by hand where it belongs. |
| `fee_refund` | Stripe gave a fee back (a negative fee, or a credit of one of its own fees). | Book the credit by hand against the Stripe fees account. |
| `payout_reversed` | A payout failed or was cancelled and its money came back. | Reverse the payout's transfer in Books by hand, if it was booked. |
| `not_in_pounds` | Not GBP. | Books are kept in GBP only: ask the accountant. |
| `bad_amounts` | Stripe reported amounts that cannot be (a payout into the balance). | Ask engineering. |
| `unrecognised` | The ledger or the Books queue refused a value Stripe reported (an id of an unknown shape, a reference already holding another document). The log line `accounting_stripe_transaction_parked_instead` names it. | Ask engineering; book it by hand once understood. |
| `was_cancelled` | Its document was cancelled by a rollback of migration 0386 and the migration was applied again: that document is never sent. | Book it by hand in Books (the cancelled document shows what it was). |

For an `unrecognised` row whose id Stripe reported in an unexpected shape, the stored
`balance_transaction_id` is a digest (`txn_` and 48 hex characters of a SHA-256 of the original), not
Stripe's id, and its type and currency may be placeholders (`unrecognised`, `xxx`). The original
Stripe id is not stored in the database: it is the `id` field of the worker's
`accounting_stripe_transaction_parked_instead` log line (with `stripeAccountId` and `type`), and
Stripe itself holds the transaction.

A parked transaction is never decided again by the job. Each one appears in that day's report.
`outcome = 'not_aimed'` means Books was not aimed at the product when it was read: it is recorded
and is not booked later (the same rule as the projector: turning Books on books what happens from
then on).

**The report** is JSON in document storage under
`accounting/reconciliation/<company>/<day>/<time>.json` (private: same storage and rules as the
stored invoice copies, never the repository). Ids and amounts only, no names or emails:

- **by type** (payments, Stripe fees, payouts) for the day: what LAX says (fees and payouts from the
  transaction rows, payments from the documents LAX registered) against what Books holds (issued
  documents for the target), with counts. Documents still on their way (`notIssuedCount`,
  `notIssuedPence`) are shown and are not a difference;
- **parked**: the day's parked transactions;
- **accounts not read** (`accountsNotRead`, and `complete: false`): a Stripe account whose figures
  the report cannot rely on. `no_opening`: its row has no opening, so it is never read.
  `balance_not_read`: no key in `STRIPE_BOOKS_READ_KEYS` reads it, or the balance read failed.
  `not_read_through`: its read failed or stopped before the end of the day. `not_registered`: a key
  reads an account no `accounting_stripe_account` row names (shown in every company's report);
- **clearing**: the opening balance plus payments, less fees and payouts, as Books holds them,
  against Stripe's balance (available and pending, GBP) now; documents still on their way are
  shown as in flight, not as a difference. Movements since the opening that the clearing figure
  does not take from Books (Bid's seller transfers and their reversals, refunds, dispute amounts) are shown by type as
  `knownUnbooked`, from the recorded balance transactions, and are not a difference either. Only the
  documented types count (`transfer`, `transfer_cancel`, `transfer_refund`, `transfer_failure`,
  `refund`, `payment_refund`, and `adjustment` for dispute amounts); a movement of any
  other type stays in the clearing difference and alerts. Not compared until every Stripe
  account of the company has its opening balance stated;
- **held transfer funds**: Bid seller payouts scheduled or blocked, still in the Stripe balance.
  Not tracked for London Art Exchange yet.
- **payouts** (PR 12): the day's payouts from the payout ledger (Bid: made that day; Shop: paid
  that day) against their bills, and the day's paid payouts against their bill payments: issued,
  on their way, and parked (shown, not a difference). A payout with no document registered, or a
  document for another amount than the ledger's net, is a mismatch. A payout paid by Stripe
  transfer is counted once in clearing: its payment is in the Books figure, and the same amount is
  taken out of the known `transfer` movements (`transfersBookedAsPayoutPaymentsPence`).

**Alert.** Any mismatch (a type whose totals or counts differ, a parked transaction, an account not
read, clearing that does not agree, a payout whose bill or payment is missing or differs) raises `accounting_reconciliation_mismatch` (error) with the
company, the day, the count and the report's storage key. Open that report first. A clearing
difference is what remains after the known unbooked movements, so it is a real one (a missed
payout, a wrong fee). Bid refunds are refunded from clearing in Books by the credit note refund
step, but the clearing figure here does not count them yet, so they stay in the known list; when
it does, take `refund` out of the known list in the same change, or it is counted twice.

**Missed run.** The job checks in to the Sentry cron monitor under `accounting-reconcile`. A failed
read of one account (Stripe down, a revoked key) does not stop the other accounts or the report:
the report is made and the job then fails, so the queue tries it again (three attempts, five
minutes apart) and the failure is reported like every worker job. The failed account's cursor does
not move, so nothing of it is lost.

**Set-up** (before the rehearsal; nothing here is set in production by this change):

1. For each Stripe account, create a **restricted key** with read access to Balance, Balance
   transaction sources and Payouts only, and set the worker's `STRIPE_BOOKS_READ_KEYS` to them,
   comma separated (`rk_…` only; a secret key is refused at start-up). Unset, the job reads no
   account.
2. As the database owner, add one row per account (an application role cannot):
   `insert into accounting_stripe_account (stripe_account_id, product, opening_balance_pence, opening_on) values ('acct_…', 'bid', <Stripe GBP balance in pence at the start of that day>, '<YYYY-MM-DD>');`
   The product names the company (`bid`: London Auction Xchange; `shop`: London Art Exchange). The
   opening is the balance the Books clearing account opened with; the first run reads from the
   start of that day.
3. Ask the accountant for the Stripe fees expense account and the bank account Stripe pays into,
   for each organisation, and add them to `ZOHO_BOOKS_ORG_CONFIG` as
   `"stripe": { "feesAccountId": "…", "bankAccountId": "…" }`. Until then every fee and payout is
   refused by the adapter (`zoho_books_mapping_stripe_accounts_missing`) and waits for a person.
4. Add `accounting-reconcile` to `SENTRY_MONITOR_SLUGS` and create the cron monitor (daily, 05:30
   Europe/London, about 60 minutes margin). Add a Sentry issue alert on the worker project for the
   message `accounting_reconciliation_mismatch`, routed to finance on-call.

**Renumbered before merge.** This migration was 0385 on its branch and is 0386 on main (0385 is
the Bid refunds migration). A database that ran the branch before the renumber (the rehearsal test
database, say) holds this migration's tables under 0385's ledger row, and cannot migrate to main
as it is. Before deploying main there, run `0386_rollback.sql`, then, as the owner,
`DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1811419200000;` (on that database the
row is this migration's, not the refunds one), then migrate: 0385 and 0386 both apply.

**Rollback.** `0386_rollback.sql` cancels every queued or failed expense and transfer (each with a
`cancel` history row) before it drops the new tables and function; the kind, reference and totals
CHECKs come back `NOT VALID`, so rows already written stay. Stored reports stay in storage. If the
migration is applied again later, the job reads Stripe again from each opening day; a transaction
whose document the rollback cancelled is parked `was_cancelled` (it is never sent) and must be
booked by hand. Roll back 0386 before 0385.

## Related

- [Scale monitoring](./scale-monitoring.md)
- [On-call](./on-call.md)
- [Buyer payment flow](./buyer-payment-flow.md)
- [Zoho Books go-live](./zoho-books-go-live.md) (test proof, wipe, `books:backfill` after an outage)

## Catalog Connect enforcement (Stripe)

When `STRIPE_SECRET_KEY` is **not** set in the API/web environment, Connect readiness checks are disabled and lots can be scheduled without seller payout setup. This is intentional for local/dev stacks without Stripe.

When Stripe **is** configured:

- Lots **with** a `sellerLegalEntityId` must have an approved legal entity with Connect payouts enabled and no outstanding requirements before publish/schedule (API + admin UI readiness).
- Lots **without** a `sellerLegalEntityId` skip Connect checks (platform-catalog / legacy inventory paths). New lot create requires a seller; attach and legacy rows may omit one by design.

If production shows unexpected publish without Connect, verify `STRIPE_SECRET_KEY` is present on API containers and the lot has a seller assigned.
