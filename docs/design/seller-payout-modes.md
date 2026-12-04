# Seller payouts from the dashboard: pay with Stripe, automatic by choice, or paid by hand

LAX Bid (London Auction Xchange LTD). Design for review; nothing here is built yet. No production code changes in this PR.

## Summary

Finance should decide, from Bid admin, how and when each seller is paid. Three ways to pay, one payout model:

1. **Pay with Stripe (the default).** Staff open a payout, check its sales, deductions, net and destination, and press **Pay £x with Stripe**. Nothing leaves LAX until someone presses that button and confirms it's them.
2. **Automatic, by choice.** An Administrator can switch automatic payouts on, and Finance then picks the sellers who are paid automatically. The dashboard says, on the seller, the payout and the list, that this seller will be paid automatically and on which day. Guard-rails send anything unusual back to a person.
3. **Paid by hand.** When a seller is paid outside Stripe (for example by bank transfer), staff record it on the payout: date, method, reference, and an optional proof. The payout shows as paid, the seller is told, Books records the payment from the right bank account, and Stripe can never pay the same payout again.

Underneath, three money fixes make all three safe:

- **One transfer per sale.** Each sale on a payout is sent as its own Stripe transfer, tied to the charge that paid for it. The payout is the grouping. A payout covering many sales no longer depends on the first sale's charge being large enough.
- **Money owed back is taken from the next payout.** A refund or lost dispute after a payout leaves the seller owing money. That balance now sits on the seller's one open payout, and new sales are added to the same payout, so the next payment is already reduced, whichever way it is paid.
- **Partial reversals are recorded as partial.** A Stripe transfer reversed by £300 of £5,000 shows £300 recovered, not "payout reversed".

Seller statements become final documents, issued when a payout is paid, opened through short-lived signed links, and reissued as a new version if a line changes later.

## Where things stand today (from the code)

