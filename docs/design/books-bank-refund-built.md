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

- `payment_bank_source`: the known sending account of a bank payment (sort code, account number, last four).
  Only `api_app` can read it; the worker has no access. Staff record it with
  `PUT /admin/payments/:id/bank-source`; a different account for the same payment is refused.
- `direct_bank_refund`: request, approve, record. The destination is the stored source account, held by a
  composite foreign key `(bank_source_id, sort_code, account_last4)`, so no free-text account exists.
  Checks: approver is not the requester, status and columns agree, one refund per credit note. A trigger
  freezes the request and allows status to move forward only. A deferred trigger rejects an amount over
  the credit note's gross.
- `direct_bank_refund_audit`: append-only (UPDATE, DELETE and TRUNCATE refused for every role). Refusals are
  written too.

Each step runs in one transaction that locks the credit-note document row, then the refund row. It never
locks a lot, invoice or payment row, so the global lock order is not crossed. No Stripe or network call is
made in any transaction.

Permissions are the existing finance ones: `finance.platform.write` to request, approve, record and record
a source; `finance.read` to view. All four actions need a recent sign-in ("Confirm it's you") and an
`Idempotency-Key`. The approver must differ from the requester in the service and in the database.

## Books

A refund staff mark **recorded** (with the day it left the bank) is picked up by the worker
(`AccountingDirectBankRefund`), which refunds the cancelling credit note in Books from the bank account
(`planBankCreditNoteRefund`, `CreditNoteRefund.account = "bank"`). The Books refund is keyed by the credit
note's LAX reference and the adapter reads the credit note's refunds first, so a repeat or a lost answer is
`already_refunded`, never a second refund. A refusal holds the credit note for a person
(`accounting_direct_bank_refund_refused`) with an alert. It runs on the in-memory fake and SimulatedBooks;
nothing reaches Zoho.

## Where the build stops

- The account number is stored as plain text protected by column grants (no reusable sealing helper was
  found); the design asked for encryption at rest.
- There is no screen to record a payment's sending account yet (`PUT /admin/payments/:id/bank-source` exists).
  Until staff can enter it, no payment is requestable.
- The Zoho request shape for a bank refund (`refund_mode`, from account) is unconfirmed against real Books.
- Stripe's sender fields (`gb_bank_transfer.sort_code`, `account_number_last4`) are read from the SDK types,
  not yet confirmed on a live transfer.
- Only the Bid product's credit notes are handled. One bank refund per credit note.
