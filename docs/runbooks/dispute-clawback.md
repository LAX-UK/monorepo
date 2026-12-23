# Dispute Clawback Manual Reconciliation

Use this runbook when a Stripe dispute is lost after the seller payout has
already been paid. Stripe cannot create a negative Connect transfer, so the
platform must recover funds manually.

## Trigger

Every Stripe dispute on a Bid charge is recorded as a dispute case. When the charge paid one
invoice, `charge.dispute.funds_withdrawn` claws back that seller's net share (the house bears its fee).
When it paid several invoices, or none, the case waits in "needs allocation" and no payout moves
until finance allocates it; each allocation line then claws back that seller's net share.
`charge.dispute.funds_reinstated`, or `charge.dispute.closed` with **`status=won`**, reverses each
line once. A loss creates no further line. If there is no open seller payout, the system creates
an adjustment-only payout with a negative net. It stays `scheduled`, so later lines for the seller
can still net it. At the end of the next payout run, one still negative is marked
`clawback_pending` and `payout.clawback_required` is emitted; the Payouts list counts it under
"payouts need funds recovered".

## Triage

1. Open `/admin/payouts?status=clawback_pending`.
2. Confirm the payout net amount, seller legal entity, linked dispute event, and
   payment/lot context.
3. Record the case in the incident tracker with the payout id and Stripe dispute
   id.

## Recovery Options

Choose one option with finance/legal approval:

1. **Reverse part of the original Stripe transfer** (up to what the seller owes and what the
   transfer has left) if the connected account balance can cover the reversal. Each reversal is
   recorded once, by its Stripe reversal ID, and clears what the seller owes on their open payout.
   Do not also use the Reverse action on that payout: it is refused once a reversal is recorded.
   A reversal Stripe makes that clears nothing owed (the debt sits on a `clawback_pending` payout,
   or the seller owes less) is held on no payout and raised to finance, who decide whether it goes
   back to the seller.
2. **Next-period offset** if the seller has future sales. Add/retain the
   negative payout so future positive settlement is reduced before transfer.
3. **Direct repayment** if no Stripe reversal or future offset is available.
   Invoice the seller and reconcile manually in Xero.

## Close-Out

1. Add an admin note to the payout or linked incident describing the selected
   recovery path.
2. Once funds are recovered or written off, manually reverse or resolve the
   payout according to finance policy.
3. Notify the seller finance contact of the outcome and retain Stripe/Xero
   references for audit.

## How recovered money is recorded

What a seller owes sits as a negative balance on their one open payout, and new sales join that
payout, so the next payment is reduced by it. Two things clear it earlier, each as a positive
`reversal` line on the same payout:

- **Part of a paid Stripe transfer taken back.** Each Stripe reversal is recorded once, by its
  Stripe reversal ID, with its own amount, however many times or in whatever order Stripe reports
  it. The transfer's reversed total is the sum of its reversals. The payout stays `paid` and shows
  as partly reversed; it becomes `reversed` only when every one of its transfers is reversed in full.
- **Money received from the seller.** Staff record the date, the method and a reference (each
  reference once per seller), for no more than the seller owes.

Both are refused while the open payout is being paid; a reversal Stripe makes in that time is
recorded at once and its credit waits for the seller's next payout. Writing a balance off is not
part of this.

A payout already in `clawback_pending` (a negative payout the single-transfer path moved out of
`scheduled`) is not a balance on the open payout, so neither route above clears it: recovering it
stays as described under Recovery Options until per-line sending replaces that path.

Checking a recovery: the `payout.disbursement_reversed` and `payout.recovery_recorded` events on the
payout's history give the amount and what was left owed; the transfer's reversal ID, or the
reference staff entered for money received, is on the reversal or recovery record.
