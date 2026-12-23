# Refund to source, two-person bank refunds: what is built

This builds rule 3 of `buyer-default-and-refunds.md` (decision D5). That document is unchanged; this one
records how it was built and where the build stops.

## Stripe bank-transfer refunds

`StripePaymentGateway.createRefund` is the one choke point. Before a refund is made it reads the charge;
for a bank transfer (`customer_balance`) it reads the transfers that funded the customer's balance. The
sending account is known only when every funding transfer reports the same six-digit sort code and
last four digits. Anything else (no sender, a missing part, two different accounts, more transfers than
one page, no customer) refuses the refund with `source_account_unknown` before Stripe is asked.

Every caller gets the same refusal through `paymentProviderErrorFromUnknown` (409, code
`source_account_unknown`), and the deal reversal and courier refund map it themselves. The sentence is
`STRIPE_SOURCE_ACCOUNT_UNKNOWN_COPY` in `@auction/accounting-domain`; all refusal sentences for bank
refunds are in `direct-bank-refund-copy.ts`, written once.

## The direct bank refund

Migration `0447_direct_bank_refund` adds three tables.

- `payment_bank_source`: the known sending account of a bank payment. The account number is **sealed at
  rest**: the API encrypts it with the AES-256-GCM envelope that already protects Xero's, Zoho Books' and
  Identity's secrets (`createEnvelopeCrypto`, `v1:` prefix, the same way `ZohoBooksTokenSealer` does it) and the
  column holds only that envelope (`account_number_sealed`, CHECK `LIKE 'v1:%'`). The sort code and last four
  digits are plain columns (the masked form every screen shows); the digits are validated by the domain
  (`lockRefundDestination`) before anything is sealed, and "same account" is compared in the API after opening,
  never in SQL. The key is `BANK_SOURCE_DEK_KEY` (its own key, one per kind of secret, like `XERO_TOKEN_DEK_KEY`
  and `ZOHO_BOOKS_TOKEN_DEK_KEY`; 64 hex characters or base64 of 32 bytes, API only). Without it, recording or
  opening an account is refused with 503 and nothing is stored in plain. Only `api_app` can read the table.
  Each row says who recorded it. A correction is a **superseding row** (`supersedes_id`, the old row's
  `superseded_at`), never an edit; a partial unique index keeps one current row per payment.
- `direct_bank_refund`: request, approve, record, or withdraw. The destination is the stored source account,
  held by a composite foreign key `(bank_source_id, sort_code, account_last4)`, so no free-text account exists.
  Checks: approver is not the requester (CHECK), approver is not the person who recorded the source account
  (trigger), status and columns agree, one **live** refund per credit note (a partial unique index that leaves
  out `withdrawn`). A trigger freezes the request and allows status to move forward only (requested, approved,
  recorded; or withdrawn from requested or approved). A deferred trigger rejects an amount over the credit
  note's gross. The no-delete trigger is unchanged: a withdrawn request is a status, never a delete.
- `direct_bank_refund_audit`: append-only (UPDATE, DELETE and TRUNCATE refused for every role). Refusals are
  written too, and so is the history of a payment's sending account (`source_recorded`, `source_superseded`,
  with `payment_id`).

### The payment is checked, not only the credit note

