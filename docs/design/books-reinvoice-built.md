# Re-invoice after a credit note: what is built

This builds rule 2 of `buyer-default-and-refunds.md`. That document is unchanged: it is the approved design, and this one
only records how it was built and where the build stops.

## What staff do

Finance (write access, a recent sign-in and an `Idempotency-Key`) presses **Re-invoice** on the lot's
Buyer default card, or opens it from the closed-payment work item (the "Re-invoice" entry in its
menu, shown when a buyer default cancelled that payment). It takes the sale up again for the same
buyer, copies the credited invoice's lines to one new invoice that follows it
(`bid_invoice.follows_invoice_id`, unique), sets the lot's price from the copied hammer line and its
end time as a re-award does, and writes `invoice.raised` and `invoice.reinvoiced`.

Only the invoice the lot's **latest** buyer default cancelled can be re-invoiced. The payment it was
made with must be cancelled and its seller terms must still exist; otherwise the action is refused
with the reason. One other status is accepted: a payment that finance's refund of the blocked
capture moved from cancelled to refunded (see "Money refunded before the re-invoice: the
blocked-capture refund"), once no money for it is still open. A refunded payment with no
`blocked_capture` refund on record, such as one that held a sale's money, is never followed, and
neither is one whose blocked-capture refund was reversed (see below). The Re-invoice card and the
action read this through one function (`paymentRefusalOf`, exposed on the view as
`paymentRefusal`), so the card never says Available for a payment the action refuses with
`payment_not_cancelled`.

The status read (`GET /admin/invoices/:id/reinvoice`) takes lot read, because the lot page asks for
it on every view and the Buyer default card must show a finished re-invoice to everyone who can open
the lot. What comes back depends on the caller. Finance access (`REINVOICE_ACCESS`) gets the whole
answer, with `canAct: true`: the buyer's account, the amounts that arrived and the reason in words.
Anyone else gets the reduced answer from the service (`BidReinvoiceService.status`), with
`canAct: false`: the state (`available`, `not_available` or `done`), the invoice id, and for `done`
the new invoice's id and number. No buyer name, no money, no reason text, no refusal code. The
validators' schema reads the reduced answer as its own shape and drops anything else in it. The
card shows the reduced `available` and `not_available` as "You need finance access to raise a new
invoice", and `done` as the new invoice's number (the Claimable row is dropped once it is done, for
everyone). Raising the invoice (`POST`) still needs finance access, a recent sign-in and an
`Idempotency-Key`.

## Money the buyer paid after the default

A card or bank transfer taken on the cancelled payment is kept as unapplied money
(`invoice_cancelled`, opened by the payment webhook) and shows as the closed-payment work item. Rule
2 says that money is applied to the new invoice, so the action does that in the same transaction:

1. `planReinvoiceAfterCreditNote` is asked about the money (same payer, credited in full, no
   follow-up yet) and must answer `raise_new_invoice`.
2. The new invoice's payment is captured from that PaymentIntent and charge through the normal
   capture (`PaymentCaptureService.captureInTransaction`). That writes the one `payment.captured`
   (the books and the seller's payout follow from it, for the new payment only; the cancelled one
   never captured), closes the unapplied-money task, and runs the receipt and fulfilment steps after
   the commit.
3. Nothing is left to charge: the new invoice is paid and no pending payment exists.