| Area | Today | Files |
|---|---|---|
| Payout statuses | `scheduled`, `in_transit`, `paid`, `failed`, `reversed`, `clawback_pending`, `transfer_blocked`. Lines: `sale`, `refund`, `dispute`, `chargeback`, `platform_credit`, `adjustment`, `reversal`. | `packages/types/src/payout.ts`, `packages/db/src/schema/payouts.ts` |
| What can join a payout | A captured payment with a Stripe charge or intent, not already on a payout, not LAX-owned stock, not settled outside LAX, not in a dispute waiting for allocation. No waiting period after the buyer pays. Released private-sale deals join the same way. | `packages/persistence/src/repositories/drizzle-payout.repository.ts` (`awaitingSettlement`), `packages/finance-runtime/src/payout/payout-settlement.ts` |
| Making a payout | Staff run a settlement for one seller from **Payouts › Settlement run** after checking a preview; the run pays exactly the confirmed figures or refuses with `figures_changed`. Each run creates a new payout in `scheduled`. Seller commission comes from the signed agreement's snapshot on each sale. | `apps/web/src/app/admin/(finance)/payouts/settlement/page.tsx`, `apps/web/src/components/admin/payout-settlement-workspace.tsx`, `apps/api/src/routes/payouts.ts` (`/run-settlement`), `packages/finance-runtime/src/payout/settlement-seller-terms.ts` |
| Sending money | Only the weekly bulk run (Monday 09:00 UTC) and **Retry transfer** on a failed payout call Stripe. Since the automatic run was switched off by default, a payout that staff create stays `scheduled` with no button to send it. | `packages/finance-runtime/src/payout/payout-bulk-transfer.ts`, `apps/worker/src/workers/register-payout-workers.ts`, `apps/worker/src/jobs/bulk-payout-settlement.ts`, `apps/api/src/services/admin/admin-failed-payout-retry.service.ts` |
| The transfer | One Stripe transfer per payout, for the whole net, with the first sale's charge as its source. The payout row is locked while the amount is read and the transfer decided; Stripe is asked what it already holds before any create; the idempotency key names payout and amount. | `packages/finance-runtime/src/stripe/connect-transfer-initiation.service.ts`, `packages/stripe-connect/src/connect-transfer-decision.ts`, `packages/stripe-connect/src/connect-adapters.ts` |
| Money owed back | A refund or dispute after a payout is recorded as a negative line on a seller payout; a payout still negative at send time becomes `clawback_pending` and finance recovers it by hand. Decision 5 sets the target. | `packages/finance-runtime/src/payout/payout-adjustment.service.ts`, `docs/runbooks/dispute-clawback.md` |
| Transfer reversals | `transfer.reversed` moves the whole payout to `reversed`, whatever the amount; a second reversal on the same transfer adds no line. | `apps/api/src/services/stripe/connect/connect-transfer-webhook.service.ts`, `apps/api/src/services/stripe/connect/connect-transfer-shared.ts`, `apps/api/src/services/payout/payout-admin.ts` |
| Staff actions | **Mark paid** (asks for a Stripe transfer ID, free text, and writes it as the payout's transfer), **Add adjustment**, **Retry transfer**, **Adopt Stripe transfer**, **Release for retry**, **Reverse** (Administrator, typed phrase). All need `payout.process` or `payout.reverse` and a recent sign-in. | `apps/web/src/components/admin/payouts/payout-money-actions.tsx`, `apps/api/src/routes/payouts.ts` |
| Staff list | **Finance › Payouts**: status views, summary strip (scheduled, in transit, net payable, failed or clawback), attention strip, queue panel on row click. The settlement page still says "The nightly run settles everyone else". | `apps/web/src/components/admin/payouts/payouts-staff-list.tsx`, `apps/web/src/lib/admin/finance/payouts-staff-list.vm.ts`, `apps/web/src/components/admin/payouts/payout-quick-view.tsx` |
| Roles | Finance has `payout.read` and `payout.process`; `payout.reverse` is Administrator. A payout reversal is never by the person who processed it. No amount limit and no second approver on any payout action. | `packages/types/src/role-policy/staff-capability-matrix.ts`, `apps/api/src/middleware/require-capability.ts` |
| Step-up | Staff "Confirm it's you": a recent sign-in (15-minute sliding window) on every payout change, with the kit's in-place dialog. | `apps/api/src/middleware/require-recent-staff-auth.ts`, `docs/design/staff-design-standard.md` (FBK-7) |
| Seller's Stripe account | `stripe_connect_account_id`, charges enabled, payouts enabled, requirements due, disabled reason on the legal entity. Seller set-up at **Selling › Payout setup**. A "bank details changed" notice exists. | `packages/db/src/schema/legal-entities.ts`, `apps/web/src/app/(client)/selling/payout-setup`, `packages/email/src/templates/payout-bank-changed-notice.tsx` |
| Seller side | Payouts list and payout page in the selling workspace and LAX Account; emails for payout started, transfer failed, transfer blocked, clawback required; a statement PDF made on first request and kept. | `apps/web/src/app/(client)/selling/payouts`, `apps/account/src/app/account/selling/payouts/page.tsx`, `packages/email/src/templates/payout-initiated-notice.tsx`, `apps/api/src/services/finance/payout-statement-application.service.ts`, `apps/worker/src/jobs/payout-statement.renderer.ts` |
| Books | A bill when a payout is created; the bill paid in full from Stripe clearing when it is paid. A payout paid without a Stripe transfer is parked (`payout_paid_outside_stripe`) for the accountant. Settings live in `bid_finance_setting`. | `apps/worker/src/finance/accounting/accounting-event-routes.ts`, `packages/accounting-domain/src/projection/payouts.ts`, `packages/persistence/src/repositories/accounting/drizzle-payout-accounting-facts.reader.ts`, `packages/db/src/schema/bid-finance-setting.ts` |
| Automatic run switch | Worker env `PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED` (default off). The internal endpoint `/internal/jobs/bulk-payout-settlement` is guarded by the cron secret, the finance worker gate and `DISABLE_PAYOUT_SETTLEMENT`. Decision 11 sets the target. | `apps/worker/src/env.ts`, `apps/api/src/routes/internal-cron.ts`, `apps/api/src/services/cron/settlement-cron.service.ts`, `docs/runbooks/settlement-day-ops.md` |
| Shop precedent | LAX Admin already has a "mark payout paid" confirm on the kit (payee, amount, reference, step-up). Books tells Stripe-paid and hand-paid Shop payouts apart. | `apps/shop-admin/src/components/payouts/mark-payout-paid-dialog.client.tsx` |

## Decisions at a glance

| # | Decision | Recommendation |
|---|---|---|
| 1 | Lifecycle and "ready to pay" | One open payout per seller collects lines. A sale joins it only once its buyer's payment has cleared and been held 14 days. A derived readiness (not a new status) says whether the payout can be paid: no open dispute, positive net, destination ready. One new status, `sending`; `paid` records its method. |
| 2 | Pay with Stripe | Payout page → review → "Pay £x with Stripe" → confirm with reason + step-up → background send. One transfer per sale line with its own source charge. Batch pay from the list. Partial success keeps sent lines; retry sends only what is left. |
| 3 | Paid by hand | "Mark paid outside Stripe" with date, method, reference, optional proof. Only from a ready payout with nothing sent. Correct details: Finance. Undo: Administrator, not the recorder. Books pays the bill from the chosen bank account. |
| 4 | Automatic by choice | Global switch (Administrator) plus per-seller opt-in (Finance). Weekly, Monday 10:00 London. First payout, large payouts and recently changed bank details always go to a person. Env flag stays as a hard kill switch. |
| 5 | Money owed back | Netted on the seller's one open payout in every mode. Pay is disabled while the net is zero or below. After 30 days a "Recover" task offers reverse, invoice or write off. Each Stripe reversal is its own line. |
| 6 | Sellers without Stripe | Per-seller "How we pay this seller": Stripe or Outside Stripe. No Stripe account or set-up unfinished: Stripe pay disabled with the reason; pay by hand still possible. |
| 7 | Seller experience | Statement issued when paid, versioned, private, opened by short-lived signed link. One "paid" email per mode with the right wording. Seller sees "Waiting to be paid", "On its way", "Paid". |
| 8 | Staff screens | Payouts list with views Ready to pay, Waiting, Automatic, Needs attention, Sending, Paid, All; row opens the payout's own page; batch pay; every state specified below. |
| 9 | Permissions and checks | `payout.process` pays and records; new `payout.automation.manage` (Administrator) for global settings; second approver at or above £10,000 (configurable); every action audited. |
| 10 | Books | One bill per payout (as today); one bill payment per money movement, from Stripe clearing or the chosen bank account; a daily reconciliation report. |
| 11 | Hardening and alerts | Internal endpoint refuses when automatic is off; a refused or failed run is never reported healthy; alerts for failed sends, unknown outcomes and payouts ready too long. |
| 12 | Migration and PRs | Backfill money movements from existing payouts; combine open payouts per seller behind a dry-run; 14 small PRs, money core first, each money PR independently reviewed. |

## Terms used below

- **Payout:** what LAX owes one seller for a group of lines (sales, refunds, disputes, adjustments, money brought forward). It is the unit staff review and the unit on the seller's statement.
- **Money movement:** one actual payment towards a payout. Either a Stripe transfer (one per sale line, plus at most one for lines with no Stripe charge) or a payment outside Stripe recorded by staff. Stored in a new table `payout_disbursement`.
- **Open payout:** the seller's single payout still taking lines (`scheduled`).
- **Ready:** an open payout that passes every check in decision 1.

---

## Decision 1. Lifecycle and what "ready to pay" means

**Recommendation.** Keep the stored statuses small and add readiness as a derived view.

Stored statuses (changes in bold):

| Status | Meaning | Takes new lines | Seller sees |
|---|---|---|---|
| `scheduled` | Open: collecting lines, not yet being paid. | Yes | Waiting to be paid |
| **`sending`** (new) | Staff or the automatic run pressed pay; Stripe transfers are being created, or a payment outside Stripe waits for a second person's check. | No | On its way |
| `in_transit` | Every transfer created; waiting for Stripe to confirm. | No | On its way |
| `paid` | Fully paid. **New field `paid_method`: `stripe` or `outside_stripe`.** | No | Paid |
| `failed` | At least one transfer refused and nothing is in flight. Shows how much was sent. | No | Payout delayed |
| `transfer_blocked` | Stripe holds a transfer we cannot safely adopt (unchanged). | No | Payout delayed |
| `reversed` | Every transfer fully reversed (now only when fully reversed). | No | Payout reversed |
| `clawback_pending` | Retired for new payouts (decision 5); kept for history. | No | — |

Why `sending` and not more statuses: today `scheduled` means both "open" and "about to be sent", and a lock held across one Stripe call kept those apart. With one transfer per sale a send is several calls, so the payout needs a durable "no more lines, money is moving" state. Every other distinction (ready, waiting, automatic, needs approval) is computed and never stored, so the database check, `packages/domain/src/selling-records.ts`, `packages/persistence/src/repositories/drizzle-account-deletion-eligibility.reader.ts` and `packages/persistence/src/interfaces/workspace-selling.readers.ts` change once, for `sending` only.

Readiness (a pure domain function, `payoutReadiness(payout, facts, settings)`) returns `ready` or `waiting` with every reason that applies:

| Check | Rule | Reason shown to staff |
|---|---|---|
| No open dispute | No line whose payment has a dispute open or waiting for allocation. | "Dispute open on lot 17" |
| No held sale | No sale held by seller terms (unsigned agreement, VAT treatment not set). | "Lot 3 is held: seller agreement not signed" |
| Positive net | Net after money brought forward is above zero. | "Nothing to pay: the seller owes £300.00" |
| Destination ready (Stripe only) | Seller has a Stripe account with payouts enabled and nothing due. | "Seller's Stripe set-up is not finished: 2 things due" |
| No refund in flight | No buyer refund pending on any line's payment. | "Refund of £120.00 to the buyer is still processing" |
| Approval (if needed) | At or above the four-eyes threshold, a second person has approved (decision 9). | "Needs a second person to approve" |

A ready payout can be paid with Stripe or by hand. "Destination ready" applies to Stripe only, so a seller without Stripe can still be ready to pay by hand.

**How lines join the open payout.** A settlement step (today's `createSettlementCore`) runs hourly and on demand. It adds every eligible sale for a seller to that seller's open payout, creating one only if none exists. A sale is eligible once its buyer's payment cleared at least the hold period ago (default 14 days, 0–60, in finance settings; bank-transfer money clears when it is received), it has no open dispute, and its seller terms are not held. Because the hold is a condition for joining, not for paying, a seller who sells every week is never kept waiting by their newest sale: it simply waits for the next payout. Sales still in their hold are shown as **Clearing** on the seller record and in the Waiting view ("3 sales clearing · £6,200.00 · first clears 18 Dec"). Refund, dispute and adjustment lines join at once, whatever the hold, so money owed back is never delayed. It moves no money, so it is safe to run automatically in every mode. The **Settlement run** page becomes **Prepare now** on the payout page (for "add today's sales before I pay").

**Alternatives.**
- A. Stored statuses for every readiness state (`ready`, `on_hold`...). Rejected: readiness changes with time and with other records (a dispute opens), so a stored status would go stale and need a sweeper.
- B. Keep a new payout per settlement run. Rejected: it is the cause of money owed back not being netted (decision 5), and makes "what do we owe this seller" a sum across rows.

## Decision 2. Pay with Stripe (the default)

**Flow.**
1. **Payouts list → Ready to pay view.** A row per seller with a ready payout. Row click opens the payout page.
2. **Payout page: review.** Summary (seller, reference, net, destination: "Stripe account ending 4821 · payouts on"), readiness checklist, lines table (lot, hammer, commission, VAT on commission, refunds, net per line), money brought forward, and how it will be sent ("3 transfers: 2 from their sale's payment, 1 from the LAX balance").
3. **Pay £11,780.00 with Stripe** (primary). Opens the confirm dialog (staff standard level 2): title "Pay £11,780.00 to Northbank Fine Art with Stripe?", the key facts, a required reason, Cancel focused. Confirm button repeats the amount.
4. **Confirm it's you** if the recent sign-in has lapsed (existing kit dialog, action resumes in place).
5. **Send.** The request carries the net and line IDs the person saw. The server locks the payout, re-checks readiness and refuses with "The figures changed while you were looking. Check the new total and pay again." if anything differs. It then moves the payout to `sending` in the same transaction, commits, and queues the send job. The page shows "Sending 3 transfers…" with live progress.
6. **Result.** All created → `in_transit`, toast "Payout of £11,780.00 to Northbank Fine Art is on its way". Stripe confirms → `paid`.

**One transfer per sale line.**
- Each sale line becomes one Stripe transfer with that line's charge as its source. Its amount is the line's seller net, never more than what is still transferable from that charge (charge less earlier transfers and refunds from it).
- Negative lines (refunds, dispute losses, adjustments, money brought forward) are taken off the sale lines, largest sale first, so each transfer stays at zero or more and within its charge.
- Lines with no Stripe charge (a sale paid by bank transfer, a private-sale deal paid outside Stripe) go in one combined transfer from the LAX balance with no source.
- When a line's share is more than what can still be sent from its charge (for example after a positive adjustment), the excess moves to the combined transfer from the LAX balance.
- A transfer that would be £0 is not sent.
- All transfers share the transfer group `payout:{id}` and carry payout ID and line ID in metadata.
- Each is a `payout_disbursement` row created before the Stripe call (status `pending`) with its own idempotency key `payout:{payoutId}:line:{lineId}:{amountMinor}:{attempt}`.
- Before creating, the existing "what does Stripe already hold" check runs per line (by transfer group and line metadata), so a lost answer can never send twice.
- The payout's unique `stripe_transfer_id` column stops being the link; disbursements hold the transfer IDs and the webhook finds the payout through them. Adoption checks one disbursement's amount, not the whole net.

**Partial success.**
- Lines whose transfer was created stay sent. A refused line stays `failed` with Stripe's reason. The payout goes to `failed` with "£9,400.00 of £11,780.00 sent; 1 transfer refused".
- **Retry** sends only unsent lines, under new attempt keys, after the same lookup.
- An outcome Stripe did not confirm (connection drop, server error) is `outcome_unknown`. The payout stays `sending` until a reconcile job asks Stripe by transfer group (every 5 minutes, up to 24 hours, then an alert).
- The rest of a part-sent payout can be paid by hand (decision 3) for exactly the unsent amount.

**Batch pay.** In the Ready to pay view, select rows, then use the floating bar: "Pay 5 payouts · £24,310.00 with Stripe".
- The confirm dialog lists the count, total and any payout over the approval threshold (those are left out and named).
- It needs a reason and step-up.
- It runs as a background job (staff standard FBK-6) with a progress notice and a result summary: "4 sent, 1 refused: open it to see why".
- Each payout is confirmed against the figures shown when selected.

**Failure states and copy** are in the copy tables under decision 8.

**Alternatives.**
- A. Keep one transfer per payout and drop the source charge when there are several sales. Simpler, but transfers then draw on the LAX available balance, which depends on Stripe's payout timing to LAX. Sending before a charge's funds are available may be refused. Kept only for lines with no Stripe charge.
- B. Destination charges at checkout. Rejected: a different charge model, buyer-facing changes and refunds; out of scope.

**First build step:** confirm in Stripe test mode how a transfer with a source charge behaves when its amount exceeds that charge, and when it is partly refunded. Record the result in this document before PR 5 starts.

## Decision 3. Paid by hand (outside Stripe)

**Action.** On the payout page, as a secondary button: **Mark paid outside Stripe**. It opens a side sheet, not a small dialog, because it has several fields:

| Field | Rule |
|---|---|
| Amount | Shown, not editable: the payout's net, or the unsent remainder of a part-sent payout. "£11,780.00 (the full net)" |
| Paid on | Required date. Not in the future, not before the payout's first line. Defaults to today. |
| Method | Required: Bank transfer · Cheque · Other. "Other" requires a short description (max 60). |
| Reference | Required, 3–100 characters: the bank or cheque reference. |
| Paid from | Required when Books mapping has more than one bank account: the LAX bank account (decision 10). |
| Proof | Optional file: PDF, PNG or JPEG, up to 10 MB, kept in private storage. Recommended, not required (open question 4). |
| Note | Optional, max 500, kept with the payout and in the audit log. |

**Guards (the double-pay rule).**
- Allowed only from `scheduled` (ready, ignoring "Destination ready") or from `failed` where every unsent line has been checked against Stripe in the same request and no live transfer exists for it.
- Refused in `sending`, `in_transit`, `transfer_blocked`, or while any disbursement's outcome is unknown: "Stripe may still be sending this payout. Wait for it to finish, then try again."
- Recording moves the payout out of `scheduled` inside the same locked transaction, so the automatic run and any Pay button find it gone. The Stripe path checks under the same lock that no `outside_stripe` disbursement exists.
- At or above the approval threshold, the record goes in as `sending` ("Recorded, waiting for a second person to check") until another person with `payout.process` confirms it.

**Who.** `payout.process` with step-up.

**Correct.** Change date, method, reference, bank account or proof. Allowed for `payout.process` with a reason. The old and new values are kept. Books updates the payment.

**Undo.** Back to open. Administrator only, never the person who recorded it, with a reason and step-up, and only while the payout has no later lines. Books voids the payment. The seller is told only if they had already been told it was paid ("We recorded a payment to you by mistake; it has been removed. Your payout is still being prepared.").

**Seller and statement.** Status "Paid", with "Paid by bank transfer on 4 Dec 2026, reference LAX-PO-2026-1A2B". The statement shows the method and reference.

**Replaces** today's **Mark paid** (free-text Stripe transfer ID). A transfer that Stripe already holds for a payout is linked only through the verified **Adopt Stripe transfer**, which already checks destination, amount, currency and that the transfer belongs to no other payout.

**Alternatives.**
- A. Keep one "Mark paid" for both cases. Rejected: Books and the seller need to know which way money left, and a free-text Stripe ID is unverified.
- B. Allow hand-paying any status. Rejected: the only way to pay twice.

## Decision 4. Automatic by choice

**Where the switch lives.** Two levels, both in the dashboard.
- **Global:** Finance › Payouts › Settings › Automatic payouts: Off (default) / On. Administrator only (`payout.automation.manage`), step-up, reason.
- **Per seller:** on the seller's record › Payouts card and on the payout page: "Pay this seller automatically" (switch). Finance or Administrator, step-up, reason. Only offered while global is on and the seller is paid with Stripe.

A payout is sent automatically only when global is on, the seller is opted in, it is ready, and it passes the guard-rails. Per-sale was considered and rejected: too fine to manage, and a payout mixes sales.

**Schedule.** Weekly, Monday 10:00 London time (shown with the date, for example "Next automatic run: Mon 14 Dec, 10:00"). The day and time are settings. Bank holidays move it to the next working day.

**Guard-rails** (any one sends the payout to "Needs a person" with the reason):
- The seller's first payout is always paid by a person.
- Net at or above the automatic cap (default £5,000).
- Bank details or Stripe account changed in the last 7 days.
- Any manual adjustment line added since the last payout.
- Money brought forward from an earlier payout (a balance was owed).
- Needs a second approver (above the four-eyes threshold).
- Not ready for any decision 1 reason.

**Visible everywhere.**
- Seller record: chip "Paid automatically" and "Next: Mon 14 Dec".
- Payout page: a notice "This payout will be paid automatically on Mon 14 Dec at 10:00 if it is still ready." with **Skip this run** and **Pay now**.
- Payouts list: an **Automatic** view and a column chip.
- Settings page: the next run's count and total.

**Pause and kill switch.**
- Global off stops the next run at once. A run already queued refuses on start and logs the refusal.
- Per seller: turn the switch off.
- Per payout: **Skip this run** (reason required). It is paid by hand or at the next run.
- The environment variable stays as a hard switch: automatic runs happen only if the environment allows them **and** the dashboard is on. When the environment does not allow them, the settings page shows "Automatic payouts are not available in this environment." and the switch is disabled.

**Notices to finance.**
- The working day before at 10:00: "Automatic payouts on Monday: 6 sellers, £18,240.00", linking to the Automatic view.
- After each run: "Automatic payouts sent: 5 sent (£15,100.00), 1 sent back to a person, 0 failed".
- Both go to the finance inbox address and to staff with `payout.process`.

**Audit.** Every switch change, skip, and run start, finish and refusal.

**The run itself.** It uses the same send service as Pay with Stripe (decision 2) with actor `system:automatic-payouts`. It picks only opted-in, ready payouts. The current loops that resume every scheduled payout and every negative payout are removed: nothing is sent unless it was chosen.

**Alternatives.**
- A. Global switch only. Rejected: all-or-nothing, and finance asked for per-seller control.
- B. Per-seller only, no global. Rejected: no single place to stop everything.

## Decision 5. Money owed back

**Netting in every mode.**
- Refund, dispute and reversal lines after a payout go on the seller's open payout, creating one if needed.
- New sales join that same payout (decision 1), so the next payment is already reduced.
- The settlement step locks the seller's open payout with the existing lock order (settlement lock → payments → payouts).
- This is the behaviour the dispute runbook already describes; the runbook is updated to match the screens.

**Negative or zero net.**
- Pay with Stripe and Mark paid outside Stripe are disabled with "Nothing to pay: the seller owes £300.00. It will come off their next sale."
- The payout stays open, carrying the balance.
- After 30 days (setting), a finance task "Recover £300.00 from Northbank Fine Art" appears in the staff inbox. It offers:
  - **Reverse part of a Stripe transfer:** pick a paid transfer and an amount up to what is left. LAX asks Stripe and records the reversal as a line on the open payout.
  - **Record money received from the seller:** date, method, reference, like decision 3 but money in.
  - **Write off:** Administrator, reason. An adjustment line plus a Books entry for the accountant.
- `clawback_pending` is no longer set; existing rows keep it for history and appear under Needs attention until resolved.

**Partial reversals.**
- Each Stripe reversal is its own line, keyed by the reversal's ID, for its own amount.
- The transfer's disbursement records how much has been reversed.
- The payout becomes `reversed` only when every transfer is fully reversed. Until then it stays `paid` with the chip "Partly reversed · £300.00".
- The seller is told only on a full reversal or when staff choose "Tell the seller".

**What staff see.**
- On the payout page, a "Money brought forward" row in the lines table, with a link to the payout it came from.
- On the seller record: "Balance: owes £300.00".
- In the Needs attention view: "Seller owes money" with the age.

**Alternatives.**
- A. Keep a separate negative payout and subtract it at send time. Rejected: two rows for one balance, and the statement and Books would disagree.
- B. Invoice the seller at once for every post-payout refund. Rejected as the default: slow and unfriendly when they have sales coming. Kept as a recovery option.

## Decision 6. Sellers without a Stripe account, and sellers mid-onboarding

**Per-seller setting** "How we pay this seller": **With Stripe** (default once their Stripe account can receive payouts) or **Outside Stripe**. Finance can change it with a reason. Sellers paid outside Stripe never join automatic runs.

| Seller state | Pay with Stripe | Mark paid outside Stripe | Automatic | What staff see |
|---|---|---|---|---|
| Stripe ready | Enabled | Enabled (reason required when the seller is set to With Stripe) | If opted in | "Stripe account ending 4821 · payouts on" |
| Set-up started, things due | Disabled: "Seller's Stripe set-up is not finished: 2 things due" | Enabled | Skipped with reason | The due items in plain words, "Send set-up reminder" |
| No Stripe account | Disabled: "This seller has no Stripe account. Pay outside Stripe, or ask them to set up payouts." | Enabled | Not offered | "Send set-up invite" |
| Stripe account disabled | Disabled with Stripe's reason | Enabled | Skipped | Stripe's disabled reason in plain words |
| Set to Outside Stripe | Hidden behind the overflow ("Pay with Stripe instead") | Primary | Not offered | "Paid outside Stripe · by bank transfer" |

Bank details for payments outside Stripe are not stored in LAX in this design. Staff use the seller's supplier record in Books (open question 5).

## Decision 7. What the seller sees

**Statuses** (selling workspace, LAX Account, statement):
- `scheduled` → "Waiting to be paid", with readiness in seller words, for example "We're checking a query on lot 17". A sold lot still in its hold shows "Buyer's payment clears on 18 Dec" on the sold lots list.
- `sending` / `in_transit` → "On its way".
- `paid` → "Paid · 4 Dec 2026", plus "by bank transfer" when paid outside Stripe.
- `failed` / `transfer_blocked` → "Payout delayed. We're on it."

For sellers on automatic, also "Expected on Mon 14 Dec". Manual sellers get no date promise.

**Emails** (one per event, existing finance layout):
- Stripe send started: existing "Your payout is on its way", unchanged.
- Paid outside Stripe: new template "We've paid you £11,780.00" with method, date, reference and the statement link.
- Correction of a hand payment: "We've updated the details of your payment".
- Undo: as in decision 3.
- Partial reversal: only when staff choose to tell the seller.

**Statements.**
- Issued when a payout reaches `paid`. Before that the seller sees an on-screen "draft" breakdown, not a PDF.
- Each issue is a version (`statement_version`). A later change to a paid payout (a Stripe reversal recorded against one of its transfers, or a correction of a payment outside Stripe) issues a new version, "Version 2 · replaces the statement of 4 Dec", and the seller is told.
- Kept in private storage. Opened only through the API, which checks the seller's access and returns a signed link valid for 5 minutes. No permanent link is ever emailed; emails link to the payout page.
- Content: seller name and VAT number, LAX company details, period, each sale (lot, hammer, commission, VAT on commission, net), refunds and disputes, money brought forward, how and when it was paid (method, reference or Stripe), total paid.

## Decision 8. Staff screens

Built only from the staff kit (`packages/ui/src/lax`, `@auction/staff-ui`) and `docs/design/staff-design-standard.md`. Sentence case, Outfit, neutral black primary buttons, Bid navy accent only where the kit uses it. Every screen at 1440 and 375, light and dark, with every state in the tables below.

### 8.1 Payouts list (Finance › Payouts)

```
Payouts                                                        [Export] [Settings]
Ready £42,310.00 · 9   Waiting £18,005.00 · 14   Sending 2   Paid this month £96,400.00
! 1 payout failed   ! 2 sellers owe money   ! 3 waiting over 30 days
[Ready to pay 9] [Waiting 14] [Automatic 6] [Needs attention 6] [Sending 2] [Paid] [All]
Search payouts…   Seller ▾  Method ▾  Paid between ▾
☐ Seller               Reference        Sales  Net          Status            How
☐ Northbank Fine Art   PO-2026-1A2B…     2      £11,780.00   Ready             Stripe
☐ Harrow & Lane        PO-2026-77C1…     5       £4,120.00   Ready · Auto Mon  Stripe · automatic
☐ J. Okafor            PO-2026-0F3D…     1       £2,950.00   Ready             Outside Stripe
                        ┌────────────────────────────────────────────────┐
                        │ 2 selected · £15,900.00   Pay with Stripe   ✕  │
                        └────────────────────────────────────────────────┘
```

- **Views** (URL state, counts on tabs):
  - **Ready to pay** (default for Finance)
  - **Waiting** (open, not ready, with the first reason)
  - **Automatic** (opted in, next run)
  - **Needs attention** (failed, blocked, outcome unknown, owes money, waiting over N days, needs approval)
  - **Sending**
  - **Paid** (filter by method: Stripe, Outside Stripe)
  - **All**
- **Columns:** Seller · Reference · Sales · Net (right-aligned, tabular) · Status (kit `StatusBadge` with the readiness reason as secondary text) · How (Stripe / Outside Stripe / automatic). At 375 the row shows seller, net, status and how.
- **Row click** opens the payout's own page (`/admin/payouts/{id}`), a real link with filters kept on Back. The Ready to pay and Needs attention views keep J/K and "3 of 9" on the page header (`RecordPager`).
- **Bulk:** checkbox column only in Ready to pay. Bar action "Pay with Stripe" (disabled with reason if any selected payout is not Stripe-ready). No bulk "paid outside Stripe": each needs its own reference.
- **States:**
  - Loading: skeleton rows.
  - Empty Ready to pay: "Nothing is ready to pay. Sales join a payout 14 days after the buyer's payment clears." with a link to Waiting.
  - Empty filtered: "No payouts match these filters." with "Clear filters".
  - Error: kit route error with Retry.
  - Read-only staff: no checkboxes or pay actions, and the note "You can view payouts. Paying them needs the Finance role."

### 8.2 Payout page

```
Finance › Payouts › Northbank Fine Art                              ‹ 3 of 9 ›
Northbank Fine Art · PO-2026-1A2B3C4D                      [Ready]
£11,780.00 to pay                     [Pay £11,780.00 with Stripe] [Mark paid outside Stripe] [⋯]

Checks                                   Paid to
✓ Buyer payments cleared (14 days)       Stripe account ending 4821 · payouts on
✓ No open disputes                        How: with Stripe · not automatic
✓ No held sales                           Approval: not needed (under £10,000.00)
✓ Stripe set-up complete

Lines
Lot   Sale            Hammer      Commission  VAT      Refunds   Net
3     Modern, 12 Nov  £400.00     £60.00      £12.00   —         £328.00
17    Modern, 12 Nov  £12,000.00  £1,200.00   £240.00  —         £10,560.00
      Brought forward from PO-2026-9E01…  (refund on lot 8)           −£108.00
      Adjustment: framing cost agreed with seller                     £1,000.00
                                                         Total  £11,780.00

How it will be sent
2 transfers from their sale's payment · 0 from the LAX balance

History
4 Dec 10:02  Lot 17 added (settlement)       system
```

- **Overflow (⋯):** Add adjustment · Prepare now · Skip this automatic run (only when due) · Open seller · Copy reference.
- **After sending:** "How it will be sent" becomes **Money movements**, one row per transfer or outside-Stripe payment: amount, source, Stripe transfer ID (copyable, links to Stripe), status, time. Failed rows show Stripe's reason in plain words with **Retry unsent**.
- **Paid outside Stripe:** the money movement shows the method, reference, paid on, paid from, proof (opens through a signed link), recorded by, and the overflow actions **Correct details** and **Undo** (Administrator only).
- **375:** header actions stack full width; the lines table becomes a list (lot, net, then a details disclosure); checks come first.

### 8.3 Settings (Finance › Payouts › Settings)

Cards:
- **Hold after the buyer pays:** 14 days, 0–60. A sale joins a payout once its hold has passed.
- **Second approver:** at or above £10,000.00; Off allowed for Administrator only.
- **Automatic payouts:** switch, day and time, cap, next run summary, the environment notice when relevant.
- **Recover money owed after:** 30 days.
- **Books bank accounts for payments outside Stripe:** list from the Books mapping.
- **History:** When · Who · Change.

Uses the same pattern as the storage terms settings. Each change opens an in-page confirm with a reason; automatic on and the second-approver threshold also need step-up.

### 8.4 Copy: buttons, dialogs, toasts

| Where | Copy |
|---|---|
| Primary pay button | Pay £11,780.00 with Stripe |
| Pay dialog title | Pay £11,780.00 to Northbank Fine Art with Stripe? |
| Pay dialog body | We'll send 2 Stripe transfers to their account ending 4821. Money that has left can only come back by reversing a transfer. |
| Pay dialog reason label | Reason for paying now |
| Pay dialog confirm | Pay £11,780.00 |
| Batch bar | {n} selected · £{total} · Pay with Stripe |
| Batch dialog title | Pay {n} payouts, £{total} in all, with Stripe? |
| Batch dialog, left out | {m} payouts need a second person to approve and are not included. |
| Batch result toast | {sent} payouts sent · {failed} refused. Open the Needs attention view to see why. |
| Figures changed | The figures changed while you were looking. Check the new total and pay again. |
| Sending notice | Sending {n} transfers… You can leave this page; it carries on. |
| Sent toast | Payout of £11,780.00 to Northbank Fine Art is on its way |
| Partial failure notice title | £9,400.00 of £11,780.00 sent; 1 transfer refused |
| Partial failure body | Stripe refused the transfer for lot 17: {reason in plain words}. Retry it, or pay the rest outside Stripe. |
| Retry button | Retry £2,380.00 |
| Outcome unknown notice | We couldn't confirm one transfer with Stripe. We're checking every few minutes; don't pay this another way until it's settled. |
| Mark paid sheet title | Mark £11,780.00 as paid outside Stripe |
| Mark paid sheet intro | Record a payment you've already made, for example by bank transfer. Stripe won't pay this payout after you save. |
| Mark paid confirm | Mark £11,780.00 paid |
| Field errors | Choose the date you paid · Choose a date that isn't in the future · Choose how you paid · Enter the reference from the bank or cheque · Describe how you paid · Choose the account you paid from · Upload a PDF, PNG or JPEG up to 10 MB |
| Mark paid toast | Payout to Northbank Fine Art marked paid by bank transfer |
| Awaiting check | Recorded. A second person needs to check it before it counts as paid. |
| Undo dialog title | Undo the payment of £11,780.00 recorded by {name}? |
| Undo dialog body | The payout goes back to waiting to be paid and Books removes the payment. The seller is told if we already said it was paid. |
| Disabled Stripe pay, no account | This seller has no Stripe account. Pay outside Stripe, or ask them to set up payouts. |
| Disabled pay, nothing owed | Nothing to pay: the seller owes £300.00. It will come off their next sale. |
| Disabled pay, double-pay guard | Stripe may still be sending this payout. Wait for it to finish, then try again. |
| Automatic notice on payout | This payout will be paid automatically on Mon 14 Dec at 10:00 if it is still ready. |
| Automatic sent back to a person | Not paid automatically: {reason}. Pay it yourself when you've checked it. |
| Global switch on, confirm | Turn on automatic payouts? Sellers you choose will be paid every Monday at 10:00 without anyone pressing pay. |
| Per-seller switch label | Pay this seller automatically |
| Approval request | Ask for approval · Approval sent to Finance. |
| Approve button | Approve and pay £14,200.00 |
| Approver is requester | You asked for this payment, so someone else needs to approve it. |

## Decision 9. Permissions, step-up, second approver, audit

| Action | Capability | Step-up | Reason | Extra rule |
|---|---|---|---|---|
| View payouts, statements | `payout.read` | — | — | — |
| Prepare now, add adjustment | `payout.process` | Yes | Yes | — |
| Pay with Stripe (one or batch) | `payout.process` | Yes | Yes | Second approver at or above threshold |
| Retry unsent | `payout.process` | Yes | Yes | — |
| Mark paid outside Stripe | `payout.process` | Yes | Yes | Second person's check at or above threshold |
| Correct outside-Stripe details | `payout.process` | Yes | Yes | — |
| Undo outside-Stripe payment | `payout.reverse` (Administrator) | Yes | Yes | Not the person who recorded it |
| Per-seller automatic, payment method | `payout.process` | Yes | Yes | — |
| Global automatic, schedule, caps, hold, threshold | new `payout.automation.manage` (Administrator) | Yes | Yes | — |
| Recover: reverse part of a transfer, write off | `payout.reverse` (Administrator) | Yes | Yes | Not the person who paid it |
| Reverse (bookkeeping, existing) | `payout.reverse` | Yes | Typed phrase | Unchanged |

**Second approver.**
- Payouts with a net at or above the threshold (default £10,000.00) need two different people with `payout.process`. One asks for approval; the other approves and pays.
- Batch pay leaves those payouts out.
- Automatic runs send them back to a person.
- An approval expires if the figures change.

**Audit** (domain events in the outbox, shown on the payout's History and in the staff audit log, each with actor, reason, before and after):
- `payout.prepared`
- `payout.approval_requested`, `payout.approved`
- `payout.send_requested`
- `payout.disbursement_created`, `payout.disbursement_failed`, `payout.disbursement_outcome_unknown`, `payout.disbursement_reversed`
- `payout.paid` (with method)
- `payout.paid_outside_stripe_recorded`, `payout.paid_outside_stripe_checked`, `payout.paid_outside_stripe_corrected`, `payout.paid_outside_stripe_undone`
- `payout.automatic_setting_changed`, `payout.seller_automatic_changed`, `payout.automatic_skipped`
- `payout.automatic_run_started`, `payout.automatic_run_finished`, `payout.automatic_run_refused`
- `payout.balance_brought_forward`, `payout.recovery_recorded`
- `payout.statement_issued`

## Decision 10. Books and reconciliation

- **Bill:** one bill per payout to the seller's supplier contact, raised when the payout stops taking lines (it moves to `sending`, or is recorded as paid outside Stripe), not when it is created. Books bills are not revised after registration, and an open payout keeps changing, so the bill waits for the final figures. The event that raises it moves from payout creation to that moment.
- **Payments:** one bill payment per money movement.
  - Stripe transfers are paid from Stripe clearing, dated the transfer's creation day.
  - Payments outside Stripe are paid from the bank account chosen in the sheet, dated "Paid on", with the reference.
  - Until a bank account is mapped, outside-Stripe payments stay parked for the accountant, as today. Mapping one releases them.
  - Corrections update the payment; undo voids it.
- **Money brought forward:** a negative balance stays on the supplier contact as a debit. The next bill nets it.
- **Reversals and write-offs:** recovered money is booked to Stripe clearing or the bank. A write-off uses an account the accountant names (open question 7).
- **Reconciliation report** (Finance › Payouts › Reconciliation, daily, exportable):
  - payouts paid that day by method;
  - Stripe transfers in the window;
  - Books bill payments.
  - Each row: matched or the reason it isn't ("Stripe transfer with no payout", "Paid in LAX, no Books payment", "Amounts differ").
  - Mismatches create one finance task each.

## Decision 11. Hardening and monitoring

- **Internal endpoint:** `/internal/jobs/bulk-payout-settlement` refuses with 409 `automatic_payouts_off` unless the environment allows automatic runs **and** the dashboard switch is on, read at call time. The worker's in-process path applies the same check through one shared policy function, so the two paths cannot differ.
- **Off by setting means no job:** the worker registers the weekly job only while the environment allows it and the dashboard switch is on. Turning the switch on or off re-registers or removes it at once, and the worker checks again at start. With automatic off, no run is expected and the cron monitor expects no check-in.
- **Any run that refuses is not healthy:** a run that starts while automatic is off (left over in the queue, or the endpoint called by hand) refuses, reports an error check-in and increments `payout_automatic_run_total{outcome="refused"}`. A failed or partly failed run does the same with its own outcome.
- **Settlement step:** the hourly preparation job is separate from sending and moves no money. It has its own heartbeat.
- **Alerts:**

| Alert | Who |
|---|---|
| Any transfer refused | Finance inbox + staff inbox task |
| Outcome unknown for over 1 hour | Engineering + finance |
| A Stripe transfer pending or unconfirmed for over 2 hours | Engineering + finance |
| A payment outside Stripe waiting for its second check for over 2 working days | Finance task |
| Ready to pay for over 10 days (setting) | Finance task |
| Seller owes money for over 30 days | Finance task (decision 5) |
| Reconciliation mismatch | Finance task |
| Automatic run missed, refused or partly failed | Engineering + finance |

- **Runbooks** updated: `docs/runbooks/settlement-day-ops.md` (dashboard switch, new alerts), `docs/runbooks/dispute-clawback.md` (recovery from the payout page), `docs/runbooks/payout-transfer-blocked.md` (per-line adoption), and a new `docs/runbooks/payout-paid-outside-stripe.md`.
- **Copy fix:** the Settlement run page line "The nightly run settles everyone else" is wrong today and is corrected in PR 1.

## Decision 12. Migration, rollout, tests and PRs

**Backfill** (one migration plus a reviewed script with a dry-run report; run on test, then prod in a window):
1. Create `payout_disbursement`, add `paid_method` and the outside-Stripe fields to `payout`, add the `sending` status to the check, add the seller payout preference table and new finance setting keys (all defaults: automatic off, With Stripe, 14-day hold, £10,000 threshold, £5,000 cap).
2. Every payout with a Stripe transfer ID gets one `stripe` disbursement for its net (legacy, not line-linked).
3. Paid payouts whose recorded transfer ID is not a Stripe transfer ID become `outside_stripe` with method Other, the text as reference, and are listed for finance to confirm.
4. Sellers with more than one `scheduled` payout and no transfer attempt: lines are moved onto the oldest, under the settlement lock. The dry-run lists every move and the new net first.
5. `clawback_pending` payouts stay as they are and appear under Needs attention.
6. Statements are reissued in the new form on next open.

**Rollout order:** hardening (1) → money core (2–7) → staff screens and settings (8, 9, 12) → Books and seller side (10, 11) → automatic (13) → alerts and runbooks (14). Automatic is last so it inherits every fix. Until PR 8 lands, the gap of "no Pay button" is covered by the existing **Retry transfer** path only for failed payouts, so finance should not create new payouts on prod before PR 8 unless they pay them by hand through Books (open question 9).

**Test plan.**
- **Domain** (unit): joining rules (hold, dispute, held terms); readiness rules; per-line allocation (negative lines, charge caps, no-charge lines, zero lines); state machine transitions; double-pay guard; netting order; partial reversal sums.
- **Persistence** (integration, CI database): lock order for settlement, refund line, pay and mark paid racing on one payout; idempotent disbursement creation; backfill dry-run on a seeded copy.
- **Stripe** (test mode, scripted): source-charge limit check; multi-sale payout; part-refunded first sale; refused line then retry; lost response then reconcile; partial reversal then second reversal.
- **API:** capability and step-up on every route; second-approver rule including requester ≠ approver; figures-changed refusal; internal endpoint refusal.
- **UI:** every state in 8.1–8.4 at 1440 and 375, light and dark, axe clean.
- **End to end on test:** buyer pays → hold passes → pay with Stripe → seller email and statement → Books payment; same with paid outside Stripe; refund after payout → next payout reduced; automatic run with one guard-rail case.

**PR breakdown** (small; "IR" = needs an independent review before merge):

| PR | Scope | After | Parallel with | IR |
|---|---|---|---|---|
| 1 | Hardening: internal endpoint refuses when off; refused run not healthy; settlement page copy | — | 2 | Yes |
| 2 | Domain: readiness, state machine, per-line allocation, double-pay guard (pure, fully tested) | — | 1 | Yes |
| 3 | Migration + backfill script: disbursements, statuses, preferences, settings | 2 | — | Yes |
| 4 | One open payout per seller; netting; hourly preparation job | 3 | 7 | Yes |
| 5 | Per-line Stripe transfers, partial success, retry, reconcile unknown outcomes; webhook by disbursement | 4 + Stripe test-mode check | — | Yes |
| 6 | API: pay (single, batch job), mark paid outside Stripe, correct, undo, approvals; retire free-text mark paid | 5 | — | Yes (security) |
| 7 | Partial reversals per reversal ID; recovery actions | 3 | 4 | Yes |
| 8 | Staff: payouts list views, payout page, pay dialogs, batch bar | 6 | 11 | — |
| 9 | Staff: paid-outside-Stripe sheet, proof upload, correct/undo, approvals UI | 8 | 10 | — |
| 10 | Books: bill raised when the payout freezes, payments per money movement, bank account mapping, reconciliation report | 6 | 9 | Yes |
| 11 | Seller: statuses, emails per mode, versioned private statements with signed links | 3 | 8 | Yes (security) |
| 12 | Settings page and seller payout preference card | 8 | 10 | — |
| 13 | Automatic by choice: switches, schedule, guard-rails, notices, run limited to chosen payouts | 6, 12 | — | Yes |
| 14 | Alerts, metrics, runbooks | 13 | — | — |

## Open questions (with recommended defaults)

1. **Hold after the buyer pays:** 14 days (configurable 0–60)? Longer protects against card disputes; shorter pays sellers sooner. Default: 14.
2. **Automatic schedule:** weekly on Monday at 10:00 London time? Default: yes.
3. **Automatic cap and first payout:** £5,000 cap, first payout always by a person? Default: yes.
4. **Proof for payments outside Stripe:** optional or required? Default: optional, strongly suggested in the sheet.
5. **Seller bank details for payments outside Stripe:** keep them only in Books (no bank numbers in LAX)? Default: yes.
6. **Second approver threshold:** £10,000.00, applied to Stripe and outside-Stripe payments alike? Default: yes.
7. **Write-off account and authority:** which Books account, and Administrator only? Default: Administrator only; account named by the accountant.
8. **Recover money owed after:** 30 days before a recovery task? Default: 30.
9. **Until the Pay button ships:** pay any urgent seller by bank transfer and record it after PR 9, or wait? Default: wait unless urgent; record by hand later.
10. **Payments outside Stripe for sales paid to LAX outside Stripe** (offline-paid invoices): include them in payouts once the accountant confirms the treatment? Default: not in this design; tracked separately.
11. **Payout timing promise to sellers:** state "within 5 working days after your buyer's payment clears" in seller terms and on the payout page? Default: no promise until automatic is on.

## Not covered here

- Shop and lax.art artist payouts (they have their own ledger and screen).
- Changing the checkout charge model.
- VAT on buyer's premium and other VAT questions waiting on the accountant.
