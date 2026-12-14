# Seller payouts from the dashboard: pay with Stripe, automatic by choice, or paid by hand

LAX Bid (London Auction Xchange LTD). Design for review; nothing here is built yet. No production code changes in this PR.

Drawn screens: [`docs/design/mockups/seller-payout-modes/`](mockups/seller-payout-modes/README.md) (every staff and seller screen in this document, at 1440 and 375, light and dark).

## Summary

Finance decides, from Bid admin, how and when each seller is paid. There are three ways to pay and one payout model:

1. **Pay with Stripe (the default).** Staff open a payout, check its sales, deductions, net and destination, and press **Pay £x with Stripe**. Nothing leaves LAX until someone presses that button and confirms it's them.
2. **Automatic, by choice.** An Administrator can switch automatic payouts on. Finance then picks the sellers who are paid automatically. The dashboard shows, on the seller, the payout and the list, that this seller will be paid automatically and on which day. Guard-rails send anything unusual back to a person.
3. **Paid by hand.** When a seller is paid outside Stripe (for example by bank transfer), staff record it on the payout: date, method, reference and proof. The payout shows as paid, the seller is told, Books records the payment from the right bank account, and Stripe can never pay the same payout again.

Every seller is covered, including sellers whose buyer paid by bank transfer: those payments join payouts like card payments do, and such a payout is paid outside Stripe.

Underneath, four money rules make all three ways safe:

- **One transfer per sale, funded by that sale's own payment.** Each sale on a payout is sent as its own Stripe transfer, tied to the charge that paid for it. Stripe never sends money for a sale whose buyer paid outside Stripe. The only transfer not tied to a charge is an extra payment to the seller that a second person approved.
- **Money owed back is taken from the next payout.** A refund or lost dispute after a payout leaves the seller owing money. That balance sits on the seller's one open payout, and new sales join the same payout, so the next payment is already reduced, whichever way it is paid.
- **Partial reversals are recorded as partial.** A Stripe transfer reversed by £300 of £5,000 shows £300 recovered, not "payout reversed".
- **Every payout has a pay-by date.** It comes from the seller terms (settlement within 10 business days after the buyer's payment has cleared). It is shown on the list and the payout page, and an alert fires before it is missed.

Two people are needed for large or unusual payments: at or above a threshold, for any extra payment to a seller, and for large batches.

Seller statements are private documents, issued when a payout is paid and opened only by the seller's own people and staff.

## Where things stand today (from the code)

| Area | Today | Files |
|---|---|---|
| Payout statuses | `scheduled`, `in_transit`, `paid`, `failed`, `reversed`, `clawback_pending`, `transfer_blocked`. Lines: `sale`, `refund`, `dispute`, `chargeback`, `platform_credit`, `adjustment`, `reversal`. | `packages/types/src/payout.ts`, `packages/db/src/schema/payouts.ts` |
| What can join a payout | A captured payment with a Stripe charge or intent, not already on a payout, not LAX-owned stock, not settled outside LAX, not in a dispute waiting for allocation. No waiting period after the buyer pays. Released private-sale deals join the same way. A bank transfer that staff record as received is captured with no Stripe charge, so it does not join. | `packages/persistence/src/repositories/drizzle-payout.repository.ts` (`awaitingSettlement`), `packages/finance-runtime/src/payout/payout-settlement.ts`, `apps/api/src/services/payment/payment-bank-transfer-ops.ts` |
| Making a payout | Staff run a settlement for one seller from **Payouts › Settlement run** after checking a preview; the run pays exactly the confirmed figures or refuses with `figures_changed`. Each run creates a new payout in `scheduled`. Seller commission comes from the signed agreement's snapshot on each sale. | `apps/web/src/app/admin/(finance)/payouts/settlement/page.tsx`, `apps/web/src/components/admin/payout-settlement-workspace.tsx`, `apps/api/src/routes/payouts.ts` (`/run-settlement`), `packages/finance-runtime/src/payout/settlement-seller-terms.ts` |
| Sending money | Only the weekly bulk run and **Retry transfer** on a failed payout call Stripe. The weekly run is off unless switched on in the worker environment, so a payout that staff create stays `scheduled` with no button to send it. | `packages/finance-runtime/src/payout/payout-bulk-transfer.ts`, `apps/worker/src/workers/register-payout-workers.ts`, `apps/worker/src/jobs/bulk-payout-settlement.ts`, `apps/api/src/services/admin/admin-failed-payout-retry.service.ts` |
| The transfer | One Stripe transfer per payout, for the whole net, with a sale's charge as its source. The payout row is locked while the amount is read and the transfer decided; Stripe is asked what it already holds before any create; the idempotency key names payout and amount. A payout with a net of zero is marked `paid` with no transfer. | `packages/finance-runtime/src/stripe/connect-transfer-initiation.service.ts`, `packages/stripe-connect/src/connect-transfer-decision.ts`, `packages/stripe-connect/src/connect-adapters.ts` |
| Outside-Stripe guard | Stripe is never asked to pay a payout that has a sale line the buyer paid outside Stripe (no charge, no intent), or a private-sale deal paid by bank reference. The payout stays `scheduled` with "Buyer paid outside Stripe — pay this seller by bank transfer". | `connect-transfer-initiation.service.ts` (`hasLinePaidOutsideStripe`), `drizzle-payout.repository.ts` (`hasLinePaidOutsideStripe`, `dealPaidOutsideStripe`) |
| Money owed back | A refund or dispute after a payout is recorded as a negative line on a seller payout; a payout still negative at send time becomes `clawback_pending` and finance recovers it by hand. | `packages/finance-runtime/src/payout/payout-adjustment.service.ts`, `docs/runbooks/dispute-clawback.md` |
| Transfer reversals | `transfer.reversed` moves the whole payout to `reversed`, whatever the amount. `transfer.created` marks the payout `paid`: the money is in the seller's Stripe balance, and Stripe pays it to their bank on their own schedule. | `apps/api/src/services/stripe/connect/connect-transfer-webhook.service.ts`, `apps/api/src/services/stripe/connect/connect-transfer-shared.ts`, `apps/api/src/services/payout/payout-admin.ts` |
| Staff actions | **Mark paid** (asks for a Stripe transfer ID, free text), **Add adjustment**, **Retry transfer**, **Adopt Stripe transfer**, **Release for retry**, **Reverse** (Administrator, typed phrase). All need `payout.process` or `payout.reverse` and a recent sign-in. | `apps/web/src/components/admin/payouts/payout-money-actions.tsx`, `apps/api/src/routes/payouts.ts` |
| Staff list | **Finance › Payouts**: status views, summary strip, attention strip, queue panel on row click. | `apps/web/src/components/admin/payouts/payouts-staff-list.tsx`, `apps/web/src/lib/admin/finance/payouts-staff-list.vm.ts`, `apps/web/src/components/admin/payouts/payout-quick-view.tsx` |
| Roles | Finance has `payout.read` and `payout.process`; `payout.reverse` is Administrator. A reversal is never by the person who processed the payout. | `packages/types/src/role-policy/staff-capability-matrix.ts`, `apps/api/src/middleware/require-capability.ts` |
| Step-up | Staff "Confirm it's you": a recent sign-in (15-minute sliding window) on every payout change, with the kit's in-place dialog. | `apps/api/src/middleware/require-recent-staff-auth.ts`, `docs/design/staff-design-standard.md` (FBK-7) |
| Seller's Stripe account | `stripe_connect_account_id`, charges enabled, payouts enabled, requirements due, disabled reason on the legal entity. Seller set-up at **Selling › Payout setup**. A "bank details changed" notice exists. | `packages/db/src/schema/legal-entities.ts`, `apps/web/src/app/(client)/selling/payout-setup`, `packages/email/src/templates/payout-bank-changed-notice.tsx` |
| Seller side | Payouts list and payout page in the selling workspace and LAX Account; emails for payout started, transfer failed, transfer blocked, clawback required; a statement PDF. Organisation statements are open to the organisation's owners, admins and finance members. | `apps/web/src/app/(client)/selling/payouts`, `apps/account/src/app/account/selling/payouts/page.tsx`, `packages/email/src/templates/payout-initiated-notice.tsx`, `apps/api/src/services/finance/payout-statement-application.service.ts`, `apps/api/src/services/organisation-team/organisation-statements.service.ts` |
| Books | A bill when a payout is created (`payout.settlement_created`); the bill paid in full from Stripe clearing when it is paid. A payout paid without a Stripe transfer is parked (`payout_paid_outside_stripe`) for the accountant. Settings live in `bid_finance_setting`. | `apps/worker/src/finance/accounting/accounting-event-routes.ts`, `packages/accounting-domain/src/projection/payouts.ts`, `packages/persistence/src/repositories/accounting/drizzle-payout-accounting-facts.reader.ts`, `packages/db/src/schema/bid-finance-setting.ts` |
| Automatic run switch | Worker env `PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED` (default off). The internal endpoint `/internal/jobs/bulk-payout-settlement` is guarded by the cron secret, the finance worker gate and `DISABLE_PAYOUT_SETTLEMENT`. | `apps/worker/src/env.ts`, `apps/api/src/routes/internal-cron.ts`, `apps/api/src/services/cron/settlement-cron.service.ts`, `docs/runbooks/settlement-day-ops.md` |
| Seller terms | Conditions of business, Part C, clause 30: "Standard settlement will be made within 10 business days after full cleared buyer payment, unless otherwise agreed in writing." | `apps/web/src/lib/legal/conditions-of-business-part-c.ts` |
| Working days | England and Wales bank holidays and the London working calendar already exist for deadlines. | `packages/domain/src/working-hours.ts` (`LONDON_WORKING_CALENDAR`, `isWorkingDay`), `packages/domain/src/reoffer-windows.ts` |
| Shop precedent | LAX Admin already has a "mark payout paid" confirm on the kit (payee, amount, reference, step-up). Books tells Stripe-paid and hand-paid Shop payouts apart. | `apps/shop-admin/src/components/payouts/mark-payout-paid-dialog.client.tsx` |

## Decisions at a glance

| # | Decision | Recommendation |
|---|---|---|
| 1 | Lifecycle, "ready to pay" and pay-by | One open payout per seller collects lines (enforced by a database index). A sale joins once its buyer's payment has cleared; how long each payment method is held is a setting. Card and recorded bank-transfer payments both join. Each line stores a pay-by date (10 business days from the buyer's payment, from the seller terms); the payout shows the earliest. Readiness is derived, not stored. Two new statuses, `sending` and `void`; `paid` records its method. Staff can move a line to the next payout. |
| 2 | Pay with Stripe | Payout page → review → "Pay £x with Stripe" → confirm + step-up → background send through the outbox. One transfer per sale line, sourced from that sale's charge. A payout with any line not paid through Stripe is paid outside Stripe only. Batch pay from the list, with a batch total that needs approval. Partial success keeps sent lines; retry sends only what is left. |
| 3 | Paid by hand | "Mark paid outside Stripe" sheet: date, method, reference, paid from, proof, bank-details check. At or above the threshold, a second person approves before the sheet opens. Correct: Finance. Undo: Administrator, not the recorder; lines go into the current open payout. |
| 4 | Automatic by choice | Global switch (Administrator) plus per-seller opt-in (Finance). Weekly, Monday 10:00 London time. The first payout, payouts at or above £5,000.00, and recently changed bank details always go to a person. The environment flag stays as a hard kill switch. Switches are re-read under each payout's lock. |
| 5 | Money owed back | Netted on the seller's one open payout in every mode. Pay is disabled while the net is zero or below. After 30 days a "Recover" task offers reverse, record money received, or write off. Each Stripe reversal is its own line. |
| 6 | Sellers without Stripe | Per-seller "How we pay this seller": With Stripe or Outside Stripe. No Stripe account or set-up unfinished: Stripe pay disabled with the reason; pay by hand still possible. Bank details stay in Books, with a call-back check of any change. |
| 7 | Seller experience | "Waiting to be paid", "On its way", "Sent to your Stripe account", "Paid by bank transfer". Emails per event, to the right organisation members. Statements are private, issued when paid. If the seller's own bank returns a Stripe payout, they and finance are told. |
| 8 | Staff screens | Payouts list with views Ready to pay, Waiting, Automatic, Needs attention, Sending, Paid, All; pay-by column; row opens the payout's own page; batch pay; every state drawn. |
| 9 | Permissions and checks | `payout.process` pays and records; new `payout.automation.manage` (Administrator) for settings; second approver at or above £10,000.00 for Stripe and outside-Stripe payments alike; every positive adjustment approved by a second person; batch total threshold; rate limits; every action audited. |
| 10 | Books | One bill per payout, raised when the payout stops taking lines; one bill payment per money movement, from Stripe clearing or the chosen bank account; a daily reconciliation report. |
| 11 | Hardening and alerts | Internal endpoint refuses when automatic is off; a refused or failed run is never reported healthy; a sweeper for payouts stuck in `sending`; alerts for failed sends, unknown outcomes, bank-returned payouts and pay-by dates, with the ops inbox copied on money alerts. |
| 12 | Migration and PRs | Inbox fix and a single-sale "Send now" first; Books bill at freeze before the open-payout change; combine open payouts behind a dry-run that lists Books changes, rehearsed on a database copy; the PRs that need an outside answer come last. |