`findCreditNotesForPayment` returns the payment's own facts, read under the payment's lock. A request needs a
**bank-transfer payment** (the rail read the way the books read it; a card payment is refused), with **money
received** (captured, or a part-payment's `transfer_received_pence`) and **no Stripe refund**. The amount is
capped at the smaller of the credit note's remainder and `received − other live bank refunds on the payment −
what Stripe has already given back − money a re-invoice moved off it` (`refundCapPence` in
`@auction/accounting-domain`). A part-payment of 1,000 on a 4,500 invoice can be refunded 1,000 at most.
Approval re-checks all of it.

**What Stripe has given back** is counted the way the staff refund counts it: the buyer's refund record
(`payment_refund`, GBP, net of reversals) plus refunds asked of Stripe that are pending or not recorded yet
(`stripe_refund_watch`). A part refund leaves the payment `captured` with no `stripe_refund_id`, so the flag
alone is not enough: a £500 Stripe refund of a £4,500 known-sender payment leaves £4,000 for the bank, not
£4,500. A refund in another currency on the record cannot be measured, so the request is refused. The
payout-line backfill that the refund path runs under the lock runs here too, so the sum is complete.

**"Moved to a re-invoice"** is the captured payments of the invoices that follow this one and were paid from the
same Stripe intent or charge (late money applied to the new invoice), but only the part this payment's
`receivedPence` included: it is never more than what the payment received, and it is nothing for a payment that
is not captured. Late money that arrived after a part-payment was cancelled was never in `receivedPence`, so a
genuine part-payment refund is not shown as £0.

**The other direction.** The Stripe refund button (`staffRefundablePence`) takes the live bank refunds
(requested, approved or recorded; not withdrawn) off what Stripe may refund, read under the payment's lock
(`sumLiveBankRefundPenceInTransaction`), so the same money cannot go back twice. When a bank refund covers what is
left, the button's refusal says so. The settle step that records a refund Stripe has already made is unchanged:
money that left is recorded, not refused. The window is a Stripe refund created after the check and before it is
recorded; the bank request counts pending Stripe refunds once they are watched.

### Locks

Each step (request, approve, withdraw, record, record or correct a source) is one transaction that locks, in
the repository-wide order, the **lot, the invoice, then the invoice's payments sorted by id** (the order a
re-invoice, a refund webhook and a payout take), then the credit-note document row, then the refund row. No
Stripe or network call is made in any transaction.

### Who may do what

Permissions are the existing finance ones: `finance.platform.write` to request, approve, withdraw, record and to
record or correct a source; `finance.read` to view. Every write needs a recent sign-in ("Confirm it's you") and
an `Idempotency-Key`; the correction has the same step-up as the original (`payment.bank-source.correct`,
category `refund`). The approver must differ from the requester **and from whoever recorded the source
account**, in the service and in the database. The approve screen and the API show who recorded the account
and when. A request can be **withdrawn** by the person who asked or by finance, with a reason, **only while it is still
requested**; that frees the credit note to be asked for again, and it is audited. Once approved, the money may
already have left the bank, so withdrawing could let the credit note be refunded a second time: an approved
refund can no longer be withdrawn (`approved_cannot_withdraw`, 409, in the service and the repository; the table's
status trigger still allows the move, so the rule is not a database one). An approved refund that will not be
paid has no screen yet (see below). A source can be
**corrected** (reason, audited) only while no live request exists for the payment.

### The screens

Bid admin: the request and "Record sending account" start from a payment (Payments, the row's `…` menu or the
record panel), so there is no payment ID to paste. A card (Stripe) payment shows neither: the payments table
carries whether the payment is a bank transfer, read the way the books read the rail. The Bank refunds list has one tab per stage (including
Withdrawn), rows open the refund's record page, and the approve, withdraw and record dialogs are on the list.
No row repeats its tab's name as a status pill. Withdraw is a quiet action on a waiting request (the red
confirm is inside the dialog, "Withdraw request"); Approve is switched off after a refusal the record gave
(the same person, someone else approved first), and stays on for a failure that may pass. Dates use the shared
one-date style ("Mon 21 Dec, 14:02 GMT"). On a phone the Next step sentence wraps in a fixed measure so it
cannot squeeze the credit note.

## The Stripe source check

The guard reads the charge and the funding transfers through `executeWithStripeRetries`. A read that fails
(no answer, rate limit, an outage) is `RefundSourceCheckFailedError`: nothing was sent, so the delivery refund
and the deal reversal treat it as "not sent" (the amount is free at once, never "Stripe did not answer" and
never held) and the person is told to try again.

## Books

A refund staff mark **recorded** (with the day it left the bank) is picked up by the worker
(`AccountingDirectBankRefund`), which refunds the cancelling credit note in Books from the bank account
(`planBankCreditNoteRefund`, `CreditNoteRefund.account = "bank"`). The Books refund is keyed by the credit
note's LAX reference and the adapter reads the credit note's refunds first, so a repeat or a lost answer is
`already_refunded`, never a second refund. A refusal holds the credit note for a person
(`accounting_direct_bank_refund_refused`) with an alert. It runs on the in-memory fake and SimulatedBooks;
nothing reaches Zoho.

## Where the build stops

- A payment in a "Pay several" group, part-paid, shows no received money of its own (the group holds the figure),
  so it cannot be refunded by bank until it is captured. A part-paid single invoice can.
- Approving and withdrawing are on Finance › Bank refunds, not on the payment record; the payment page starts a
  request and records the account.
- A mistaken request can be withdrawn only while it is requested. An approved refund that will not be paid
  (the bank refused it, the buyer's account is closed) cannot be taken back yet: it needs the approver plus an
  explicit "not paid" confirmation, audited, which is not built. Until then it stays approved and holds its credit
  note and its share of the payment.
- The Zoho request shape for a bank refund (`refund_mode`, from account) is unconfirmed against real Books.
- Stripe's sender fields (`gb_bank_transfer.sort_code`, `account_number_last4`) are read from the SDK types,
  not yet confirmed on a live transfer.
- Only the Bid product's credit notes are handled. One live bank refund per credit note.
- `BANK_SOURCE_DEK_KEY` (32-byte key, API secret) must be set on each environment, test included, for recording
  an account to work; without it the routes answer 503.
- `docs/openapi.yaml` is not updated: it lists a handful of admin routes (Xero) and not the re-invoice, payout or
  refund routes, so it is not kept in step for admin endpoints.
