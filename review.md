Verdict: FIX FIRST

# Review of PR #1576: Buyer default and refund rules (audit and domain guards)

Reviewed head `7d9f4955` against `main` `5af55edf`. The PR has four files: the audit doc
`docs/design/buyer-default-and-refunds.md`, the pure guards
`packages/accounting-domain/src/buyer-default-rules.ts`, their tests, and one export line.

## Scope and what this PR does *not* do

The PR says itself that the guards are **not called anywhere**. So on `main` with this PR merged,
none of the three rules is enforced on any live path:

- Buyer default still sets `voided_at` (`packages/persistence/src/repositories/drizzle-buyer-default.repository.ts:143-153`).
  The books treatment is still `null`, with `"void"` still on offer (`packages/accounting-domain/src/projection/bid-refunds.ts:366-368`).
- There is no re-invoice path.
- Stripe refunds run without the destination lock.
- There is no direct-bank refund flow at all.

That is disclosed and does not make anything worse, so it does not block on its own. But it means
this PR cannot be read as "the rules are enforced in the domain layer and cannot be bypassed".
Enforcement depends on the four follow-up PRs. The blocking items below are defects in the guards
and the audit that those follow-ups will build on.

I checked the doc's file:line claims and they are accurate:

- 0385 guard: `0385_accounting_credit_note_refunds.sql:41-49`
- Xero `parseFloat`: `xero-payment-recorder.ts:158`
- Projection treatment constants: `bid-refunds.ts:366-368`
- The `void` release text: `accounting-queue.service.ts:307-312`
- Partial unique index for the live invoice: `packages/db/src/schema/bid-invoice.ts:53-56`

I grepped the whole repo for invoice voids (`VOIDED`, `voidInvoice`, `set({ voidedAt`). The only
writer is the buyer-default repository above. No Xero or Zoho adapter, admin action or worker job
voids an invoice.

## Blocking findings

### B1. Rule 2: a second late payment plans a second full invoice for the same lot
`packages/accounting-domain/src/buyer-default-rules.ts:120` and `:130`

The idempotency key is `reinvoice:<invoiceId>:<paymentId>`, and the overpayment check compares one
payment to the credited invoice's total. The function's own doc (`:101-102`) says a part payment
leaves the new invoice part paid, so a second payment is an expected case.

Reproduced with a probe test: credited invoice 10000p, payment p1 = 6000p, payment p2 = 6000p.
Both calls return `ok`:

- keys `reinvoice:i1:p1` and `reinvoice:i1:p2`;
- each plans a new 10000p invoice for lot l1;
- together they allocate 12000p against a 10000p lot.

The second payment should go to the invoice already raised for that credited invoice, or be
refused as overpaid against what is left on it. Today the DB's partial unique index
(`bid_invoice_lot_buyer_live_uidx`) would reject the second insert, so this would show up as a
crash rather than a double charge. Even so, the guard's contract is wrong, and the doc's PR plan
(step 2, key `reinvoice:<invoice>:<payment>`) carries the same error forward.

**Fix:**
- Key the new invoice on the credited invoice alone (`reinvoice:<invoiceId>`).
- Take the existing follow-up invoice and the amount already paid on it as input. Plan "apply to
  the existing follow-up" when one exists, and refuse `overpaid` against what is left on it.
- Add a test with two part payments.

### B2. Rule 3b: the refundable cap is checked only when the request is made
`packages/accounting-domain/src/buyer-default-rules.ts:327` and `:365-385`

`requestDirectBankRefund` checks `amountPence <= refundablePence` once. `approveDirectBankRefund`
and `recordDirectBankRefundInBooks` never check it again.

Reproduced: two requests (different keys) of 10000p each against a credit note with 10000p
refundable. Both are accepted, and both are approved by `bob`. That is 20000p of approved refunds
against a 10000p credit note. With concurrent staff, or simply two pending requests, this is an
over-refund.

The doc's 3b migration plan (`docs/design/buyer-default-and-refunds.md`, PR plan step 4) has no
constraint or locking rule for "sum of requested/approved/recorded <= credit note gross" either.

**Fix:**
- `approveDirectBankRefund` should take the current `refundablePence`, net of other approved and
  recorded refunds, and refuse `exceeds_refundable`.
- The plan should name the server-side enforcement: a lock on the credit note row during approval,
  or a check or trigger on the sum.
- Add a test for two requests that together exceed the cap.

