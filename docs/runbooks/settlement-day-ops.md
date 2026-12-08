# Settlement day ops (Monday 09:00 UTC)

The Monday run happens by itself only when `PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED=true` on **both** the worker and the API (set the same value on each). It is off by default: payouts are sent from the admin dashboard.

When it is off:

- No weekly job is registered, so no run is expected. **Pause the Sentry cron monitor `payout-settlement`** while it is off, and resume it when automatic payouts are switched on.
- The API endpoint `POST /internal/jobs/bulk-payout-settlement` answers `409 {"error":"automatic_payouts_off"}` before taking the lock or touching Stripe, so a call by hand is refused too.
- A run that still starts (left in the queue, or the endpoint called by the worker) is refused: it logs `bulk_payout_settlement_refused` at error level, sends an **error** check-in to the monitor, does not write the `payout-settlement` heartbeat and adds one to `payout_automatic_run_total{outcome="refused"}`. It is not retried.
- A run in which a transfer failed ends the same way with `outcome="partly_failed"`, in both worker-owned and API-rollback mode (the worker reads the API's answer). A run that did nothing because the payout kill switch is on, or the API reports the cron as not configured (503), counts as `outcome="skipped"`. Any other failure counts as `outcome="failed"`. Only `completed` and `deferred` (another run held the lock) are healthy.
- If the worker has it on and the API does not, a run in API-rollback mode is refused by the API and shows as `refused`: set both.

Bulk seller settlement runs on a **single owner** per environment. Confirm flags before reading logs:

| Mode | Config fingerprint | Execution path |
|------|-------------------|----------------|
| **API rollback (default)** | `FINANCE_CRON_EXECUTION_OWNER=api_rollback`, `FINANCE_CRON_API_ROLLBACK=true` | Worker BullMQ job → `POST /internal/jobs/bulk-payout-settlement` on API (`apps/worker/src/jobs/bulk-payout-settlement.ts`, `apps/api/src/routes/internal-cron.ts`) |
| **Worker-local** | `FINANCE_CRON_EXECUTION_OWNER=worker`, `FINANCE_CRON_API_ROLLBACK=false`, matching on API + worker | Worker runs `runWorkerBulkPayoutSettlement` in-process; API finance routes return **409** |

Shared Redis lock: `payout:settlement:lock` (API and worker use the same key). Lock contention should log `bulk_payout_settlement_skipped_locked` or `bulk_payout_settlement_deferred` — not a silent success.

## Pre-flight (Friday before)

- [ ] Stripe Connect accounts for active sellers show **payouts enabled** (refresh via Connect status endpoint — live-synced from Stripe when configured).
- [ ] Migrations **0072**+ applied (unique sale line per payment; required before settlement scale-up).
- [ ] No payout rows stuck in `failed` without owner.
- [ ] Redis and API healthy; `CRON_INTERNAL_SECRET` set identically on API + worker when using API rollback.
- [ ] CI smoke: `pnpm --filter @auction/background-runtime build && node scripts/ci/run-runtime-ownership-smoke-gates.mjs` green (`settlement.bulk_payout` → parity suite).

## Ledger model (settlement)

- Sale lines at settlement use the **gross** captured payment amount.
- Pre-settlement refunds/disputes appear as negative **adjustment** lines on the open payout (or clawback payout); they are not netted again into the sale line amount.
- Multiple partial refunds on the same payout aggregate into one refund line per payment.

## Open payout and hourly preparation

- A seller has one open payout. An hourly worker step (`payout-preparation`, ten past each hour) adds every sale that has cleared to it, and opens one only when there is something to add. It moves no money and sends nothing. Staff can run the same step for one seller from **Payouts › Settlement run**.
- A sale joins on the day its hold ends: the hold counts in calendar days from the London day the card payment was captured, or the day a recorded bank transfer was received. Each line stores the day the payment is dated, the day the hold ends and the day the seller is to be paid by.
- The step does nothing while a hold, the settlement period or when it starts is unset (`payout_hold_days_*`, `payout_settlement_period_business_days`, `payout_settlement_start` in the finance settings). The worker logs `payout_preparation_finished` with `preparable: false` and what is missing. A site must have these set before its sellers can be paid.
- The hourly step has its own queue, `payout-preparation` (job `payout-preparation`, repeat id `hourly-payout-preparation`), apart from `payout-settlement`, so an older worker never takes it for the weekly run.
- A seller whose open payout is being paid is skipped, and a seller with more than one open payout is skipped until the backfill has combined them.
- Heartbeat `payout-preparation`; a pass where any seller failed is reported as failed and tried again the next hour.

**Paying a payout through Stripe (Send now).** A payout is paid as one Stripe transfer per sale, each from that sale's own charge, plus at most one for approved extra payments. Pressing pay moves it to `sending`; the transfers are then created one by one, each written as `pending` under its own idempotency key before Stripe is asked.
- A transfer Stripe refused for certain is `failed`: the payout ends `failed` ("£7,524.00 of £8,467.00 sent · 1 transfer refused") and **Retry** sends only the lines left. A transfer whose answer was lost (timeout, server error, key already in use) is `outcome_unknown`: it is never sent again under a new key, and the payout stays `sending`.
- The send itself is a worker job on a queue of its own, `payout-send` (heartbeat `payout-send`): pressing pay (or Retry) writes `payout.send_requested` and returns at once. The `payout_send` projector reads those events under a row lock and adds one job for each; the job sends that payout's transfers within a four-minute budget (it stops between two lines, never in the middle of a Stripe call, and the sweep goes on from there). A payout whose job keeps failing is tried three times with a wait, then shows in Failed jobs (and Sentry); it never holds up another payout's job.
- **The payout switch** (`DISABLE_PAYOUT_SETTLEMENT=true`) pauses the send job too. A press is still recorded and waits: the projector leaves the requests unread, so they go out when the switch is off again. The sweep and the reconcile are paused with it.
- **A worker without a Stripe key** takes no requests: the `payout_send` projector logs `payout_send_stripe_not_configured` at error level and returns, so no request is consumed that cannot be sent and the other projectors keep running. A queued job on such a worker fails with the same code and lands in Failed jobs.
- **Rolling the send queue back:** stop the worker (or set the switch), then drain `payout-send` (`removeOnComplete`/`removeOnFail` keep 200/500 jobs). Nothing is lost: every request is also in the outbox and every payout still `sending` is picked up by the sweep, and a send is safe to run again at any time. To go back to the release before the queue, roll the image back; the older release does not read `payout.send_requested`, so payouts left `sending` are retried by a person once the new release is back.
- Two jobs look after sends that stopped, each on its own queue every five minutes, with their own heartbeats (`payout-send-sweep`, `payout-send-reconcile`). Neither creates a transfer. The sweep queues a payout that has been `sending` for fifteen minutes with nothing touched through the outbox, and again after 30 minutes, an hour and so on up to every six hours, with no end (the count and time are columns of the payout, `send_requeued_at` and `send_requeue_count`); one still stalled after it was queued again is raised, at most once a day. A staff **Retry** on a payout still `sending` is allowed only when the send is stalled and no transfer is pending or unknown (a send that stopped before writing anything). The reconcile looks every unanswered transfer up in Stripe by the payout's transfer group: a transfer found is recorded and its payout's send queued again to go on with the rest; a transfer written and never asked for is resumed only after a re-check of its lot; one still unknown is never treated as not sent.
- Finance, with the ops inbox copied, gets a task when a payout is still `sending` after it was queued again (one a day), when a transfer is unknown after an hour and again after a day (the payout is then marked as needing attention, `send_needs_attention_at`, and stays `sending`; the mark is its own column, never the payout's failure reason), when a transfer is refused (`payout.transfer_failed`), and when Stripe reports a transfer for a line recorded as refused or never sent. Resolve an unknown transfer by checking the transfer group `payout:{payout id}` in Stripe; the "Check with Stripe" action that does it from the payout page arrives with the payment actions.
- **A payout marked "Needs attention"** (status Sending with a warning badge and "since <date>", in the payouts list, the Needs attention view and the payout panel) means one thing: a transfer on it has been unknown for over a day (`send_needs_attention_at`, set only by the reconcile). Stripe may hold that transfer; nothing has been paid twice and nothing more is sent on its own. Staff see the badge, the date it was flagged, and the notice "We couldn't confirm one transfer with Stripe. We're checking every few minutes; don't pay this another way until it's settled." **Retry is not offered**, and the server refuses it ("A transfer on this payout is still waiting on Stripe"). Do not pay the seller another way. The reconcile keeps looking; once it finds the transfer it records it and the send carries on by itself. If it stays unknown, the "Check with Stripe" action that settles it by hand is not built yet: escalate to the finance lead, who checks the transfer group `payout:{payout id}` in Stripe. The Payouts attention strip counts these payouts and links to the Needs attention view.
- **Retry on a payout still "Sending"** (button "Retry unsent", with the amount that has no transfer) is offered only for a stalled send with nothing pending or unknown: nothing has touched it for 15 minutes (a requeue by the sweep counts as activity, so right after one Retry is refused until the send has been quiet again), and no line has a transfer waiting on Stripe's answer. Retry asks for a reason, starts a new send round (clears the re-queue backoff and any flag, one `payout.send_requested` event), and sends only the lines with no transfer; a paid line is never sent again. The server decides again under the payout's lock: a retry while a worker is mid-send, or while any transfer is pending or unknown, is refused, and of two presses at once one is accepted. `payout.transfer_retry_requested` is recorded only for an accepted retry; a refusal is logged as `payout_transfer_retry_refused`. If the send stalls again, the cause is still there: read the failure notice and escalate to engineering rather than retrying repeatedly.
- Stripe's `transfer.created` confirms each transfer by the disbursement ID in its metadata. The payout moves from `in_transit` to `paid` (method Stripe) only when every one of its transfers is confirmed.
- A payout with transfers sent this way is never sent by the single-transfer path (the weekly run, and Retry on payouts from before): it refuses with `payout_has_line_transfers`.
- A seller's own bank returning a payout from their Stripe account (`payout.failed` on the Connect destination) is recorded on the seller and raised to finance, ops inbox copied. The destination must subscribe `payout.failed` (see `stripe-connect-go-live.md`).

### Combining open payouts (once, with settlement and payout jobs switched off)

1. `pnpm --filter @auction/db db:backfill-payout-modes` is a dry run: it lists every payout it would combine and every Books bill it would cancel (with the payout that is billed again, and the new reference), and what it leaves.
2. Rehearse on a copy of the database and compare the dry run with the result.
3. `... db:backfill-payout-modes -- --apply` writes it in one transaction: combines each seller's open payouts onto the oldest, cancels the bills that were never sent, and builds the one-open-payout index once no seller has more than one open payout. A bill that was already sent is left, with its seller's payouts, and a person cancels it in Books first.
4. The write can be aborted by a deadlock against live webhooks (it takes the payout table briefly). It rolls back whole and changes nothing: run it again.

## Monday 09:05 UTC

1. Check worker logs for `bulk_payout_settlement_entity` / completion (worker-local) or API internal cron success (rollback mode).
2. Spot-check **3 random payouts** in admin: status `paid` or correctly `scheduled`/`in_transit`.
3. Verify Stripe **Transfers** list for the batch window.
4. If any `scheduled` payout remains without transfer **>24h** after the window, page finance + engineering (see [worker-runtime-cutover.md](./worker-runtime-cutover.md)).

## Common failure modes

| Failure | Action |
|---------|--------|
| 401 on internal cron | Rotate `CRON_INTERNAL_SECRET` consistently or fix typo (rollback mode). |
| Redis lock contention | Look for `deferred` / `settlement_already_running` logs; retry next hour; do not force-delete lock without ops review. |
| Transfer blocked (Connect) | Seller onboarding incomplete — notify account manager. |
| Worker owner but 409 from API | Misconfigured owner flags — worker should not call API for finance crons when `FINANCE_CRON_EXECUTION_OWNER=worker`. |

## Escalation

- Finance + engineering lead if any **paid** payout lacks Stripe transfer after 2h.

## Related

- [Worker runtime cutover](./worker-runtime-cutover.md)
- [Redis queue replay](./redis-queue-replay.md)
- [Stripe incident](./stripe-incident.md)