## Terms used below

- **Payout:** what LAX owes one seller for a group of lines (sales, refunds, disputes, adjustments, money brought forward). It is the unit staff review and the unit on the seller's statement.
- **Money movement:** one actual payment towards a payout. Either a Stripe transfer (one per sale line, plus at most one for approved positive adjustments) or a payment outside Stripe recorded by staff. Stored in a new table `payout_disbursement`.
- **Open payout:** the seller's single payout still taking lines (`scheduled`).
- **Ready:** an open payout that passes every check in decision 1.
- **Cleared date:** the day a buyer's payment counts as cleared under its payment method's hold (decision 1).
- **Pay-by date:** the latest day the seller terms allow for paying a line: its settlement start date plus the settlement period in business days.

---

## Decision 1. Lifecycle, what "ready to pay" means, and the pay-by date

**Recommendation.** Keep the stored statuses small, add readiness as a derived view, and store a pay-by date on every line.

Stored statuses (changes in bold):

| Status | Meaning | Takes new lines | Seller sees |
|---|---|---|---|
| `scheduled` | Open: collecting lines, not yet being paid. | Yes | Waiting to be paid |
| **`sending`** (new) | Staff or the automatic run pressed pay; Stripe transfers are being created. Used only for Stripe. | No | On its way |
| `in_transit` | Every transfer created; waiting for Stripe to confirm each one. | No | On its way |
| `paid` | Fully paid. **New field `paid_method`: `stripe`, `outside_stripe` or `none`** (`none` for a payout whose net was zero, so nothing moved). | No | Sent to your Stripe account · or · Paid by bank transfer |
| `failed` | At least one transfer refused and nothing is in flight. Shows how much was sent. | No | Payout delayed |
| `transfer_blocked` | Stripe holds a transfer we cannot safely adopt (unchanged). | No | Payout delayed |
| `reversed` | Every transfer fully reversed (now only when fully reversed). | No | Payout reversed |
| `clawback_pending` | Retired for new payouts (decision 5); kept for history. | No | — |
| **`void`** (new) | Closed with no money moved: a payout emptied when an outside-Stripe payment is undone and its lines move to the seller's open payout (decision 3), or emptied by the backfill (decision 12). | No | Not shown |

**When a Stripe payout is paid.** A payout moves from `in_transit` to `paid` when Stripe has confirmed every one of its transfers as created. That means the money is in the seller's Stripe balance. Stripe then pays it to the seller's bank on the seller's own schedule. The seller therefore sees "Sent to your Stripe account", never "Paid into your bank". If the seller's bank later returns that money, decision 7 covers it.

Why `sending`, and only `void` besides: today `scheduled` means both "open" and "about to be sent", and a lock held across one Stripe call kept those apart. With one transfer per sale a send is several calls, so the payout needs a durable "no more lines, money is moving" state. Every other distinction (ready, waiting, automatic, needs approval) is computed and never stored. The database check, `packages/domain/src/selling-records.ts`, `packages/persistence/src/repositories/drizzle-account-deletion-eligibility.reader.ts` and `packages/persistence/src/interfaces/workspace-selling.readers.ts` change once, for `sending` and `void`. `void` is needed because `reversed` means money came back from the seller, which is not what happened. A payment outside Stripe never uses `sending`: approval happens before it is recorded (decision 3), so a recorded payment is simply `paid`.

**One open payout per seller, enforced.** A partial unique index on `payout(legal_entity_id) WHERE status = 'scheduled'` makes a second open payout impossible. It is added by the backfill after existing open payouts are combined (decision 12).

**Readiness** (a pure domain function, `payoutReadiness(payout, facts, settings)`) returns `ready` or `waiting` with every reason that applies:

| Check | Rule | Reason shown to staff |
|---|---|---|
| No open dispute | No line whose payment has a dispute open or waiting for allocation. | "Dispute open on lot 17" |
| No held sale | No sale held by seller terms (unsigned agreement, VAT treatment not set). | "Lot 3 is held: seller agreement not signed" |
| Positive net | Net after money brought forward is above zero. | "Nothing to pay: the seller owes £300.00" |
| Destination ready (Stripe only) | Seller has a Stripe account with payouts enabled and nothing due. | "Seller's Stripe set-up isn't finished: 2 things due" |
| No refund in flight | No buyer refund pending on any line's payment. | "Refund of £120.00 to the buyer is still processing" |
| Adjustments approved | Every positive adjustment line has been approved by a second person (decision 9). | "Adjustment of £250.00 needs a second person to approve" |
| Approval (if needed) | At or above the four-eyes threshold, a second person has approved (decision 9). | "Needs a second person to approve" |

A ready payout can be paid with Stripe or by hand. "Destination ready" applies to Stripe only, so a seller without Stripe can still be ready to pay by hand. Held lines (Move to next payout, below) belong to no payout, so no check sees them.