### B3. Rule 3a audit misses two Stripe refund call sites
`docs/design/buyer-default-and-refunds.md`, section 3a table and PR plan step 3

The audit lists `refundPayment` (`apps/api/src/services/payment/payment-refund-ops.ts:77,156`), the
deal reversal and Shop. It does not list these two:

- `apps/api/src/services/payment/payment-blocked-capture-ops.ts:154`: refunds money captured on a
  cancelled payment. This is exactly the "buyer paid after the default" case. A bank transfer that
  lands late is refunded here through `createRefund` with no source check.
- `apps/api/src/services/payment-group/payment-group-delivery-refund.service.ts:138`: refunds the
  courier part of a Pay-several charge, which can be a bank transfer.

PR plan step 3 wires `lockRefundDestination` only into `refundPayment`, so both paths would still
bypass rule 3a after the follow-up.

**Fix:** add both to the table. Better, put the check at the single choke point,
`StripePaymentGateway.createRefund` (`apps/api/src/services/stripe/stripe-payment-gateway.ts:138`),
so that no caller can skip it.

## Non-blocking findings

- **N1. Self-approval compares raw strings** (`buyer-default-rules.ts:372`). The comparison is
  trimmed but case-sensitive. A probe showed `approveDirectBankRefund(<requested by "alice">, "ALICE")`
  is accepted. This is harmless if callers always pass the canonical staff UUID from the session,
  never typed input. Say so in the JSDoc, or lowercase both sides. The DB check
  `approved_by <> requested_by` planned in step 4 should compare `uuid` columns.
- **N2. Permissions are not modelled.** The rule needs "a different second person with permission
  to approve". The guard only checks that the approver is different. The capability check is left
  to the caller. That is fine for a pure layer, but the doc's step 4 should name the capability
  (for example `finance.platform.write`, or a new `finance.refund.approve`) and require it at both
  the service and the DB grant.
- **N3. `paidOn` is checked by shape only** (`:387`, `:402`). `2026-13-45` passes. `at` is never
  checked anywhere.
- **N4. `checkVoid` trusts `sentToBuyer` from the caller** (`:39`). The doc says every Bid invoice
  is shown to the buyer when it is raised, so Bid callers should hard-code `sentToBuyer: true`
  rather than derive it. Worth one line in the doc.
- **N5. `lockRefundDestination` default branch** (`:239-240`). It returns `bad_account` for an
  unknown rail. An exhaustive `never` check would catch a new rail at compile time instead.
- **N6. Staff copy still says "voided".** The doc mentions renaming the copy, but the list should
  include `apps/web/src/components/admin/lots/use-buyer-default-dialog.tsx:115` ("The invoice is
  voided and kept on record"), `apps/web/src/components/admin/reoffer/buyer-default-card.tsx:55`
  and `apps/web/src/lib/admin/reoffer/reoffer-card.vm.ts:81`.
- **N7. Partial credit note.** `CreditedInvoice.creditNoteReference` does not say whether the
  credit was full. Rule 2 only makes sense after a full cancelling credit note. Add a
  `creditedPence === totalPence` precondition.

## Checklist

- **Money:** integer pence throughout through `isPence` (`Number.isSafeInteger`).
- **Idempotency:** request, approve and record are idempotent on retry. Re-invoice is not, for
  more than one payment (B1). Concurrency is not handled (B2).
- **Audit:** an append-only audit trail on the refund object (requested, approved, recorded). There
  is no audit entry for refusals.
- **Migrations, grants and `worker_app` probes:** none in this PR, so there is nothing to check.
  The follow-ups need them (0385 lift, `follows_invoice_id`, `direct_bank_refund`).
- **SOLID and clean code:** a pure functional core, typed `Result` refusal codes, narrow inputs and
  clear names. It fits `accounting-domain`, with no I/O.
- **Tests:** they cover the happy paths, self-approval, retry, unknown Stripe sender and void
  refusal. Missing: multiple part payments (B1), cumulative over-refund (B2), case-variant approver
  (N1), and an invalid `paidOn`.

## Commands run

- `pnpm --filter @auction/accounting-domain exec vitest run --maxWorkers=2`: 22 files, 453 tests
  passed.
- `pnpm turbo run typecheck --filter=...@auction/accounting-domain`: 65 of 65 passed.
- Probe tests for B1, B2 and N1: a temporary file, removed afterwards and not committed.
- DB suites were not run. The PR touches no persistence code, migrations or SQL, and
  `@auction/accounting-domain` has no DB tests, so no throwaway Postgres was needed.
