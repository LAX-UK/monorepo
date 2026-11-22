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

## Fixes after review

All fixes are in commit `d100a6b4` on `feat/buyer-default-refund-rules`. Package tests pass with
`--maxWorkers=2`: 22 files, 463 tests. `pnpm turbo run typecheck --filter=...@auction/accounting-domain`
passes 65 of 65.

### Blocking

- **B1: a second payment no longer plans a second invoice.** `planReinvoiceAfterCreditNote` now
  takes a third input, `followUp: FollowUpInvoice | null`. That is the one invoice already raised
  for the credited invoice, with its total, what has been paid and the ids of the payments
  applied to it.
  - The key is now `reinvoice:<credited invoice>` alone.
  - The plan is one of three: `raise_new_invoice` (no follow-up yet), `apply_to_follow_up` (with
    `remainingPence`), or `already_applied` (a retry of a payment already applied).
  - A payment above what is left on the follow-up invoice is refused as `overpaid`.
  - New test: credited 10000p, p1 = 6000p raises the invoice, p2 = 6000p is refused as
    `overpaid`, p2 = 4000p is applied with 0 left, and p3 on a paid-up invoice is refused.
  - Doc rule 2 guard text and PR plan step 2 are updated: lock the credited invoice and the lot,
    load the follow-up, at most one follow-up per credited invoice through a unique
    `follows_invoice_id`.
- **B2: the cap is now checked again at approval.** The signature is now
  `approveDirectBankRefund(refund, { approverId, at, refundablePence })`. `refundablePence` is read
  at approval time, net of every other approved or recorded refund, and the guard refuses
  `exceeds_refundable`.
  - `recordDirectBankRefundInBooks` deliberately does not check the cap again: by then the money
    has left the bank, and the JSDoc says so.
  - New tests: two requests of 10000p against a 10000p credit note, where the second approval
    (with 0 refundable) is refused; and an approval just above what is refundable.
  - PR plan step 4 now names the server-side enforcement: `SELECT … FOR UPDATE` on the credit
    note row with the sum of other approved and recorded refunds, plus a deferred constraint
    trigger on the total.
- **B3: the two missing Stripe refund call sites are added.** Both rows are now in the 3a table:
  `payment-blocked-capture-ops.ts:154` and `payment-group-delivery-refund.service.ts:138`. The
  doc and PR plan step 3 now put the source check at the single choke point,
  `StripePaymentGateway.createRefund` (`stripe-payment-gateway.ts:138`), so every caller is
  covered, including `refundPayment`, its manual review and the deal reversal.

### Non-blocking

- **N1 (case-sensitive approver):** fixed. Staff ids are compared trimmed and case-insensitively
  (`sameStaff`), and the JSDoc says callers pass the canonical staff UUID from the session. The
  test now includes `"STAFF-ALICE"`. PR plan step 4 says the DB check compares `uuid` columns.
- **N2 (permissions):** fixed. PR plan step 4 names a new `finance.refund.approve` capability,
  required at both the service and the DB grant.
- **N3 (date checks):** fixed. `paidOn` must be a real calendar day (`2026-13-45` and
  `2026-02-30` are refused), and `at` must be an ISO 8601 instant on request, approve and record.
  Tests are added.
- **N4 (`sentToBuyer` from the caller):** fixed in the doc. Bid callers pass
  `sentToBuyer: true` as a constant (rule 1 section and PR plan step 1).
- **N5 (default branch):** fixed. `lockRefundDestination` now uses an exhaustive `never` check.
- **N6 ("voided" copy):** fixed in the doc. PR plan step 1 lists
  `use-buyer-default-dialog.tsx:115`, `buyer-default-card.tsx:55` (and its comment at `:18`) and
  `reoffer-card.vm.ts:81`.
- **N7 (partial credit note):** fixed. `CreditedInvoice.creditedPence` is required, and anything
  other than `creditedPence === totalPence` is refused as `partly_credited`. A test is added.

The scope is unchanged: pure guards plus the audit doc. No migrations are wired.

## Final recheck

Verdict: FIX FIRST

Rechecked PR head `d100a6b4` against `main` `f391b695` on 2026-11-22. The PR branch was not changed.

### Remaining finding (blocking)

