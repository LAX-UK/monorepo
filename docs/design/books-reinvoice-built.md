# Re-invoice after a credit note: what is built

Plan PR 7 of `books-go-live-and-xero-removal.md` (row 7, D5) builds rule 2 of
`buyer-default-and-refunds.md`. That document is unchanged: it is the approved design, and this one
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
with the reason.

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
  for it inside the locked transaction, which is never done.

After a re-invoice that applied late money, the charge belongs to the new payment: the "Payment
taken on a closed payment" inbox item is dropped (the invoice has a follow-up, or another payment
holds the charge), staff cannot refund it from there (409, "This money now pays the new invoice.
Refund it from that invoice."), and a `charge.refunded` for that charge is matched to the payment
that holds the charge, not to the cancelled one named in the charge's metadata.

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