A recorded bank transfer arrives the same way (a PaymentIntent on the payment's checkout); finance's
"record bank transfer" action only works on a payment held for review, never on a cancelled one.

Refused, with the reason shown on the card, and left as they are for a refund (rule 3):

- more than the invoice (`late_money_overpaid`: rule 2 leaves it for a refund);
- only part of the invoice (`late_money_part_paid`: the rule would apply it, but this capture
  records whole payments only);
- more than one payment for the cancelled invoice, a Pay several payment, money recorded without a
  usable intent or charge, money already on the cancelled payment, or a payment already in the
  books against the cancelled invoice. Releasing a parked Books payment against a different invoice
  is not supported (a parked `invoice_cancelled` payment must come out exactly as stored).
- money of the wrong amount: the webhook checks the amount before the status, so late money of
  another amount is kept as `amount_mismatch`; it is read the same way and refused as overpaid or
  part paid;
- money with no charge id recorded (`late_money_no_charge`): the capture would have to ask Stripe
  for it inside the locked transaction, which is never done;
- money on hold, or of an account that cannot take payments (`late_money_held`,
  `late_money_account_blocked`, see below);
- money refunded, in part, in whole or still pending (`late_money_refund_pending`,
  `late_money_part_refunded`, `late_money_refunded`, see below), and money still open for a payment
  that was refunded (`late_money_refund_open`).

Persistence returns these as codes only (`ReinvoiceStoredRefusalCode`). The one code to sentence map
is `REINVOICE_STORED_REFUSAL_COPY` in `@auction/accounting-domain` (`reinvoiceRefusalMessage`);
the service, the card read and the action all take their words from it, so a sentence is written
once. The reader, the repository and the card therefore never disagree. The repository is given
its readers (`IReinvoiceReaders`: the unapplied-money reader and the accounting-document reader,
built by `drizzleReinvoiceReaders` at the composition root) instead of making them.

The reasons the action reads are one list, `UNAPPLIED_MONEY_LATE_AFTER_CANCEL` in
`@auction/domain` (`invoice_cancelled` and `amount_mismatch`). The list a capture closes tasks by
(`UNAPPLIED_MONEY_CLOSED_BY_CAPTURE`) is built from it, so money the action applies always closes
its task.

`amount_mismatch` therefore closes the way the other late-money reason does: by a capture of the
same intent or charge, by a full refund, and by settlement. `UnappliedMoneyHandlingService` builds
its `CLOSED_BY_SETTLEMENT` set from `UNAPPLIED_MONEY_CLOSED_BY_CAPTURE`, so finance **cannot close
an `amount_mismatch` task by hand while its payment is pending or cancelled**; they refund the
money (which closes it), apply it (a capture closes it), or mark it handled once the invoice is
captured or refunded. This is deliberate and is not wrong for `amount_mismatch`: the money is still
the buyer's money taken for an invoice that is unpaid, and marking it handled would leave the
buyer's money taken and the seller unpaid, which is the reason the guard exists for the other
invoice money. A unit test pins it (`unapplied-money-handling.service.test.ts`).

### Money on hold

No way of capturing may skip the capture gate. `BidReinvoiceService` is given the same
`IPaymentCaptureGate` the webhook and the staff paths use (`captureBlockForPayment`). When late
money is present and the payer (the cancelled payment's buyer and account) cannot be captured from,
the action refuses, in one of two sets of words:

- an AML hold or sanctions block (`late_money_held`): "This money is on hold. Clear the hold before
  re-invoicing.";
- a closed, under-review or unverified account (`late_money_account_blocked`): "This buyer's
  account cannot take payments. Refund the money from the payments page."

The card read asks the gate too, so staff see it before pressing. The action asks again inside the
repository (`lateMoneyBlock`, answering `hold`, `account` or nothing), after the lot, invoice,
payment and task locks are held and before anything is written, so a hold placed in between is seen.
The gate fails closed: a gate that cannot answer throws, the transaction rolls back and nothing is
raised. With no late money the gate is not asked.

### Money refunded before the re-invoice

A part refund leaves the unapplied-money task open with its full amount, and a full refund that is
still pending (Stripe has not reported it succeeded) closes nothing either. Applying the task's
amount would then record money as paid that already went back. `UnappliedMoneyRefundHandler`
therefore writes a `payment.unapplied_money_refund_seen` event under every open task's key whenever
it handles a refund of an unapplied charge, in part, pending or in full, in the same transaction as
the event claim and under the same locks. The event carries what Stripe lists for the charge:
`refundedPence` (succeeded refunds) and `unsettledPence` (pending or requiring action). The tasks
it marks are read again under the locks (`listOpen({ chargeId }, tx)`), not taken from the list read
before them, so a task opened or closed while it waited is marked or left alone correctly. The lock
order is global (lot, invoice, payments sorted, then task keys sorted), so the handler collects the
whole set first and locks it in that order, never one lock at a time as tasks turn up. If the read
under the locks finds a task whose key or payment it does not hold, it writes nothing, ends the
transaction and locks the whole, larger set again in order (once); a set still changing fails the
webhook, which Stripe retries, with nothing claimed. The marker is a domain event beside the task's own: no table.

The re-invoice reads the **latest** marker (`IUnappliedMoneyReader.latestRefundSeen`, under the held
key lock) and `unappliedRefundStanding` in `@auction/domain` turns it into one of four standings:

| Standing | Code | Words |
| --- | --- | --- |
| a refund is pending | `late_money_refund_pending` | "A refund of this money is still pending. Wait until the refund has gone through." |
| the whole amount was refunded | `late_money_refunded` | "This money was refunded. Re-invoice once the refund is recorded." |
| part was refunded, none pending | `late_money_part_refunded` | "Some of this money was refunded. Refund the rest from the payments page, then re-invoice." |
| nothing back, nothing pending | none | the money is applied |

"Refund the rest" is said only for a part refund that has gone through. A refund that later failed
(`charge.refund.updated` with nothing counted) writes a marker with nothing back and nothing
pending, and the latest marker wins, so it blocks nothing.

Two cases have no marker to read, so the action also asks Stripe, before the repository's
transaction (Stripe is never called inside a database transaction): `BidReinvoiceService` reads the
charge's refunds (`listChargeRefunds` for the late money's charge) and refuses on any pending or
succeeded refund with the same standing. That covers a `charge.refunded` handled before the
`payment_intent.succeeded` that opens the task (it found no task, so wrote no marker) and a refund
Stripe lists whose webhook has not been handled. The card read does not call Stripe on every lot
view; it reads the markers, and the action's own read is the final word. As well, when the payment
webhook records the task for money that may end up unapplied, it reads the charge's refunds.
Whether the money ends up unapplied is only known under the invoice lock (two checkouts paid at
once both see the invoice payable before it), so the refunds are read for every payment with a
charge, once, before the transaction and never inside it; a failed read fails the webhook before
the event is claimed, so Stripe retries and nothing is recorded. The charge's `amount_refunded` is
never used: it includes refunds still pending, which can yet fail. The refunds go through
`chargeRefundTotals`, as the refund handler and the re-invoice do, and `UnappliedMoneyRecorder.record`
gets `{countedPence, unsettledPence}`. It acts in the same transaction as the task: a refund that
went through for the whole money closes the task at once as refunded (the normal
`payment.unapplied_money_resolved` event, `via: charge_refunded`); anything else (a part refund, or
a refund still pending) leaves it open with the marker, carrying both figures. A pending whole
refund that later fails therefore leaves the task open, and the refund handler's event for it
keeps it visible; one that succeeds is closed by the refund handler.

Either order of the re-invoice and a refund webhook is covered: the webhook first (the re-invoice
refuses), or the re-invoice holding its locks while the webhook waits (the money is applied first;
the webhook then finds the charge on a paid invoice and steps aside to the invoice's refund path,
writing no marker).

### Money refunded before the re-invoice: the blocked-capture refund

The card tells finance to "Refund it from the payments page". That refund
(`refundBlockedCapture`) moves the cancelled payment to `refunded`
(`applyRefundedFromCancelledInTransaction`) and records a `payment_refund` row with source
`blocked_capture` in the same transaction. The re-invoice accepts a refunded payment only when that
row exists (not a guess from the payment's events), and every other status except cancelled is
still refused (`payment_not_cancelled`). The row counts net of reversals: the sum of the payment's
`blocked_capture` and `refund_reversal` rows (reversals are negative pence) must be above zero, so a
blocked-capture refund that failed or was reversed returned nothing and does not count. A refunded payment still reads the late money: while any
open late-after-cancel task exists for it, the re-invoice refuses with `late_money_refund_open`
("The payment was refunded, but money for it is still open. Wait until the refund has gone through,
then refund any other payment from the payments page."). That covers a refund whose `charge.refunded`
has not closed the task yet, a refund that failed, and a buyer who paid twice (charges A and B):
refunding A closes only A's task, so B keeps the sale closed until it is refunded too. Once the
`charge.refunded` webhook has closed every task, the re-invoice goes through with nothing applied,
and the webhook never touches the new invoice.

After a re-invoice that applied late money, the charge belongs to the new payment: the "Payment
taken on a closed payment" inbox item is dropped, and a `charge.refunded` for that charge is
matched to the payment that holds the charge, not to the cancelled one named in the charge's
metadata.

The money counts as applied by one rule only: **another payment row holds the blocked charge**. A
follow-up invoice alone does not make it applied (a re-invoice that applied no money leaves the item
in the inbox, and the closed payment can still be reinstated or refunded).

Refunding the money from the closed payment therefore runs as: lock the closed payment, check the
rule, release, call Stripe, lock the payment again, check the rule again, and only then record the
refund on the closed payment. The check is made on the charge that is actually refunded
(`blocked.stripeChargeId`, else the payment's own). If the first check finds the money applied, the
action is refused (409, "This money now pays the new invoice. Check that the refund shows on that
invoice."). If a re-invoice applied the money while Stripe was being called, nothing is recorded on
the closed payment: the case is counted, logged (`blocked_capture_refund_after_reinvoice`) and sent
to the error reporter, and the 409 tells finance to check that the refund shows on the new invoice.
The refund itself reaches the new payment, with the seller's clawback, through the
`charge.refunded` webhook; that arrives later, so the screen cannot promise it.

The webhook takes the same locks. `UnappliedMoneyRefundHandler` used to read "is this charge an
invoice's" and "was it ever unapplied" with no lock, so a `charge.refunded` that arrived while a
re-invoice was still open (new payment not yet committed) claimed the event as a refund of
unapplied money, and the refund was then recorded nowhere. Now, in its transaction, it takes the
lock order the re-invoice uses (lot, invoice, payments, then the task keys): the distinct payments
the open tasks were taken on, sorted, as one lock each, then the task keys, sorted (the re-invoice
sorts its payments and keys the same way, so two tasks on one charge cannot deadlock), asks again
whether the charge pays an invoice, reads the tasks again (relocking the whole set in order when one
turned up that it does not hold, as above), and only then claims the event. (It asks "is this charge an invoice's" twice on purpose: once as a fast
path before any lock, and again under the locks, where the answer is final.) The recorder's own
reads (`resolveRefundedCharge`, `resolveApplied`) run in the handler's transaction, under those
locks. If the re-invoice committed first, the charge now pays the new invoice,
the handler steps aside, and the single-invoice refund path records the refund and the seller
clawback on the new payment. Both sides take the locks in the same order, so neither waits on the
other for the lock it holds.

## What the buyer is told

LAX has no notice that says "the sale is back on". The one existing buyer email for a raised
invoice is the "Your invoice" email the worker sends once Books has issued the invoice **live**
(never in a rehearsal or the test organisation). Nothing new is sent from the action: the dialog
tells staff to contact the buyer themselves, and says so in both cases (already paid, or still to
pay).

## What the buyer sees

The purchase page resolves to the new invoice and lists the cancelled one once, under it, as
replaced and credited, with its credit note (integration test:
`bid-reinvoice-late-money.integration.test.ts`).

## States

The Buyer default card's Re-invoice row, from the fixture page at `/dev/reinvoice` (same gate as the
other dev pages; `?only=<id>`; `scripts/real-page-shots.mjs` shoots each). The states, and what staff
read:

| Scenario id | State | What is shown |
| --- | --- | --- |
| `available`, `confirm`, `confirm-paid`, `saving`, `error` | available (finance) | the Re-invoice button, and its dialog (nothing paid yet, or the buyer's payment is applied), busy, or refused |
| `not-available` | not available | the reason the API gave (here, the credit note is not issued yet) |
| `money-on-hold` | not available | "This money is on hold. Clear the hold before re-invoicing." |
| `account-cannot-pay` | not available | "This buyer's account cannot take payments. Refund the money from the payments page." |
| `money-refund-pending` | not available | "A refund of this money is still pending. Wait until the refund has gone through." |
| `money-part-refunded` | not available | "Some of this money was refunded. Refund the rest from the payments page, then re-invoice." |
| `money-refunded` | not available | "This money was refunded. Re-invoice once the refund is recorded." |
| `no-permission` | the reduced read, available or not available | "You need finance access to raise a new invoice." |
| `done` | done (finance) | "A new invoice has been raised for this sale." and the invoice number |
| `done-no-permission` | the reduced read, done | the same words and number, without finance access |

The audit log names the marker "Refund of unapplied money reported".

## Tests

Targeted files only; integration tests need a local Postgres 16 with the migrations and the
application roles (`db:roles`) applied. See the pull request for the figures of the last run.

- persistence (integration): `drizzle-bid-reinvoice.integration.test.ts` (refund standings,
  a failed refund, a refunded payment with open money, two charges, a reversed blocked-capture
  refund, the card and the action agreeing on the payment, the injected readers),
  `drizzle-unapplied-money.reader.integration.test.ts` (the latest marker).
- api: `bid-reinvoice-late-money.integration.test.ts` (through the real webhook and refund handlers:
  hold and closed account, pending, part and failed refunds, a refund Stripe lists with no marker,
  a charge that shows a refund when its task opens, the blocked-capture refund in the order a real
  one runs, and a buyer who paid twice), `bid-reinvoice.service.test.ts` (the full and reduced
  answers, the Stripe read), `reoffers.routes.test.ts` (the status read for each role),
  `unapplied-money.recorder.test.ts`, `unapplied-money-handling.service.test.ts`,
  `unapplied-money-refunds.integration.test.ts` (a whole, part or pending refund before the task opens, and
  after), `payment-intent-succeeded.handler.test.ts` (the refunds listed outside the transaction, a failed read before the claim, the status race),
  `unapplied-money-refund.handler.test.ts` (the lock order and the single retry).
- web: `reinvoice.vm.test.ts`, `reinvoice-action.test.tsx`, `admin-reoffers.server.test.ts` (a
  normal read, full or reduced, logs no error).