- **R1. The N3 fix breaks the CI layer check.** `packages/accounting-domain/src/buyer-default-rules.ts:398`
  (`Date.parse(at)`) and `:406` (`new Date(Date.UTC(y, mo - 1, d))`).
  - `packages/accounting-domain` must stay pure: no `Date`, randomness, process, console, fetch,
    timers or locale (`scripts/check-layers.mjs`). CI runs that check at `.github/workflows/ci.yml:140`.
  - `node scripts/check-layers.mjs` fails on the PR head and passes on `main`, so this PR turns CI red.
  - **Fix:** check the calendar day by arithmetic: month 1 to 12, and day 1 to that month's length,
    with the Gregorian leap year rule for February. In `isIsoInstant`, replace `Date.parse` with range
    checks on hour (0–23), minute and second (0–59) and the offset (hours up to 14, minutes up to 59).
    The existing date tests (`2026-13-45`, `2026-02-30`) should still pass, and should cover
    `2028-02-29` (valid) and `2026-02-29` (refused).

### Earlier findings: all fixed

I checked each fix in the code and tests, not only in the claims:

- **B1 is fixed.**
  - The key is `reinvoice:<credited invoice>` (`buyer-default-rules.ts`, `raise_new_invoice`).
  - A second payment gives `apply_to_follow_up` within what is left. A payment above that is
    refused `overpaid`. A retried payment gives `already_applied`.
  - The test at `buyer-default-rules.test.ts:85` covers 6000p + 6000p (refused), then 4000p (0 left).
- **B2 is fixed.**
  - `approveDirectBankRefund` takes `refundablePence` and refuses `exceeds_refundable`.
  - The tests at `:305` and `:326` cover two requests that together exceed the cap, and an amount
    just above the cap.
  - The doc's PR plan step 4 names `SELECT … FOR UPDATE` on the credit note plus a deferred
    constraint trigger.
- **B3 is fixed.**
  - Both call sites are in the 3a table: `payment-blocked-capture-ops.ts:154` and
    `payment-group-delivery-refund.service.ts:138`.
  - The source check is placed at `StripePaymentGateway.createRefund` (`stripe-payment-gateway.ts:138`).
- **N1–N7 are fixed as described.**
  - `sameStaff` compares trimmed and case-insensitively, and the test covers `STAFF-ALICE`.
  - The capability is `finance.refund.approve`.
  - `paidOn` and `at` are now validated.
  - Bid callers pass `sentToBuyer: true`.
  - The rail switch has an exhaustive `never` check.
  - The "voided" copy files are listed.
  - `partly_credited` is refused.

### Decided rules still hold

- **A sent invoice gets a credit note, never a void.** `checkVoid` refuses `invoice_sent` before
  anything else. Void is allowed only for an invoice raised in error and never sent.
- **A payment after the credit note goes on one new invoice for the same lot.** The credit note stays
  (`creditNoteStays`). Later payments go against that same follow-up invoice. Overpayment is refused,
  on the first payment and on later ones.
- **Bank refunds go only to the source.** A Stripe bank transfer with an unknown sender is refused
  (`source_account_unknown`). A typed account must equal the source account.
- **A direct bank refund needs a different second approver.** The approver is refused if they are the
  requester. The cap is checked again at approval.
- **Integer pence.** Every amount goes through `isPence` (`Number.isSafeInteger`).

### New defects in the fixes

Only R1. I found nothing else. One small point, not blocking: `planReinvoiceAfterCreditNote` does not
check that `followUp.totalPence === invoice.totalPence`. The caller loads the follow-up invoice by
`follows_invoice_id`, so this is acceptable, but a one-line guard would make the contract explicit.

### Commands run (PR head, with `main` for comparison)

| Command | Result |
| --- | --- |
| `pnpm --filter @auction/accounting-domain exec vitest run --maxWorkers=2` | pass: 22 files, 463 tests |
| `pnpm turbo run typecheck --filter=...@auction/accounting-domain` | pass: 65 of 65 |
| `pnpm --filter @auction/accounting-domain lint` (biome) | pass |
| `pnpm --filter @auction/accounting-domain build` (tsc) | pass |
| `pnpm lint:deps`, `pnpm lint:datetime` | pass |
| `pnpm lint:layers` / `node scripts/check-layers.mjs` | **fail** on the PR head (R1), pass on `main` |

