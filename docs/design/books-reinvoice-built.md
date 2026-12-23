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
capture moved from cancelled to refunded (see "Money refunded before the re-invoice"). A refunded
payment that ever captured (it has a `payment.captured` event) is never followed.

The status read (`GET /admin/invoices/:id/reinvoice`) names the buyer's account and the amounts that
arrived, so it takes the same finance access as the action (`REINVOICE_ACCESS`), not lot read.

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
- money on hold (`late_money_held`, see below);
- money refunded in part or pending (`late_money_refunded`, see below).

The reasons the action reads are one list, `UNAPPLIED_MONEY_LATE_AFTER_CANCEL` in
`@auction/domain` (`invoice_cancelled` and `amount_mismatch`). The list a capture closes tasks by
(`UNAPPLIED_MONEY_CLOSED_BY_CAPTURE`) is built from it, so money the action applies always closes
its task. One consequence: a finance user can no longer mark an `amount_mismatch` task handled by
hand while its invoice is unpaid; they refund or capture first, as for the other invoice money.

### Money on hold

No way of capturing may skip the capture gate. `BidReinvoiceService` is given the same
`IPaymentCaptureGate` the webhook and the staff paths use (`captureBlockForPayment`). When late
money is present and the payer (the cancelled payment's buyer and account) is on an AML hold,
sanctions block, or has a closed or unverified account, the action refuses with `late_money_held`
and the card says: "This money is on hold. Clear the hold before re-invoicing." The card read asks
the gate too, so staff see it before pressing. The action asks again inside the repository,
after the lot, invoice, payment and task locks are held and before anything is written, so a hold
placed in between is seen. The gate fails closed: a gate that cannot answer throws, the transaction
rolls back and nothing is raised. With no late money the gate is not asked.

### Money refunded before the re-invoice

A part refund leaves the unapplied-money task open with its full amount, and a full refund that is
still pending (Stripe has not reported it succeeded) closes nothing either. Applying the task's
amount would then record money as paid that already went back. `UnappliedMoneyRefundHandler`
therefore writes a `payment.unapplied_money_refund_seen` event (the key, the charge and the pence
counted so far) under every open task's key whenever it handles a refund of an unapplied charge, in
part, pending or in full, in the same transaction as the event claim and under the same locks. No
new table or migration: the marker is a domain event beside the task's own. The re-invoice reads it
(`IUnappliedMoneyReader.hasRefundSeen`, under the held key lock) and refuses with
`late_money_refunded`: "Some of this money was refunded. Refund the rest from the payments page, then
re-invoice." A refund that is later reported failed leaves the marker, so the sale is refused until
finance closes the task; that is the safe side.

Either order is covered: the webhook first (the re-invoice refuses), or the re-invoice holding its
locks while the webhook waits (the money is applied first; the webhook then finds the charge on a
paid invoice and steps aside to the invoice's refund path, writing no marker).

### Money refunded before the re-invoice: the blocked-capture refund

The card tells finance to "Refund it from the payments page". That refund
(`refundBlockedCapture`) moves the cancelled payment to `refunded`
(`applyRefundedFromCancelledInTransaction`). The re-invoice accepts that status: the money is back
with the buyer, nothing is applied, and the buyer pays the new invoice. Every other status except
cancelled is still refused (`payment_not_cancelled`). The `charge.refunded` webhook that follows
closes the finance task and never touches the new invoice.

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
sorts its payments and keys the same way, so two tasks on one charge cannot deadlock), asks again whether the charge pays an invoice, and
only then claims the event. (It asks "is this charge an invoice's" twice on purpose: once as a fast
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