**How lines join the open payout.** A preparation step (today's `createSettlementCore`) runs hourly and on demand. It adds every eligible sale for a seller to that seller's open payout, creating one only if none exists. A sale is eligible once its buyer's payment has cleared, it has no open dispute, and its seller terms are not held.

- **Cleared date, per payment method.** Each method has its own hold, a finance setting in days:
  - Card and other Stripe payments: the hold starts when the payment is captured.
  - A bank transfer staff record as received (`recordBankTransferReceived`, captured `admin_manual`): the hold starts on the received date (`receivedOn`).
  - A private-sale deal paid by bank reference: the hold starts on the date the money was recorded.
  - The cleared date is the day the hold ends. The hold lengths are not yet set; see [Needs the owner, the lawyer or the accountant](#needs-the-owner-the-lawyer-or-the-accountant). Until they are set, the settings page shows "Not set" and the preparation step adds no sales, so nothing is paid on a guessed value.
- **Pay-by date.** When a sale joins, its line stores the payment date (captured or received), the cleared date, and `pay_by` = settlement start date + the settlement period in business days (a setting, 10 to match clause 30 of the seller terms), counted on the existing London working calendar (England and Wales bank holidays). Which date starts the settlement period (the payment date, or the cleared date after the hold) is a setting, because what counts as "full cleared buyer payment" is not yet decided (see the section on outside answers). Both dates are stored, so either answer works and the pay-by date can be recomputed. The payout's pay-by date is the earliest of its lines'. Moving a line to another payout keeps its stored date, so moving never resets the clock. Example: a payment whose settlement starts on Tue 1 Dec is to be paid by Tue 15 Dec; one starting on Mon 14 Dec is to be paid by Wed 30 Dec (25 and 28 Dec are bank holidays).
- Until the holds and the settlement start are set, the preparation step adds no sales on that site.
- Because the hold is a condition for joining, not for paying, a seller who sells every week is never kept waiting by their newest sale: it waits for the next payout.
- Sales still in their hold show as **Clearing** on the seller record and in the Waiting view: "3 sales clearing · £6,200.00 · first clears Wed 9 Dec".
- Refund, dispute and adjustment lines join at once, whatever the hold, so money owed back is never delayed.
- The step moves no money, so it is safe to run automatically in every mode. The **Settlement run** page becomes **Prepare now** in the payout page's menu ("add today's sales before I pay").

**Move to next payout.** A line action on the payout page, for `payout.process`, with a required reason, audited (`payout.line_deferred`). Typical uses: one disputed lot out of 40, a refund still processing, or a lot whose buyer paid outside Stripe so the card sales can go by Stripe now.
- **Where the line goes.** It leaves this payout at once and is held on the seller's record as "Held for the next payout" (it belongs to no payout while held). The seller has only one open payout, so a held line joins the next one: it rejoins as soon as this payout freezes (moves to `sending` or is recorded as paid), because the preparation step then opens a new payout and adds held lines first.
- **How a held line is stored.** It keeps its `payout_line` row: `payout_id` becomes NULL, and `held_at`, `held_reason` and `held_legal_entity_id` (the seller) are set. A check constraint makes a line either held (`payout_id` NULL, held fields set) or on a payout (`payout_id` set, held fields NULL), never both and never neither. The existing unique indexes include `payout_id`, and NULLs never collide, so held rows get their own partial unique indexes alongside them: (`held_legal_entity_id`, `payment_id`, `kind`) WHERE held and `payment_id` IS NOT NULL, and (`held_legal_entity_id`, `payment_id`, `kind`, `source_event_id`) WHERE held and `source_event_id` IS NOT NULL. A repeated Stripe webhook (for example a second `charge.dispute.funds_withdrawn`) on a held lot therefore adds nothing, exactly as on a line in a payout. Partial indexes were chosen over `NULLS NOT DISTINCT`: they work on every Postgres version (CI runs 16; the managed database version is not pinned in this repository), and they key held rows by seller explicitly. When a held line rejoins a payout, `payout_id` is set and the held fields cleared in one statement, so it passes from one set of indexes to the other.
- **Move back.** A held line can be moved back into the seller's open payout (`payout.process`, reason, audited `payout.line_returned`), as long as that payout is not frozen. It is disabled while the line's dispute or buyer refund is still open, with "Returns by itself when the dispute closes" (or "…when the refund completes").
- **Automatic moves and returns.** A new dispute or buyer refund on a line moves that line automatically, with the reason "Dispute opened on lot 17" or "Buyer refund in progress on lot 17", so one problem lot never holds up the rest. When the dispute closes without a loss, the line returns to the open payout by itself. When the refund completes, it returns together with its refund line, and a lost dispute returns it together with its dispute line, so they net. Either way, nothing waits on a payout that may never be paid.
- **Pay-by.** A held line keeps its pay-by date wherever it goes; if that date is close, the alert in decision 11 still fires.
- **Totals.** A held line is in no payout's totals. Each payout's gross, fees and net are always recomputed from the lines it holds, so the existing check `payout_accounting_integrity` (net = gross − platform fee − Stripe fee) holds on every payout. Held lines are listed on the payout page under "Held for the next payout" and in the seller's balance.
- **After freeze.** Lines are never moved out of a frozen payout by staff. If the send job finds a new dispute or refund on a line (below), that line is not sent; it is held, and Books gets a supplier credit for its amount on the payout's bill, so the bill and the money agree. The line is billed again with the payout it joins.

**Rules the build follows.**
- **Hold and joining.** The cleared date is the London date of the payment (the captured instant, or the received date) plus the hold in calendar days; the settings page labels the hold "calendar days". A sale joins on the cleared date itself. The settlement period is counted in working days on the London calendar.
- **Transitions.** `scheduled` may become `sending`, `paid`, `transfer_blocked` or `void`. `sending` becomes `in_transit`, `failed` or `transfer_blocked`, and ends as `void` or `scheduled` when nothing is left to send (below). `failed` leaves only by Retry or by paying the rest by hand; it never returns to `scheduled`, because the open payout created at freeze already stands. `paid` returns to `scheduled`, `failed` or `void` only through undoing a payment outside Stripe. `transfer_blocked` becomes `in_transit` (adopted) or `failed` (released for retry). The single-transfer path's moves to `in_transit`, `failed` and `clawback_pending` are legacy and go when the per-line send replaces it.
- **Frozen and held lines.** A payout is frozen when its status is not `scheduled`, an approval to pay outside Stripe is in force, or a transfer's outcome is unknown. Staff never move lines in or out of a frozen payout; holds made while sending are the system's and bypass the freeze. A held line returns by itself when its dispute closes without a loss (alone), when its refund completes (with its refund line), or when its dispute is lost (with its dispute line). A hold staff chose comes back only through Move back (reason required) or when the next payout freezes. A held line never rejoins the payout that has just frozen.
- **Nothing left to send.** If a payout is `sending`, no transfer was ever created, pending or of unknown outcome, and the remaining lines cannot be sent (all held, or the rest nets to £0 or less), the send ends with no money moved: remaining lines move to the seller's open payout keeping their pay-by dates, the payout is closed `void` with a note, and Books voids the bill raised at freeze together with the credits for the held lines. If the seller has no other open payout, the payout returns to `scheduled` instead. It never stays `sending` and never becomes `paid`. If any transfer was created, the payout ends `in_transit` or `failed` as usual.

**Alternatives.**
- A. Stored statuses for every readiness state (`ready`, `on_hold`...). Rejected: readiness changes with time and with other records (a dispute opens), so a stored status would go stale and need a sweeper.
- B. Keep a new payout per settlement run. Rejected: it stops money owed back being netted (decision 5), and makes "what do we owe this seller" a sum across rows.
- C. Split a payout into two payouts instead of moving lines. Rejected: two open payouts per seller breaks the one-open-payout rule; moving a line gives the same result with one row.

## Decision 2. Pay with Stripe (the default)

**Flow.**
1. **Payouts list → Ready to pay view.** A row per seller with a ready payout, sorted by pay-by date. Row click opens the payout page.
2. **Payout page: review.** Header with seller, reference, status and pay-by date; readiness checks; "Paid to" (destination: "Stripe account ending 4821 · payouts on"); lines table (lot, sale, hammer, commission, VAT on commission, net per line); money brought forward; and how it will be sent ("3 transfers, each from its buyer's payment").
3. **Pay £8,467.00 with Stripe** (primary). It opens the confirm dialog (staff standard FRM-12 level 1, plus step-up because money leaves): title "Pay £8,467.00 to Marchmont Watches Ltd with Stripe?", the amount, seller, method and destination. When the seller's bank details or Stripe account changed in the last 7 days it shows the warning "Bank details changed Wed 2 Dec, 16:20 GMT. Check the change with the seller before you pay." A note is optional. Cancel has focus. The confirm button repeats the amount.
4. **Confirm it's you** if the recent sign-in has lapsed (existing kit dialog, action resumes in place).
5. **Send.** The request carries the net and line IDs the person saw. The server locks the payout and re-checks readiness. It refuses with "The figures changed while you were looking. Check the new total and pay again." if anything differs, and with "Already being paid by Sam Reid." if another person pressed first. Otherwise, in one transaction, it moves the payout to `sending` and writes a `payout.send_requested` event to the outbox; the outbox delivers the send job. A failed queue can therefore never leave a `sending` payout with nothing to send it, and a sweeper (decision 11) checks it.
6. **Progress.** The page shows "Sending 3 transfers…" with live progress. The person can leave; it carries on.
7. **Result.** All created → `in_transit`, toast "Payout of £8,467.00 to Marchmont Watches Ltd is on its way". Stripe confirms every transfer → `paid`.

The note is optional on a routine pay of one ready payout. A reason is required on every exception: paying with Stripe a seller set to Outside Stripe, Skip this run, Move to next payout, Undo, Correct, and settings changes. Batch pay is a payout run (FRM-12 level 2), so it requires a reason.

**One transfer per sale line, funded only by that sale's payment.**
- Each sale line becomes one Stripe transfer with that line's charge as its source. Its amount is the line's seller net, never more than what is still transferable from that charge (charge less earlier transfers and refunds from it).
- Negative lines (refunds, dispute losses, negative adjustments, money brought forward) are taken off the sale lines, largest sale first, so each transfer stays at zero or more and within its charge. Pence are allocated half-up, and any remaining penny goes to the largest sale so the transfers add up to the net exactly.
- **A line with no Stripe charge makes the payout outside-Stripe only.** That covers a sale whose buyer paid by recorded bank transfer and a private-sale deal paid outside Stripe. The existing guard stays: Stripe pay is disabled with "A buyer on this payout paid outside Stripe. Pay this seller by bank transfer, or move that lot to the next payout." Such a payout is never paid automatically. To pay the card sales by Stripe now, staff move the outside-Stripe line to the next payout; that next payout is then paid outside Stripe.
- **Approved positive adjustments** are the only money sent from the LAX Stripe balance: one combined transfer with no source, for the total of the adjustment lines a second person approved (decision 9). Unapproved positive adjustments keep the payout waiting.
- If a line's share is more than its charge can still fund (for example after a partial refund not yet on the payout), Stripe pay is disabled with "Lot 17's payment can fund only £2,100.00 of its £2,380.00. Check the refund on lot 17, or move it to the next payout."
- A transfer that would be £0 is not sent.
- All transfers share the transfer group `payout:{id}` and carry payout ID and line ID in metadata.
- Each is a `payout_disbursement` row created before the Stripe call (status `pending`) with its own idempotency key `payout:{payoutId}:line:{lineId}:{amountMinor}:{attempt}`.
- Before creating, the existing "what does Stripe already hold" check runs per line (by transfer group and line metadata), so a lost answer can never send twice.
- While the payout is `sending`, the send job re-checks each line for a dispute or buyer refund opened since the press, immediately before creating that line's transfer. Such a line is not sent and is held for the next payout (decision 1, Move to next payout). The result names it: "1 lot held: dispute opened on lot 27".
- The payout's unique `stripe_transfer_id` column stops being the link; disbursements hold the transfer IDs and the webhook finds the payout through them. Adoption checks one disbursement's amount, not the whole net. A payout blocked before this change carries one whole-net transfer: its adoption still checks the whole net against the payout, and records one legacy disbursement for it, as the backfill does.

**Partial success.**
- Lines whose transfer was created stay sent. A refused line stays `failed` with Stripe's reason. The payout goes to `failed` with "£7,524.00 of £8,467.00 sent · 1 transfer refused".
- **Retry** sends only unsent lines, under new attempt keys, after the same lookup.
- The adjustment transfer can be refused because the LAX Stripe balance is short (`balance_insufficient`). Copy: "Stripe refused the £250.00 adjustment: the LAX Stripe balance doesn't have enough available money yet. Retry once it has, or pay the £250.00 outside Stripe."
- An outcome Stripe did not confirm (connection drop, server error) is `outcome_unknown`. The payout stays `sending` until a reconcile job asks Stripe by transfer group (every 5 minutes, up to 24 hours, then an alert).
- The rest of a part-sent payout can be paid by hand (decision 3) for exactly the unsent amount.

**Batch pay.** In the Ready to pay view, select rows, then use the floating bar: "2 selected · £11,785.40 · Pay with Stripe".
- The confirm dialog lists every seller with amount, method and destination, and the total. A seller whose bank details or Stripe account changed in the last 7 days carries the same warning as the single pay dialog, on their row. Payouts that cannot be in a batch are listed separately with why ("Needs a second person to approve", "Paid outside Stripe").
- A batch whose total is at or above the batch threshold (a setting, by default the same as the four-eyes threshold, £10,000.00) needs a second person: the dialog offers **Ask for approval** instead of Pay. The approver sees the same list and pays it.
- It needs a reason and step-up.
- It runs as a background job (staff standard FBK-6) with a progress notice and a result summary: "4 sent, 1 refused. Open it to see why."
- Each payout is confirmed against the figures shown when selected.

**Failure states and copy** are in the copy table in decision 8.

**Rules the build follows.** Money is allocated in whole pence with no proportional rounding. A negative line tied to a sale on this payout (a refund or dispute loss on lot X) comes off lot X's own transfer first, because X's charge is the one that shrank. What is left of it, and every negative line with no lot on this payout (money brought forward, negative adjustments), comes off the sales largest first, each taken down to £0 before the next is touched; equal sales are ordered by line id. Deductions larger than all the sales are met from the approved extra payments. A sale still above what its charge can fund after that is refused with the copy above. When a line is held during a send, the same rule runs again on the lines not yet sent. Approvals carry the way of paying they were given for: an approval to pay outside Stripe never makes a Stripe payment ready, and while one is in force Stripe pay is refused with "Approved to pay outside Stripe. Withdraw the approval before paying with Stripe."

**Alternatives.**
- A. Keep one transfer per payout and drop the source charge when there are several sales. Simpler, but transfers then draw on the LAX available balance and pay sellers for money that may not have reached Stripe yet. Rejected.
- B. Fund lines with no Stripe charge from the LAX balance. Rejected: the LAX balance holds other sellers' cleared money, and that sale's money is in the bank account, not in Stripe.
- C. Destination charges at checkout. Rejected: a different charge model, buyer-facing changes and refunds; out of scope.

**First build step:** confirm in Stripe test mode how a transfer with a source charge behaves when its amount exceeds that charge, and when it is partly refunded. Record the result in this document before the per-line transfer PR starts.

**How the check runs.** The manual workflow "Stripe test-mode transfer check" (`.github/workflows/stripe-test-mode-transfer-check.yml`) runs `apps/api/scripts/stripe-test-mode-transfer-check.ts` against the test environment's Stripe key; only that step sees the key. The script refuses any key that is not a test-mode secret key and fails closed unless Stripe itself says the account is in test mode. It creates a throwaway connected account, waits for its transfers capability to be active, and creates test charges (funds available at once, plus one with a plain test card whose funds are pending). Everything it creates is tagged with the run. Each step is recorded as success, or error type, code and message, with the platform and connected-account balance movement and, for transfers, the transfer group, source charge and destination payment. Setup steps (account, charge, refund) and the control transfer for exactly the charge must succeed or the run fails; a refused probe is an answer, not a failure. Scenarios: a transfer for exactly the charge, for more than the charge, and two transfers on one charge that together exceed it; a partly refunded charge (more than what is left, between what is left and the original, exactly what is left); a transfer for the whole charge, then a partial refund, then two transfers on the same charge; a transfer sourced from a charge whose funds are still pending; three sales sent as three transfers each with its own source charge, and one transfer for the whole payout on the first sale's charge; a transfer reversed in two parts, with the over-reversal and reversal-after-full cases. It then lists every transfer sent to the account, takes back what is left on each, and deletes the account; a failed cleanup step fails the run. The JSON result is in the job log and a table per scenario is in the job summary. It also records the cases the per-line send depends on: a refused line then its retry under a new key (`refused-line-then-retry`), a lost answer replayed under the same key and a lookup by transfer group (`lost-response-then-lookup`), and the extra payment with no source charge asked for more than the platform balance holds (`extra-transfer-balance-insufficient`). A connected account's `payout.failed` cannot be made to happen from here and is covered by the handler's tests.

**Result.** From the first run of the check against Stripe's test mode: 38 steps, 29 accepted, 9 refused. Every setup step and the control transfer succeeded, and cleanup took back all that was left and deleted the account. Charges were £100.00 unless stated. Every refusal is a `StripeInvalidRequestError` with no error code, so the message is the only thing to match on, and the build must not depend on its wording.

**Transfer for the exact charge (control).**

| Step | Outcome |
|---|---|
| £100.00 transfer, source charge £100.00 | Accepted |

**Transfer above its charge.**

| Step | Outcome |
|---|---|
| £100.01 transfer, source charge £100.00 | Refused: "Transfers using this transaction as a source must not exceed the source amount of £100.00." |

**Two transfers over one charge.**

| Step | Outcome |
|---|---|
| £60.00 transfer, source charge £100.00 | Accepted |
| Second £60.00 transfer on the same charge | Refused: "Transfers using this transaction as a source must not exceed the source amount of £100.00. (There is already a transfer using this source, amounting to £60.00.)" |

**Transfer after a partial refund.** A £30.00 refund on a £100.00 charge, then one transfer on it.

| Transfer | Outcome |
|---|---|
| £70.01 (over what is left) | Refused: "Transfers using this transaction as a source must not exceed the source amount of £70.00. (Source available amount change could be linked to partial/complete refunds of the charge.)" |
| £90.00 (between what is left and the original) | Refused with the same message |
| £70.00 (exactly what is left) | Accepted |

**Transfer, then a partial refund, then two transfers on the same charge.** £50.00 charge, a £50.00 transfer, then a £30.00 refund.

| Step | Outcome |
|---|---|
| £50.00 transfer for the whole charge | Accepted |
| £30.00 refund | Accepted |
| £30.00 transfer on the same charge | Refused: "Transfers using this transaction as a source must not exceed the source amount of £50.00. (There is already a transfer using this source, amounting to £50.00.)" |
| £20.00 transfer on the same charge | Refused with the same message |

The refund did not lower the amount the charge can fund, so the earlier transfer still counts in full and nothing more can be sent on that charge. The refund itself was accepted: it comes out of the platform balance, not out of the connected account.

**Transfer sourced from a charge with pending funds.** £100.00 charge with a plain test card whose funds were still pending.

| Step | Outcome |
|---|---|
| £100.00 transfer, source charge pending | Accepted. The connected account received £100.00 as pending. |

**Multi-sale payout.** Three sales of £50.00, £75.00 and £120.00.

| Step | Outcome |
|---|---|
| Three transfers, each with its own source charge | All accepted |
| One £245.00 transfer for the whole payout on the first sale's charge | Refused: "Transfers using this transaction as a source must not exceed the source amount of £50.00. (There is already a transfer using this source, amounting to £50.00.)" |

**Partial reversal, then a second reversal.** £100.00 transfer.

| Step | Outcome |
|---|---|
| Reverse £30.00 | Accepted. The transfer reads back as £30.00 reversed, not fully reversed. |
| Reverse £70.01 | Refused: "This transfer only has (£70.00) remaining to reverse. We cannot reverse (£70.01)." |
| Reverse £70.00 | Accepted. The transfer reads back as £100.00 reversed and fully reversed. |
| Reverse £0.01 more | Refused: "The transfer is already fully reversed." (Stripe prefixes it with the transfer id.) |

**What this means for the build.**
- A line's limit is its charge minus refunds minus earlier transfers on that charge, as in the per-line rule. Stripe enforces the same limit (above the charge, after a refund, and across two transfers), so a line that passes our check is not refused for amount.
- A transfer already sent on a charge is never reduced by a later refund, and a refund after a full transfer leaves nothing more to send on that charge. The refund is recovered by reversing part of that transfer, not by sending less later.
- Pending funds do not block a transfer with a source charge, so a sale is not held back until its money is available.
- One transfer for a whole multi-sale payout on a single sale's charge is refused, so each sale is sent as its own transfer with its own charge.
- A transfer can be reversed in parts, each up to what remains, and a full reversal closes it. A reversal larger than the remainder, or any reversal after the full one, is refused, so the recorded reversed amount per transfer must be kept to avoid asking for more.

**As built: the per-line send.** Readings the build settled where this document left a choice:
- A transfer row is written per line, immediately before that line's Stripe call, never all at the press: a lot held mid-send changes the lines still to send, and a row's amount and line cannot be changed afterwards. The press itself only moves the payout to `sending`, tells the books and writes `payout.send_requested`; the request that pressed returns at once. A projector feeds each such event to a queue of its own, `payout-send`, one job for each, and the job sends the transfers within a time budget; a failing payout's job never blocks another. The sweeper queues the event again when nothing has touched a payout for 15 minutes, and then after longer and longer waits (up to six hours) with no end, raising a payout that stays stalled at most once a day. The payout switch pauses the job, and a worker without a Stripe key refuses loudly.
- A refused line stays refused for the round that was pressed (`payout.send_requested_at`); only Retry, which starts a new round, sends it again, under attempt + 1. The sweep and the reconcile never do. `send_requested_at` is kept after the payout leaves `sending`: a payout that carries it went through the per-line send, so the single-transfer path never sends it, even when it failed before writing any transfer.
- A transfer whose outcome is unknown is never sent again under a new key and is never given up on. It is looked up by transfer group and the line in its metadata; found, it is recorded. After an hour it is raised to finance and the ops inbox; after a day it is raised again and its payout is marked as needing attention, staying `sending` with the transfer unknown until a person checks it with Stripe (the "Check with Stripe" action arrives with the payment actions). A transfer Stripe reports later for a line recorded as refused or never sent is recorded and raised; where another transfer is live for the line, it is recorded as a conflict for finance and nothing is changed.
- A transfer written and never asked for (its job died) is looked up and, if Stripe holds nothing and it is fifteen minutes old or more (every Stripe request of a step has a 20-second timeout, so the longest a step can take is about two minutes), its lot is checked again under the payment, the seller's slot and the payout: with a dispute or buyer refund open the lot is held for the next payout and the row is settled as unknown, still live, never as not sent, because its request may still have been made. The lot cannot rejoin a payout (staff move-back and the settlement run both refuse it) while a transfer for it exists or may exist; if the transfer turns up it is recorded and the payout shows money paid beyond what it now owes.
- A transfer Stripe holds for a line that cannot be adopted (a different amount, destination, currency, a second transfer, or one made by another attempt) is recorded as unknown on that line, never as the payout's `transfer_blocked`, which stays the whole-net case.
- If a lot is held mid-send and the new figures say a line already sent was paid more than it is now owed, nothing more is sent and the payout fails with the reason (and staff are never told to pay the rest by hand). If less, the difference stays unsent and the payout ends part-sent, to be paid by hand for exactly that amount.
- When every lot is held, or the figures no longer fund a sale, with nothing sent, the payout ends `failed` with the reason; returning its lines to the next payout is not built.

## Decision 3. Paid by hand (outside Stripe)

**Action.** On the payout page: **Mark paid outside Stripe** (secondary, or primary for a seller set to Outside Stripe and for a payout that is outside-Stripe only). It opens a side sheet, not a small dialog, because it has several fields. With more than three fields, it shows an error summary at the top on submit plus the message under each field (FRM-4).

| Field | Rule |
|---|---|
| Amount | Shown, not editable: the payout's net, or the unsent remainder of a part-sent payout. "£42,500.00 (the full net)" |
| Paid on | Required date. Not in the future, not before the payout's first line. Defaults to today. |
| Method | Required: Bank transfer · Cheque · Other. "Other" requires a short description (max 60). |
| Reference | Required, 3–100 characters: the bank or cheque reference. |
| Paid from | Required: the LAX bank account, chosen from the accounts finance settings allow for paying sellers (decision 10). Until at least one is allowed, the sheet explains why and can't be submitted. |
| Bank details check | Required tick: "I checked the seller's bank details against their supplier record in Books. Any change was confirmed by calling the seller on a number we already held." |
| Proof | File: PDF, PNG or JPEG, up to 10 MB. Kept in private storage, scanned for malware (the existing ClamAV service) before it can be opened, and opened only through a short-lived signed link. Whether it is required is a setting (see the section on outside answers); the sheet shows "Required" or "Optional" from it. |
| Reason | Shown and required only when the seller is set to With Stripe and the payout could be paid with Stripe: "Why pay outside Stripe?" |
| Note | Optional, max 500, kept with the payout and in the audit log. |

**Approval before paying (at or above the threshold).** At or above the four-eyes threshold, the sheet does not open until a second person has approved paying outside Stripe. The payout page shows **Ask for approval to pay outside Stripe**. The approver sees the amount, seller, method "Outside Stripe", and the lines, and presses **Approve paying £42,500.00 outside Stripe**. After that, anyone with `payout.process` (including the requester) can make the bank payment and record it, and the record needs no further check. Approval comes first because a check after the money has left the bank cannot stop it.

**An approved payout is frozen.** From approval until the payment is recorded or the approval is withdrawn, the payout takes no new lines and no line is moved out of it, so the approved amount is the amount recorded. A dispute or refund that arrives meanwhile is held for the seller's next payout as a netting line. New sales wait for the next payout too. The approval lasts 5 working days; finance is reminded on the 4th. A lapse never unfreezes the payout on time alone: after it, the payment can still be recorded as long as the figures are unchanged (and, being frozen, they are), and the payout stays frozen until someone records the payment or withdraws the approval. The approver can also renew it in one step. The approval is withdrawn by the requester or the approver, with a reason; only then does the payout take lines again.

**Guards (the double-pay rule).**
- Allowed only from `scheduled` (ready, ignoring "Destination ready") or from `failed` where every unsent line has been checked against Stripe in the same request and no live transfer exists for it.
- Refused in `sending`, `in_transit`, `transfer_blocked`, or while any disbursement's outcome is unknown: "Stripe may still be sending this payout. Wait for it to finish, then try again."
- Recording moves the payout to `paid` (or, for a part-sent payout, records the remainder) inside the same locked transaction, so the automatic run and any Pay button find it gone. The Stripe path checks under the same lock that no `outside_stripe` disbursement exists.
- Two people saving at once: the second gets "Already recorded as paid by Sam Reid. Check the payout before doing anything else."

**Who.** `payout.process` with step-up.

**Correct.** Change date, method, reference, bank account or proof. Allowed for `payout.process` with a reason. The old and new values are kept. Books updates the payment. The seller is told: "We've updated the details of your payment".

**Undo.** Administrator only, never the person who recorded it, with a reason and step-up.
- Undo removes only the outside-Stripe money movement. Stripe transfers already created on the same payout are never touched, and only lines with no created transfer ever move.
- **Part-sent payout** (the rest was paid by hand): the payout returns to `failed` with the unsent remainder only, exactly as before the hand payment. Books voids that one bill payment; the bill stays.
- **Payout paid wholly outside Stripe:** Books voids the bill payment and the bill raised at freeze (decision 10). If the seller has no other open payout, the payout goes back to `scheduled` (open). If they have one, the lines move into it, keeping their pay-by dates, and the emptied payout is closed as `void` with the note "Payment undone", so history keeps it and the one-open-payout index is never broken.
- If a statement was already issued for the payout, a corrected document is issued (its form is item 5 of the section on outside answers).
- The seller is told only if they had already been told it was paid: "We recorded a payment to you by mistake and have removed it. Your payout is still being prepared."

**Seller and statement.** Status "Paid by bank transfer", "Paid on Thu 3 Dec, reference HL-0312-7781". The statement shows the method and reference.

**Replaces** today's **Mark paid** (free-text Stripe transfer ID). A transfer that Stripe already holds for a payout is linked only through the verified **Adopt Stripe transfer**, which already checks destination, amount, currency and that the transfer belongs to no other payout.

**Rules the build follows.** An approval to pay outside Stripe is valid through its 5th working day after the approval date (London) and is flagged lapsed from the next day; the reminder goes on the 4th working day. The copy reads "Approval lasts until {last valid day}", and on the reminder day "lapses tomorrow" means it is valid through tomorrow. A lapse never unfreezes the payout. Undoing a payment outside Stripe on a payout that ever had a Stripe transfer, including refused ones, returns it to `failed`, exactly as it was before the hand payment; only that one Books payment is voided and the bill stays. A payout that never had a Stripe transfer returns to `scheduled`, or is closed `void` with its lines moved when the seller has another open payout.

**Alternatives.**
- A. Keep one "Mark paid" for both cases. Rejected: Books and the seller need to know which way money left, and a free-text Stripe ID is unverified.
- B. Allow hand-paying any status. Rejected: the only way to pay twice.
- C. Record first, check after. Rejected: the check comes after the money has left the bank.

## Decision 4. Automatic by choice

**Where the switch lives.** Two levels, both in the dashboard.
- **Global:** Finance › Payouts › Settings › Automatic payouts: Off (default) / On. Administrator only (`payout.automation.manage`), step-up, reason. Turning it on, when sellers are already opted in, lists them first: "Turning this on pays these 3 sellers automatically from Mon 7 Dec, 10:00 GMT".
- **Per seller:** on the seller's record › Payouts card and on the payout page: "Pay this seller automatically" (switch). Finance or Administrator, step-up, reason. Only offered while global is on and the seller is paid with Stripe.

A payout is sent automatically only when global is on, the seller is opted in, it is ready, and it passes the guard-rails. Per-sale was considered and rejected: too fine to manage, and a payout mixes sales.

**Schedule.** Weekly, Monday 10:00 London time, shown with the date and zone, for example "Next automatic run: Mon 7 Dec, 10:00 GMT". The day and time are settings, and every screen and notice reads them from settings. A bank holiday moves the run to the next working day.

**Guard-rails** (any one sends the payout to "Needs a person" with the reason):
- The seller's first payout is always paid by a person.
- Net at or above the automatic cap (£5,000.00, a setting).
- Bank details or Stripe account changed in the last 7 days.
- Any manual adjustment line added since the last payout.
- Money brought forward from an earlier payout (a balance was owed).
- Any line the buyer paid outside Stripe.
- Needs a second approver.
- Not ready for any decision 1 reason.

**Visible everywhere.**
- Seller record: chip "Paid automatically" and "Next: Mon 7 Dec, 10:00 GMT".
- Payout page: a notice "This payout will be paid automatically on Mon 7 Dec, 10:00 GMT if it is still ready." with **Skip this run**. The page's own Pay button still pays it at once.
- Payouts list: an **Automatic** view and a column chip.
- Settings page: the next run's count and total.

**Pause and kill switch.**
- Global off stops the next run at once. A run already queued refuses on start and logs the refusal.
- Per seller: turn the switch off.
- Per payout: **Skip this run** (reason required). It is paid by hand or at the next run.
- The environment variable stays as a hard switch: automatic runs happen only if the environment allows them **and** the dashboard is on. When the environment does not allow them, the settings page shows "Automatic payouts aren't available in this environment." and the switch is disabled.

**Changes while money is moving.**
- The run re-reads the global switch and the seller's opt-in under each payout's lock, just before sending. A change made during a run takes effect for every payout not yet locked.
- "How we pay this seller" and the per-seller switch are refused while one of the seller's payouts is `sending` or `in_transit`: "Wait until the payout that's on its way has finished, then change this."
- Turning global back on lists the sellers who will be paid at the next run before confirming.

**Notices to finance.**
- The working day before, at 10:00: "Automatic payouts on Monday: 6 sellers, £18,240.00", linking to the Automatic view.
- After each run: "Automatic payouts sent: 5 sent (£15,100.00), 1 sent back to a person, 0 failed".
- Both go to the finance inbox address and to staff with `payout.process`.

**Audit.** Every switch change, skip, and run start, finish and refusal.

**The run itself.** It uses the same send service as Pay with Stripe (decision 2) with actor `system:automatic-payouts`. It picks only opted-in, ready payouts. Nothing is sent unless it was chosen: the run never resumes other scheduled or negative payouts.

**Alternatives.**
- A. Global switch only. Rejected: all-or-nothing, with no per-seller control.
- B. Per-seller only, no global. Rejected: no single place to stop everything.

## Decision 5. Money owed back

**Netting in every mode.**
- Refund, dispute and reversal lines after a payout go on the seller's open payout, creating one if needed.
- New sales join that same payout (decision 1), so the next payment is already reduced.
- The preparation step locks the seller's open payout with the existing lock order (settlement lock → payments → payouts).
- The dispute runbook is updated to match the screens.

**Withdrawn or cancelled after payment.** A lot withdrawn or a sale cancelled after the buyer paid goes through the buyer refund. Before payout the refund removes the line's net (the line moves to the next payout while the refund is in flight); after payout it adds a refund line to the open payout.

**Negative or zero net.**
- Pay with Stripe and Mark paid outside Stripe are disabled with "Nothing to pay: the seller owes £300.00. It will come off their next sale."
- The payout stays open, carrying the balance.
- After 30 days (setting), a finance task "Recover £300.00 from Northbank Fine Art" appears in the staff inbox. It offers:
  - **Reverse part of a Stripe transfer:** pick a paid transfer and an amount up to what is left. LAX asks Stripe and records the reversal as a line on the open payout.
  - **Record money received from the seller:** date, method, reference, like decision 3 but money in.
  - **Write off:** an adjustment line plus a Books entry. Who may do it and which account it uses wait for the accountant (see the section on outside answers).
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

**Per-seller setting** "How we pay this seller": **With Stripe** (default once their Stripe account can receive payouts) or **Outside Stripe**. Finance can change it with a reason (not while a payout is on its way). Sellers paid outside Stripe never join automatic runs.

| Seller state | Pay with Stripe | Mark paid outside Stripe | Automatic | What staff see |
|---|---|---|---|---|
| Stripe ready | Enabled | Enabled (reason required when the seller is set to With Stripe) | If opted in | "Stripe account ending 4821 · payouts on" |
| Set-up started, things due | Disabled: "Seller's Stripe set-up isn't finished: 2 things due" | Enabled | Skipped with reason | The due items in plain words, "Send set-up reminder" |
| No Stripe account | Disabled: "This seller has no Stripe account. Pay outside Stripe, or ask them to set up payouts." | Enabled | Not offered | "Send set-up invite" |
| Stripe account disabled | Disabled with Stripe's reason | Enabled | Skipped | Stripe's disabled reason in plain words |
| Set to Outside Stripe | In the menu ("Pay with Stripe instead", reason required) | Primary | Not offered | "Paid outside Stripe · by bank transfer" |
| A buyer paid outside Stripe | Disabled: "A buyer on this payout paid outside Stripe…" | Primary | Skipped | The lot named, with **Move to next payout** |

**Bank details.** Bank details for payments outside Stripe are not stored in LAX. Staff use the seller's supplier record in Books. Any change to those details is confirmed by calling the seller on a number already held before paying, and the sheet records that the check was done (decision 3).

## Decision 7. What the seller sees

**Who.** For a person, the seller themself. For an organisation, the members who can already see its statements (owners, admins and finance); they get the emails and see the payout pages.

**Statuses** (selling workspace, LAX Account, statement):
- `scheduled` → "Waiting to be paid", with readiness in seller words, for example "We're checking a query on lot 17". A sold lot still in its hold shows "Buyer's payment clears on Wed 9 Dec" on the sold lots list.
- `sending` / `in_transit` → "On its way".
- `paid` with Stripe → "Sent to your Stripe account · Thu 3 Dec", with "Stripe pays it into your bank on your usual Stripe schedule."
- `paid` outside Stripe → "Paid by bank transfer · Thu 3 Dec", with the reference.
- `failed` / `transfer_blocked` → "Payout delayed. We're on it."
- Seller's bank returned a Stripe payout → "Your bank returned this payout. Check your bank details in payout setup."

Dates shown to sellers (an expected payment date or a pay-by date) wait for the timing decision in the section on outside answers. When they are shown, the automatic date ("Expected on Mon 7 Dec") appears only while the payout passes every guard-rail.

**Emails** (one per event, existing finance layout, linking to the payout page, never to a file):
- Stripe send started: existing "Your payout is on its way", with "sent to your Stripe account" wording.
- Paid outside Stripe: new template "We've paid you £42,500.00" with method, date and reference.
- Correction of a hand payment: new template "We've updated the details of your payment".
- Undo: as in decision 3.
- Seller's bank returned a Stripe payout (connected account `payout.failed`): new template "Your bank couldn't accept your payout", asking them to check their bank details in payout setup.
- Partial reversal: only when staff choose to tell the seller.

**Statements.**
- Issued when a payout reaches `paid`. Before that the seller sees an on-screen breakdown marked "Draft", not a PDF.
- Statements are private documents served only to the seller (and the organisation members above) and to staff. They are opened only through the API, which checks access and returns a signed link valid for 5 minutes. No permanent link is ever emailed or stored on the payout; emails link to the payout page. Statements issued before this change are served the same way.
- Content: seller name and VAT number, LAX company details (London Auction Xchange LTD), period, each sale (lot, hammer, commission, VAT on commission, net), refunds and disputes, money brought forward, how and when it was paid (method and reference, or "Sent to your Stripe account"), total paid.
- A later change to a paid payout (a Stripe reversal recorded against one of its transfers, or a correction of a payment outside Stripe) needs a corrected document. Its form waits for the accountant: a new version of the statement, or the original kept with a credit or debit note. The statement is built so that either works: each issue is stored as its own immutable document with a number, and a change creates a new document that names the one it relates to.

## Decision 8. Staff screens

Built only from the staff kit (`packages/ui/src/lax`, `@auction/staff-ui`) and `docs/design/staff-design-standard.md`. Sentence case, Outfit and Montserrat, neutral status chips, neutral black primary buttons, the Bid navy accent only where the kit uses it. Every date in the one LAX style, "Thu 3 Dec, 16:20 GMT", with the zone on every time. Every screen is drawn at 1440 and 375, light and dark, in [`mockups/seller-payout-modes`](mockups/seller-payout-modes/README.md).

### 8.1 Payouts list (Finance › Payouts)

Drawn: `list-1440-light.png` and the other list captures.

- **Header:** "Payouts", actions Export and Settings.
- **Summary strip:** Ready £70,258.60 · 6 · Waiting £18,005.00 · 14 · Sending 2 · Paid this month £21,640.00.
- **Attention strip:** "1 payout is past its pay-by date", "1 payout failed", "2 sellers owe money".
- **Views** (URL state, counts on tabs):
  - **Ready to pay** (default for Finance, sorted by pay-by date): ready payouts, plus payouts that pass every check except a second person's approval, shown with the "Needs approval" chip
  - **Waiting** (open, not ready, with the first reason; clearing sales shown with their clear date)
  - **Automatic** (opted in, next run)
  - **Needs attention** (failed, blocked, outcome unknown, bank-returned, owes money, past or near pay-by, needs approval, waiting for an adjustment approval)
  - **Sending**
  - **Paid** (filter by method: Stripe, Outside Stripe)
  - **All**
- **Columns:** Seller · Reference · Sales · Net (right-aligned, tabular) · Status (kit `StatusBadge` through the payout status map: open payouts, "Ready" and "Waiting", are neutral with a hollow ring; "Sending" and "In transit" are info; "Paid" is success; failures are danger; the readiness reason is secondary text) · Pay by · Paid by (Stripe / Outside Stripe / Stripe · automatic). At 375 each row shows seller, net, status, pay-by and paid-by.
- **Pay by** shows the date, and "in 2 days" or "3 days late" for the near and late cases, in the warning or danger tone.
- **Row click** opens the payout's own page (`/admin/payouts/{id}`), a real link with filters kept on Back. The Ready to pay and Needs attention views keep J/K and "3 of 6" on the page header (`RecordPager`).
- **Bulk:** checkbox column only in Ready to pay. Bar: "{n} selected · £{total} · Pay with Stripe". Disabled with the reason if any selected payout is not Stripe-ready. No bulk "paid outside Stripe": each needs its own reference.
- **States:**
  - Loading: skeleton rows.
  - Empty Ready to pay: "Nothing is ready to pay. Sales join a payout once the buyer's payment has cleared." with a link to Waiting.
  - Empty filtered: "No payouts match these filters." with "Clear filters".
  - Error: kit route error with Retry.
  - Read-only staff: no checkboxes or pay actions, and the note "You can view payouts. Paying them needs the Finance role."

### 8.2 Payout page

Drawn: `payout-ready-*.png` and one capture per state.

- **Header:** breadcrumb Finance › Payouts › Marchmont Watches Ltd, pager "3 of 6". Title "Marchmont Watches Ltd", reference "PO-2026-4C7E", status chip, "Pay by Tue 15 Dec". Actions: **Pay £8,467.00 with Stripe** (primary), **Mark paid outside Stripe** (secondary), menu (⋯). The amount appears once as a large figure: in the button and in the Total row, not as a separate header figure.
- **Checks** (left): each check with a tick or the reason.
- **Paid to** (right): destination, "How we pay this seller" and automatic status. Approval appears only when it is needed.
- **Lines:** Lot · Sale · Hammer · Commission · VAT on commission · Net, with a per-line menu (**Move to next payout**). Money brought forward and adjustments as their own rows, with links. Total row.
- **How it will be sent:** "3 transfers, each from its buyer's payment" (and "1 adjustment transfer from the LAX Stripe balance, approved by {name}" when there is one).
- **History:** "Thu 3 Dec, 09:00 GMT · Lot 27 added · Automatic preparation".
- **Menu (⋯):** Add adjustment · Prepare now · Skip this automatic run (only when due) · Pay with Stripe instead (sellers set to Outside Stripe) · Open seller · Copy reference.
- **States drawn:** ready; waiting (reasons listed, a held line with Move back, clearing sales); approval needed; sending (live progress); part-sent (failed, with Retry and "pay the rest outside Stripe"); outcome unknown; paid with Stripe (money movements); paid outside Stripe (the payment, Correct details, Undo in the menu); automatic due (notice with Skip this run); needs attention (bank-returned payout); read-only role. Also drawn: the Automatic list view, and the confirms for turning automatic on and for paying one seller automatically.
- **After sending:** "How it will be sent" becomes **Money movements**, one row per transfer or outside-Stripe payment: amount, source, Stripe transfer ID (copyable, links to Stripe), status, time. Failed rows show Stripe's reason in plain words with **Retry unsent**.
- **Paid outside Stripe:** the money movement shows the method, reference, paid on, paid from, proof (opens through a signed link), recorded by, approved by, and the menu actions **Correct details** and **Undo** (Administrator only).
- **375:** title, chip and pay-by first; actions stack full width at 44px; checks come next; the lines table becomes a list (lot and net, then a details disclosure).

### 8.3 Settings (Finance › Payouts › Settings)

Drawn: `settings-*.png`.

Cards, each with its current value, an Edit action, and an in-page confirm with a reason and step-up on save (every settings change needs step-up):
- **Holds before a sale can join a payout:** one row per payment method (Card and other Stripe payments; Bank transfer recorded by staff; Private sale paid by bank reference), in days. While a value is not set: "Not set. Payouts can't be prepared until every hold is set."
- **Settlement period:** 10 business days, from the seller terms, and when it starts: the day the buyer paid, or the day the hold ends. The start is "Not set" until decided, and blocks preparation like the holds. Pay-by alerts fire 2 business days before (setting).
- **Second approver:** payouts at or above £10,000.00; batches at or above £10,000.00 in total; positive adjustments always.
- **Proof for payments outside Stripe:** Required at or above the threshold (default) / Always / Optional.
- **Automatic payouts:** switch, day and time ("Mondays at 10:00, London time"), cap, next run summary, the environment notice when relevant.
- **Recover money owed after:** 30 days.
- **Accounts sellers may be paid from:** the Books bank accounts allowed as "Paid from" for payments outside Stripe. Empty until set (see the section on outside answers).
- **History:** When · Who · Change · Reason.

### 8.4 Copy: buttons, dialogs, toasts

| Where | Copy |
|---|---|
| Primary pay button | Pay £8,467.00 with Stripe |
| Pay dialog title | Pay £8,467.00 to Marchmont Watches Ltd with Stripe? |
| Pay dialog facts | Seller · Amount · Method "Stripe · 3 transfers, each from its buyer's payment" · To "Stripe account ending 4821" |
| Pay dialog body | Money that has left can only come back by reversing a transfer. |
| Pay dialog bank-change warning | Bank details changed Wed 2 Dec, 16:20 GMT. Check the change with the seller before you pay. |
| Pay dialog note label | Note (optional) |
| Pay dialog confirm | Pay £8,467.00 |
| Batch bar | {n} selected · £{total} · Pay with Stripe |
| Batch dialog title | Pay {n} payouts, £{total} in all, with Stripe? |
| Batch dialog list | One row per seller: seller, amount, method and destination; a seller whose bank details changed in the last 7 days shows "Bank details changed Wed 2 Dec, 16:20 GMT" on their row |
| Batch dialog, left out | Not in this batch: {seller}, {reason}. |
| Batch over the threshold | This batch is £{total}, at or above £10,000.00. A second person needs to approve it. |
| Batch reason label | Reason for this payout run |
| Batch result toast | {sent} payouts sent · {failed} refused. Open the Needs attention view to see why. |
| Figures changed | The figures changed while you were looking. Check the new total and pay again. |
| Someone else pressed first | Already being paid by {name}. |
| Sending notice | Sending {n} transfers… You can leave this page; it carries on. |
| Sent toast | Payout of £8,467.00 to Marchmont Watches Ltd is on its way |
| Partial failure notice title | £7,524.00 of £8,467.00 sent · 1 transfer refused |
| Partial failure body | Stripe refused the transfer for lot 27: {reason in plain words}. Retry it, or pay the rest outside Stripe. |
| Retry button | Retry £943.00 |
| Pay the rest by hand | Pay £943.00 outside Stripe |
| Line held at send | 1 lot held: dispute opened on lot 27. It joins the next payout. |
| Adjustment refused for balance | Stripe refused the £250.00 adjustment: the LAX Stripe balance doesn't have enough available money yet. Retry once it has, or pay the £250.00 outside Stripe. |
| Outcome unknown notice | We couldn't confirm one transfer with Stripe. We're checking every few minutes; don't pay this another way until it's settled. |
| Buyer paid outside Stripe | A buyer on this payout paid outside Stripe. Pay this seller by bank transfer, or move that lot to the next payout. |
| Move to next payout dialog | Move lot 27 to the next payout? · It leaves this payout now and is held for the seller's next payout. Its pay-by date stays Wed 16 Dec. · Move lot 27 |
| Held line row | Held for the next payout · {reason} · Move back |
| Move back dialog | Move lot 27 back into this payout? · Move lot 27 back |
| Move back disabled | Returns by itself when the dispute closes · Returns by itself when the refund completes |
| Frozen after approval | Approved to pay outside Stripe. This payout takes no new lines until the payment is recorded or the approval is withdrawn. Approval lasts until {date}. |
| Mark paid sheet title | Mark £42,500.00 as paid outside Stripe |
| Mark paid sheet intro | Record a payment you've already made, for example by bank transfer. Stripe won't pay this payout after you save. |
| Mark paid confirm | Mark £42,500.00 paid |
| Error summary title | There's a problem |
| Field errors | Enter the date you paid · Enter a date that isn't in the future · Choose how you paid · Enter the reference from the bank or cheque · Describe how you paid · Choose the account you paid from · Confirm you checked the bank details · Add proof of payment · Upload a PDF, PNG or JPEG up to 10 MB |
| Mark paid toast | Payout to Harrow & Lane Classics marked paid by bank transfer |
| Ask for approval (outside Stripe) | Ask for approval to pay outside Stripe |
| Ask for approval (Stripe) | Ask for approval to pay £11,780.00 to Northbank Fine Art with Stripe? |
| Approval request sent | Approval requested. Finance can see it in their inbox. |
| Approve (outside Stripe) | Approve paying £42,500.00 outside Stripe |
| Approve and pay (Stripe) | Approve and pay £11,780.00 |
| Approver is requester | You asked for this payment, so someone else needs to approve it. |
| Approve adjustment | Approve adjustment of £250.00 |
| Adjuster is approver | You added this adjustment, so someone else needs to approve it. |
| Undo dialog title | Undo the bank transfer of £35,700.00 to Whitcombe Classic Cars, recorded by {name}? |
| Undo dialog body | The payment is removed and Books voids it. The payout goes back to waiting to be paid, or its lines join the seller's open payout, keeping their pay-by dates. On a part-sent payout only the hand payment is removed; Stripe transfers stay. The seller is told if we already said it was paid. |
| Undo confirm | Undo payment |
| Disabled Stripe pay, no account | This seller has no Stripe account. Pay outside Stripe, or ask them to set up payouts. |
| Disabled pay, nothing owed | Nothing to pay: the seller owes £300.00. It will come off their next sale. |
| Disabled pay, double-pay guard | Stripe may still be sending this payout. Wait for it to finish, then try again. |
| Automatic notice on payout | This payout will be paid automatically on {date and time, for example Mon 7 Dec, 10:00 GMT} if it is still ready. |
| Automatic sent back to a person | Not paid automatically: {reason}. Pay it yourself when you've checked it. |
| Global switch on, confirm | Turn on automatic payouts? Sellers you choose will be paid {schedule from settings} without anyone pressing pay. |
| Per-seller switch label | Pay this seller automatically |
| Mode change refused | Wait until the payout that's on its way has finished, then change this. |
| Pay-by near | Pay by Tue 15 Dec · in 2 days |
| Pay-by late | Pay by Tue 1 Dec · 3 days late |

## Decision 9. Permissions, step-up, second approver, audit

| Action | Capability | Step-up | Reason | Extra rule |
|---|---|---|---|---|
| View payouts, statements | `payout.read` | — | — | — |
| Prepare now | `payout.process` | Yes | — | — |
| Add adjustment | `payout.process` | Yes | Yes | A positive adjustment needs a second person's approval |
| Approve a positive adjustment | `payout.process` | Yes | — | Not the person who added it |
| Move to next payout, Move back | `payout.process` | Yes | Yes | Not while the payout is frozen |
| Pay with Stripe, one payout | `payout.process` | Yes | Optional note | Second approver at or above the threshold; reason required when the seller is set to Outside Stripe |
| Pay with Stripe, batch | `payout.process` | Yes | Yes | Second approver when the batch total is at or above the batch threshold |
| Approve a payment (Stripe, outside Stripe, batch) | `payout.process` | Yes | — | Not the requester |
| Retry unsent | `payout.process` | Yes | — | — |
| Mark paid outside Stripe | `payout.process` | Yes | Required when the seller is set to With Stripe and the payout could be paid with Stripe | Approval first at or above the threshold |
| Correct outside-Stripe details | `payout.process` | Yes | Yes | — |
| Undo outside-Stripe payment | `payout.reverse` (Administrator) | Yes | Yes | Not the person who recorded it |
| Per-seller automatic, payment method | `payout.process` | Yes | Yes | Refused while a payout is on its way |
| Global automatic, schedule, caps, holds, thresholds, proof rule | new `payout.automation.manage` (Administrator) | Yes | Yes | — |
| Recover: reverse part of a transfer | `payout.reverse` (Administrator) | Yes | Yes | Not the person who paid it |
| Reverse (bookkeeping, existing) | `payout.reverse` | Yes | Typed phrase | Unchanged |

**Second approver.**
- Payouts with a net at or above the threshold (£10,000.00) need two different people with `payout.process`, for Stripe and outside-Stripe payments alike. One asks for approval; the other approves. For Stripe, the approver's press pays. For outside Stripe, approval opens the sheet (decision 3).
- Every positive adjustment, whatever its amount, needs approval by someone other than the person who added it before the payout is ready.
- A batch whose total is at or above the batch threshold needs approval as a whole. Payouts that need their own approval are left out of a batch.
- Automatic runs send anything that needs approval back to a person.
- An approval expires if the figures change. An outside-Stripe approval freezes the payout; after 5 working days it is flagged as lapsed, but the payout stays frozen and recordable until the payment is recorded or the approval withdrawn (decision 3).

**Rate limits.** The pay, batch pay, mark-paid, approval and undo routes are limited per staff member (10 a minute) and per payout (one money action in flight), on the existing rate-limit middleware. A blocked request gets "Too many payment actions in a short time. Wait a minute and try again."

**Audit** (domain events in the outbox, shown on the payout's History and in the staff audit log, each with actor, reason, before and after):
- `payout.prepared`, `payout.line_deferred`, `payout.line_returned`
- `payout.adjustment_added`, `payout.adjustment_approved`
- `payout.approval_requested`, `payout.approved`, `payout.approval_withdrawn`, `payout.approval_lapsed`
- `payout.send_requested`
- `payout.disbursement_created`, `payout.disbursement_failed`, `payout.disbursement_outcome_unknown`, `payout.disbursement_reversed`
- `payout.paid` (with method)
- `payout.paid_outside_stripe_recorded`, `payout.paid_outside_stripe_corrected`, `payout.paid_outside_stripe_undone`
- `payout.seller_bank_payout_failed`
- `payout.automatic_setting_changed`, `payout.seller_automatic_changed`, `payout.payment_method_changed`, `payout.automatic_skipped`
- `payout.automatic_run_started`, `payout.automatic_run_finished`, `payout.automatic_run_refused`
- `payout.balance_brought_forward`, `payout.recovery_recorded`
- `payout.statement_issued`

## Decision 10. Books and reconciliation

- **Bill:** one bill per payout to the seller's supplier contact, raised when the payout stops taking lines (it moves to `sending`, or is recorded as paid outside Stripe), not when it is created. Books bills are not revised after registration, and an open payout keeps changing, so the bill waits for the final figures. The event that raises it moves from payout creation to that moment. This lands before payouts start collecting lines (decision 12).
- **Payments:** one bill payment per money movement.
  - Stripe transfers are paid from Stripe clearing, dated the transfer's creation day.
  - Payments outside Stripe are paid from the bank account chosen in the sheet, dated "Paid on", with the reference.
  - Until a bank account is mapped, outside-Stripe payments stay parked for the accountant, as today. Mapping one releases them.
  - Corrections update the payment; undo voids the payment and the bill.
- **Buyer payments received by bank transfer** keep their current posting (the accountant's open question on which account they post to is separate and does not hold up paying the seller).
- **Money brought forward:** a negative balance stays on the supplier contact as a debit. The next bill nets it.
- **Reversals and write-offs:** recovered money is booked to Stripe clearing or the bank. A write-off uses an account the accountant names.
- **Reconciliation report** (Finance › Payouts › Reconciliation, daily, exportable):
  - payouts paid that day by method;
  - Stripe transfers in the window;
  - Books bill payments.
  - Each row: matched, or the reason it isn't ("Stripe transfer with no payout", "Paid in LAX, no Books payment", "Amounts differ").
  - Mismatches create one finance task each.

## Decision 11. Hardening and monitoring

- **Internal endpoint:** `/internal/jobs/bulk-payout-settlement` refuses with 409 `automatic_payouts_off` unless the environment allows automatic runs **and** the dashboard switch is on, read at call time. The worker's in-process path applies the same check through one shared policy function, so the two paths cannot differ.
- **Off by setting means no job:** the worker registers the weekly job only while the environment allows it and the dashboard switch is on. Turning the switch on or off re-registers or removes it at once, and the worker checks again at start. With automatic off, no run is expected and the cron monitor expects no check-in.
- **Any run that refuses is not healthy:** a run that starts while automatic is off (left over in the queue, or the endpoint called by hand) refuses, reports an error check-in and increments `payout_automatic_run_total{outcome="refused"}`. A failed or partly failed run does the same with its own outcome.
- **Stuck-sending sweeper:** every 5 minutes, any payout in `sending` with no disbursement rows for over 15 minutes is re-queued once through the outbox and then alerts. It never creates a transfer itself; the send job's per-line lookup does.
- **Seller bank returns:** the connected account's `payout.failed` webhook is handled: it is matched to the seller, the seller is emailed (decision 7), a "Seller's bank returned a payout" item appears under Needs attention on the seller's latest Stripe payout, and finance is alerted.
- **Preparation step:** the hourly preparation job is separate from sending and moves no money. It has its own heartbeat.
- **Alerts:** every money alert also copies the ops inbox (`ADMIN_EMAIL_ADDRESS`), as for unmatched disputes.

| Alert | Who |
|---|---|
| Any transfer refused | Finance inbox + ops inbox + staff inbox task |
| Outcome unknown for over 1 hour | Engineering + finance + ops inbox |
| A payout in `sending` with nothing sent for over 15 minutes | Engineering + finance + ops inbox |
| A Stripe transfer pending or unconfirmed for over 2 hours | Engineering + finance + ops inbox |
| Seller's bank returned a Stripe payout | Finance inbox + ops inbox + staff inbox task |
| Pay-by date in 2 business days or less (setting), not yet paid | Finance task |
| Pay-by date passed, not yet paid | Finance inbox + ops inbox + staff inbox task |
| Approval waiting for over 1 working day | Finance task |
| Outside-Stripe approval lapses tomorrow and nothing is recorded | Finance task |
| Outside-Stripe approval lapsed and the payout is still frozen | Finance inbox + staff inbox task, daily until recorded or withdrawn |
| Seller owes money for over 30 days | Finance task (decision 5) |
| Reconciliation mismatch | Finance task |
| Automatic run missed, refused or partly failed | Engineering + finance + ops inbox |

- **Runbooks** updated: `docs/runbooks/settlement-day-ops.md` (dashboard switch, new alerts), `docs/runbooks/dispute-clawback.md` (recovery from the payout page), `docs/runbooks/payout-transfer-blocked.md` (per-line adoption, and the whole-net case for payouts blocked before this change), and a new `docs/runbooks/payout-paid-outside-stripe.md` (approval, call-back check, recording, undo).
- **Copy fix:** the Settlement run page line "The nightly run settles everyone else" is corrected in the hardening PR.

## Scenarios by mode

S = Pay with Stripe, A = Automatic, H = Paid by hand.

| Scenario | S | A | H | How it is handled |
|---|---|---|---|---|
| Buyer paid by card | Yes | Yes | Yes | Joins after its hold; one transfer from its charge |
| Buyer paid by recorded bank transfer, or deal paid outside Stripe | No (disabled with reason) | No (sent to a person) | Yes | Joins on its received date + hold; the payout is paid outside Stripe, or the line is moved so the rest goes by Stripe |
| Many lots, many buyers | Yes | Yes | Yes | One transfer per sale; one problem lot is moved to the next payout |
| No Stripe account, restricted, things due | Disabled with reason | Not offered or skipped | Yes | Decision 6 |
| LAX Stripe balance short for an approved adjustment | Refused with copy, retry | Sent to a person | Yes for the remainder | Decision 2 |
| Transfer refused or outcome unknown | Retry unsent / reconcile | Run reports it | Yes for the unsent amount after the Stripe check | Decision 2 |
| Seller's bank returns a Stripe payout | Seller and finance told | Same | n/a | Decision 11 |
| Refund or dispute before payout | Line held automatically; returns when the dispute closes or the refund completes | Same | Same | Decision 1 |
| Dispute or refund after pressing pay or after an outside-Stripe approval | The send job holds that line and Books gets a credit for it | n/a | The approved payout is frozen; the new line waits for the next payout | Decisions 1, 2, 3 |
| Undo a hand payment on a part-sent payout | n/a | n/a | Back to `failed` with the unsent remainder; Stripe transfers untouched | Decision 3 |
| Refund or dispute after payout | Netted on the next payout | Same | Same | Decision 5 |
| Withdrawn or cancelled after payment | Through the buyer refund | Same | Same | Decision 5 |
| Commission or seller terms corrected after a line joined | Adjustment line; the joined line never changes | Same (sent to a person) | Same | Decision 12, locked figures |
| Partial payout | Move lines to the next payout | Same | Same | Decision 1 |
| Hold and pay-by | Per method, stored pay-by, alert before it is missed | Same | Same | Decision 1 |
| Double pay | Lock, outbox, per-line lookup, sweeper, one-open-payout index | Same | Same | Decisions 1, 2, 3, 11 |
| Two staff press at once | "Already being paid by {name}" | n/a | "Already recorded as paid by {name}" | Decisions 2, 3 |
| Undo a hand payment | n/a | n/a | Lines go into the current open payout | Decision 3 |
| Mode or switch changed while money is moving | Refused until it finishes | Re-read under each payout's lock | Refused until it finishes | Decision 4 |
| Large payment or large batch | Second approver | Sent to a person | Approval before recording | Decision 9 |
| Extra payment to the seller (positive adjustment) | Approved by a second person | Sent to a person | Approved by a second person | Decision 9 |
| Seller views and emails | "Sent to your Stripe account" | Same | "Paid by bank transfer" | Decision 7 |
| Books | Bill at freeze, payment from Stripe clearing | Same | Payment from the chosen bank account | Decision 10 |

## Decision 12. Migration, rollout, tests and PRs

**Locked figures.** A line's commission, VAT and net are copied from the signed agreement's snapshot when it joins and never change after. A correction to the seller terms after that goes on the open payout as an adjustment line ("Commission corrected on lot 112"), so the paid history and the statement stay true.

**Migration and backfill** (one migration plus a reviewed script with a dry-run report):
1. Create `payout_disbursement`, the approvals table, the seller payout preference table, `payout_line.pay_by` and the held-line fields (`held_at`, `held_reason`, `held_legal_entity_id`; `payout_id` becomes nullable) with the held-or-on-a-payout check and the two partial unique indexes for held rows (decision 1); add `paid_method` (`stripe`, `outside_stripe`, `none`) and the outside-Stripe fields to `payout`; add `sending` and `void` to the status check; add the new finance setting keys (automatic off, With Stripe, £10,000.00 thresholds, £5,000.00 cap, 30 days, 10 business days; holds left unset).
2. Every payout with a Stripe transfer ID gets one `stripe` disbursement for its net (legacy, not line-linked).
3. Paid payouts with a net of zero and no transfer get `paid_method = none`.
4. Paid payouts whose recorded transfer ID is not a Stripe transfer ID become `outside_stripe` with method Other and the text as reference, and are listed for finance to confirm.
5. Every `scheduled` payout already has a Books bill raised when it was created. All of those bills are voided, because the bill is now raised once, at freeze. Sellers with more than one `scheduled` payout and no transfer attempt: lines move onto the oldest, under the settlement lock, and the emptied payouts are closed as `void`. The dry-run report lists every line move, every new net, every payout closed and every Books bill it will void.
6. After step 5, the one-open-payout index is created.
7. `clawback_pending` payouts stay as they are and appear under Needs attention.
8. Statements issued before this change are brought under the same storage and access rules as new ones.

The backfill runs with the settlement and payout jobs switched off (`DISABLE_PAYOUT_SETTLEMENT`) and is rehearsed on a copy of the database first, comparing the dry-run report with the result.

**Rollout.** Every PR goes to main and the test site first. The scheduled run stays off until the new run replaces it. Until the full Pay with Stripe ships, the first-PR "Send now" pays single-sale payouts under the four-eyes threshold, and anything else is paid by bank transfer and recorded once the sheet ships.

**Release gate.** From PR 7, a site prepares no payouts while the holds or the settlement start are unset, so no seller there could be paid. PR 7 therefore does not reach the live site until items 1 and 4 of the section on outside answers are answered and their values are set on that site.

**Test plan.**
- **Domain** (unit): joining rules (per-method hold, dispute, held terms); pay-by on the working calendar across 25 Dec, 28 Dec and 1 Jan; readiness rules; per-line allocation (negative lines, charge caps, half-up pence, zero lines); a no-charge line makes the payout outside-Stripe only; approved adjustments are the only unsourced transfer; state machine transitions; double-pay guard; netting order; partial reversal sums; held lines keep their pay-by; held lines are in no payout total.
- **Persistence** (integration, CI database): lock order for preparation, refund line, pay and mark paid racing on one payout; idempotent disbursement creation; the one-open-payout index; undo while a newer open payout exists (lines move into it); undo of a hand payment on a part-sent payout (it returns to `failed` with the unsent remainder, and no line with a created transfer moves); held lines returning on dispute close and refund completion; a repeated webhook on a held line adds nothing; a line can't be both held and on a payout; recording after an approval lapses with unchanged figures; an approved outside-Stripe payout refusing new and moved lines; backfill dry-run on a seeded copy, including bill voids.
- **Stripe** (test mode, scripted): source-charge limit check; multi-sale payout; part-refunded first sale; refused line then retry; lost response then reconcile; `balance_insufficient` on the adjustment transfer; partial reversal then second reversal; connected account `payout.failed`.
- **API:** capability and step-up on every route; second-approver rule (requester ≠ approver); adjuster ≠ approver; batch total threshold; outside-Stripe approval before recording; figures-changed and "already being paid" refusals; mode switch refused while sending; automatic run re-reading switches mid-run; internal endpoint refusal; rate limits; stuck-`sending` sweeper.
- **UI:** every state in 8.1–8.4 at 1440 and 375, light and dark, axe clean, matched against the drawn screens.
- **End to end on test:** buyer pays by card → hold passes → pay with Stripe → seller email and statement → Books payment; an invoice above the online limit paid by recorded bank transfer → payout outside-Stripe only → approval → marked paid → seller email → Books payment from the bank account; refund after payout → next payout reduced; automatic run with one guard-rail case.

**PR breakdown** (small; "IR" = needs an independent review before merge). PRs 1–17 can start now; 18–20 wait for an outside answer.

| PR | Scope | After | Parallel with | IR |
|---|---|---|---|---|
| 1 | Staff inbox: the Capture and Refund actions on a payment held for manual review use the same release and refund paths as the payment page | — | 2, 3, 4 | Yes |
| 2 | "Send now" on the payout page for single-sale payouts paid by card, on the existing single-transfer path (confirm with amount, seller and destination, step-up). Refused at or above the four-eyes threshold (pay those by hand for now) and refused by the existing outside-Stripe guard | — | 1, 3, 4 | Yes |
| 3 | Hardening: internal endpoint refuses when off; refused run not healthy; settlement page copy | — | 1, 2, 4 | Yes |
| 4 | Domain: readiness, per-method clearing and pay-by, state machine, per-line allocation, double-pay guard (pure, fully tested) | — | 1, 2, 3 | Yes |
| 5 | Migration + backfill script: disbursements, statuses, `paid_method` incl. `none`, approvals, preferences, settings, pay-by, `void`, statement storage and access rules | 4 | — | Yes |
| 6 | Books: a new payout no longer raises a bill when created; the bill is raised on any exit from `scheduled` (Send now, Retry, Mark paid today; `sending` and the outside-Stripe record later), only when the payout has no bill yet. Payouts already scheduled keep their creation bill, and leaving `scheduled` raises nothing more for them | 5 | 9 | Yes |
| 7 | One open payout per seller; netting; hourly preparation; recorded bank transfers join; held lines, Move to next payout and Move back; backfill run (rehearsed on a database copy; it voids the creation bills of payouts still scheduled at that moment, which PR 6 left in place) and the one-open-payout index | 6 | 9 | Yes |
| 8 | Send now rerouted through the new send service (it becomes the payout page's Pay with Stripe in PR 11); per-line Stripe transfers with the outside-Stripe guard, approved adjustment transfer, partial success, retry, outbox send + stuck-sending sweeper, reconcile unknown outcomes; webhook by disbursement; connected account `payout.failed` | 7 + Stripe test-mode check | — | Yes |
| 9 | Partial reversals per reversal ID; recovery by reversal or money received | 5 | 6, 7 | Yes |
| 10 | API: pay (single, batch job with total threshold), mark paid outside Stripe, approvals (payment, outside Stripe, batch, adjustment), correct, undo, mode-change guards, rate limits; retire free-text mark paid | 8 | — | Yes (security) |
| 11 | Staff: payouts list views and pay-by column, payout page, pay dialogs, batch bar, move to next payout | 10 | 13, 14 | — |
| 12 | Staff: paid-outside-Stripe sheet, proof upload with scanning, correct/undo, approval screens | 11 | 13 | — |
| 13 | Books: payments per money movement, bank account mapping, reconciliation report | 10 | 11, 12 | Yes |
| 14 | Seller: statuses, emails (paid outside Stripe, correction, bank returned), statement issued at paid and served privately, organisation members | 10 | 11, 12 | Yes (security) |
| 15 | Settings page and seller payout preference card | 11 | 13 | — |
| 16 | Automatic by choice: switches, schedule, guard-rails, notices, run limited to chosen payouts, switches re-read under lock | 10, 15 | — | Yes |
| 17 | Alerts (ops inbox copied), metrics, runbooks | 16 | — | — |
| 18 | **Waits:** write-off action and its Books entry | 9, 13 | — | Yes |
| 19 | **Waits:** corrected statement after a change (new version, or credit or debit note) | 14 | — | Yes |
| 20 | **Waits:** dates shown to sellers (pay-by or expected date) and any seller terms wording | 14, 16 | — | — |

The hold lengths, the settlement start, the proof rule and the accounts sellers may be paid from are settings, so no PR waits for them. Payouts can only be prepared on a site once the holds and the settlement start are set, and hand payments recorded once a "Paid from" account is allowed.

## Needs the owner, the lawyer or the accountant

Everything else in this design is decided. These answers are still needed. Each is a setting or sits in a late PR, so the rest of the build can start now.

1. **How long each payment method is held before a sale can join a payout.** Decides: the owner and the lawyer, together with item 4.
   - Options: (a) card N days, bank transfer 0 once received; (b) one hold for every method; (c) no hold, relying on Move to next payout when a dispute arrives.
   - Recommendation: (a). A card payment can be disputed for months; a received bank transfer has cleared. How much a card hold delays the seller depends on item 4: if the settlement period starts on the payment date, the hold is inside the 10 business days; if it starts when the hold ends, the hold comes before them.
   - Blocked until then: setting the hold values, so payouts can be prepared on a live site. PR 7 is built and tested but does not reach the live site until then.
2. **Proof for payments outside Stripe.** Decides: the accountant.
   - Options: (a) required at or above the four-eyes threshold, optional below; (b) always required; (c) optional, strongly suggested.
   - Recommendation: (a). It ships as the default setting, the stricter of the two common choices; the accountant confirms it or changes the setting.
   - Blocked until then: nothing.
3. **Which Books account a write-off posts to.** Decides: the accountant.
   - Already decided: only an Administrator writes off, never the person who paid that payout.
   - Options: the account the accountant names for seller balances written off.
   - Blocked until then: PR 18. Until it ships, money owed is recovered by reversal or by money received.
4. **The settlement timing promise to sellers.** Decides: the lawyer and the owner, together with item 1.
   - Options: (a) keep clause 30 as written ("within 10 business days after full cleared buyer payment") and decide which date it runs from: the day the buyer paid or the day that payment method's hold ends; (b) change the period or the wording; (c) also show sellers the pay-by date on their payout page.
   - Recommendation: (a), running from the day the hold ends, with each hold short, plus (c). Staff screens and alerts work to whichever start date is set.
   - Blocked until then: setting the settlement start, so payouts can be prepared on a live site (PR 7 does not reach the live site until then), and PR 20 (dates shown to sellers and any terms wording).
5. **The corrected statement after a paid payout changes.** Decides: the accountant.
   - Applies to any change after a statement was issued: a Stripe reversal, a correction of a payment outside Stripe, or an undone payment.
   - Options: (a) issue a new version of the statement that replaces the old one; (b) keep the original and issue a credit or debit note, if the statement serves as the VAT invoice for commission.
   - Recommendation: (b) if the statement is the VAT invoice for commission, otherwise (a). Every statement is already stored as its own numbered document, so either works.
   - Blocked until then: PR 19.
6. **Which LAX bank accounts may pay sellers outside Stripe.** Decides: the accountant.
   - Options: (a) only the LAX operating (current) account; (b) any LAX bank account mapped in Books; (c) a named list that may include a client money account.
   - Recommendation: (a), unless the accountant names others. Paying sellers from a client money account has accounting and regulatory weight, so it is never assumed.
   - Blocked until then: recording payments outside Stripe on a site. "Paid from" is a setting with no default, and the sheet can't be submitted until at least one account is allowed. No PR waits.

## Not covered here

- Shop and lax.art artist payouts (they have their own ledger and screen).
- Changing the checkout charge model.
- VAT on buyer's premium and other VAT questions waiting on the accountant.