No DB tests were run. The PR has no persistence code, migrations or SQL, so it needed no Postgres.

## Fixes after final recheck

- **R1 (layer check)** -> `isIsoInstant` and `isCalendarDay` in
  `packages/accounting-domain/src/buyer-default-rules.ts` no longer use `Date`. The calendar day is
  checked by arithmetic: month 1 to 12, day 1 to the month's length, February 29 only in a Gregorian
  leap year. `isIsoInstant` checks hour 0–23, minute and second 0–59, and offset hours up to 14 and
  minutes up to 59. New tests: `2028-02-29` and `2000-02-29` accepted, `2026-02-29`, `2026-00-10`
  and `2026-04-31` refused, and out-of-range times and offsets refused. Commit `74cd3dcd`
  (then `origin/main` merged in: `13e87525`).

Commands run after the fix: `node scripts/check-layers.mjs` ok; package tests
(`vitest run --maxWorkers=2`) 22 files, 478 tests pass; `turbo run typecheck` 65 of 65; biome lint
and tsc build pass; `pnpm lint:datetime` pass.

## Final recheck (round 2)

Verdict: SHIP

Rechecked PR head `13e87525` (fix `74cd3dcd` plus a clean merge of `main` `f391b695`) against
`origin/main` `aece38ae` on 2026-11-22. The PR branch was not changed. The PR diff against `main`
is still four files: the audit doc, `buyer-default-rules.ts`, its tests and one export line.

### R1 is fixed

- `isIsoInstant` and `isCalendarDay` (`packages/accounting-domain/src/buyer-default-rules.ts:397-425`)
  no longer use `Date`. The only remaining match for `Date` in the file is the comment at `:399`.
- The calendar day is checked by arithmetic: month 1-12, day 1 to the month length, with the
  Gregorian leap-year rule (`isLeapYear`). Times are checked for hour 0-23, minute and second 0-59;
  offsets for hours up to 14 and minutes up to 59.
- Tests cover `2028-02-29` and `2000-02-29` (accepted), `2026-02-29`, `2026-00-10`, `2026-04-31`,
  `2026-13-45`, `2026-02-30` (refused), and out-of-range times and offsets (`T24:00`, `:60`,
  `+15:00`, `-05:60`, an instant on `2026-02-29`).
- `node scripts/check-layers.mjs` passes on the PR head: `check-layers: ok (no layering violations)`.

### Earlier findings

B1-B3 and N1-N7 stay fixed. Nothing in them changed after the first final recheck: the only
change since `d100a6b4` is the date check above, and the merge of `main` touches no PR file.

### Decided rules still hold

- A sent invoice gets a credit note, never a void (`checkVoid` refuses `invoice_sent` first).
- A payment after the credit note goes on one follow-up invoice for the same lot, keyed
  `reinvoice:<credited invoice>`; overpayment against what is left is refused.
- Bank refunds go only to the source account; an unknown Stripe sender is refused.
- A direct bank refund needs a different second approver, and the cap is checked again at approval.
- Integer pence throughout (`isPence`).
- `accounting-domain` is pure again: no `Date`, randomness, I/O or locale.

### New defects

None blocking. Two small points, optional:

- `buyer-default-rules.ts:404`: an offset such as `+14:59` is accepted, though real offsets stop at
  `+14:00`. Harmless for a sanity check on server-stamped instants.
- From the first final recheck: `planReinvoiceAfterCreditNote` still does not check
  `followUp.totalPence === invoice.totalPence`. Acceptable, since the caller loads the follow-up by
  `follows_invoice_id`.

### Commands run (PR head)

| Command | Result |
| --- | --- |
| `node scripts/check-layers.mjs` | pass |
| `pnpm --filter @auction/accounting-domain exec vitest run --maxWorkers=2` | pass: 22 files, 478 tests |
| `pnpm turbo run typecheck --filter=...@auction/accounting-domain` | pass: 65 of 65 |
| `pnpm --filter @auction/accounting-domain lint` (biome) | pass |
| `pnpm --filter @auction/accounting-domain build` (tsc) | pass |
| `pnpm lint:datetime`, `pnpm lint:deps` | pass |

No DB tests: the PR has no persistence code, migrations or SQL.
