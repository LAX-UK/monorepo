# Zoho Books go-live

Status: **rehearsal and test only**. The worker builds the Books dry run adapter alone
(`createBooksAccountingAdapters`), and `books:backfill` refuses a product whose switch is on Books
`live`. Nothing in this runbook touches a live Books organisation, and nothing here changes
production.

Books is a **fresh start**. No Xero history is moved into Books, there is no cutover window and no
rollback to Xero. Bid and Shop/Art both begin in their Books organisations with no earlier
documents; opening balances are entered in Books by the accountant. The plan this follows is
`docs/design/books-go-live-and-xero-removal.md`.

The runbook has three stages: prove it on test, wipe the test organisation, then the production
step, which is only a pointer.

## The switch positions

The switch is the `accounting_source_setting` row of each product (`bid`, `shop`, `lax_art`). It is
changed by an operator with the admin database role, and the projector and sender read it afresh
every tick.

| Position | `books_mode` | Where new documents are aimed |
| --- | --- | --- |
| 1. Off | `off` | Nowhere in Books: the accounting projector moves its cursor past every event. |
| 2. Dry run | `dry_run` | Books dry run: LAX builds every Books document and logs it, sends nothing. |
| 3. Test organisation | `test_org` | The Books test organisation. |
| 4. Books | `live` | The live Books organisation of the product's company. |

```sql
-- Example: Shop to position 2 (dry run). One product per statement, inside a transaction.
BEGIN;
UPDATE accounting_source_setting
   SET books_mode = 'dry_run', updated_at = now(), updated_by = '<operator>'
 WHERE product = 'shop';
SELECT product, books_mode FROM accounting_source_setting;
COMMIT;
```

## 1. Test proof

Run on the test environment only. The proof starts with every product at position 2 and moves them
to position 3 in step 2.

0. **Keep Xero writes off.** Set `XERO_API_WRITES_DISABLED=true` on the test API and the test worker
   for the whole proof window, from the first dry run to the exit check, so nothing reaches Xero
   while both providers are wired.
1. **Dry run for a week** (every product at position 2). Each day: Finance › Accounting has no
   unexplained "Needs a person", the `accounting_*` alerts are quiet, and the daily reconciliation
   report shows no mismatch.
2. **Move every product from position 2 to position 3** (test organisation). Book one of each flow (Bid invoice,
   payment, refund, Shop order, Shop refund, payouts) and check every document in Books against
   LAX by hand.
3. **Work through the end-to-end checklist** in section 5 of the plan, recording evidence (Books
   document number, LAX reference, amounts, no personal data) as the plan says.
4. **Check the exit conditions:** nothing in Finance › Accounting "Needs a person" that is not
   explained, the accounting alerts quiet for 24 hours, the daily reconciliation report clean for 5 consecutive days, and
   the accountant's written sign-off on the test ledgers. (The plan's end-to-end checklist in
   section 5 has the final say on these conditions if it differs.)

If the projector or sender was down during the proof, queue what was missed with `books:backfill`
(below).

## 2. Wipe before launch

Before the organisation is used for real, every test record is removed.

Before you start:

- Do this only after Xero is removed from test.
- No document of any kind may be parked or waiting (Finance › Accounting shows none).
- Unlock any locked accounting period in the organisation first, or its records cannot be deleted.
- Finish before the organisation is upgraded.

Then:

1. Switch every product on test to `dry_run`.
2. Unbind the test organisation and disconnect it from test.
3. Delete every record in the organisation and check that the count of records carrying the
   `Test data` tag is 0 and that every record kind (contacts, invoices, credit notes, customer
   payments, refunds, bills, vendor payments, expenses, bank transactions, journals) is 0.
4. The accountant confirms in writing that the organisation is empty.

## 3. Production

Not part of this runbook. The production step (binding each company to its own organisation,
production configuration, switching both products on together, removing Xero from production) is
described in the plan's production section, "After this programme: production", and is made only
after the owner says go. No production value (organisation id, secret, variable or date) is
recorded here.

## Commands

`books:backfill` runs in the worker image (`pnpm --filter @auction/worker books:backfill -- …`)
with the worker's database role (`DATABASE_URL_WORKER`) and `ZOHO_BOOKS_ORG_CONFIG` set. It only
**queues** documents in LAX's accounting queue; the running worker's sender sends them, through the
same guards as everything else (LAX reference and duplicate checks, read-back, the organisation
binding, the per-organisation rate limit and the daily call budget). It prints one JSON line.

### `books:backfill`

Projects again the domain events of one product in a window, under the switch as it is now, so a
document LAX should have sent while the projector was down, or the product was off or in dry run,
is queued for the current target. It is an outage tool: it does not import anything and it has no
cutover bound.

```
pnpm --filter @auction/worker books:backfill -- --product shop --from 2027-01-01T00:00:00Z --to 2027-01-08T00:00:00Z [--after <event id>] [--limit 200] [--dry-run]
```

- `--product` (`bid`, `shop` or `lax_art`), `--from` and `--to` (a London day, `YYYY-MM-DD`, or an
  instant) are required. `--from` must be before `--to` (`empty_window`).
- It refuses a product whose switch is off (`product_not_aimed_at_books`) or on Books `live`
  (`books_live_not_in_rehearsal`).
- At most `--limit` events a run (default 200, never more than 500); `next` in the output is the
  `--after` for the following run, `null` when the window is done.
- Same projection, same guards as the projector: a replay changes nothing, a reference already
  queued for this target stays as it is.
- It stops (`waiting` with reason `queue_full`) while the target already holds as many unsent
  documents as a quarter of the Books daily call budget allows (125 at the default budget of 1,000
  calls, each document costing about two calls), so live documents are never left waiting behind a
  backlog: run it again once the sender has caught up (Finance › Accounting shows the queue), from
  the printed `--after`. An invalid `ZOHO_BOOKS_DAILY_CALL_BUDGET` stops the command, as it stops
  the sender.
- `--product bid` backfills only Bid's own events in the window.
- An event that must wait (an invoice still being sent) stops the run: run it again later with the
  printed `--after`. An event refused (`refused`) is listed and the run goes on; it needs a person.
- `--dry-run` writes nothing: it reads each event's facts and checks which of its documents the
  target already holds. `wouldCreate` is the number a real run would queue and `replayed` those
  already held.

Expected output:

```json
{"dryRun":false,"product":"shop","events":37,"projected":37,"created":74,"wouldCreate":0,"replayed":0,"skipped":0,"refused":[],"waiting":null,"next":null}
```

## Moving a switch back

Move the product's switch back with the statement above. Production steps back from `live` to
`dry_run` (or `off`); test steps back from `test_org` to `dry_run`. There is no move from 4 to 3.
Documents queued for the old target stay in the queue under that target and are never sent to a
new one.

**Code: forward-fix only, never revert after the first Books-rule note.** Once any credit note has
been stored with `creditVatRule: "books"` (the default for every new note since #1566), never revert
or roll back a deploy to a build from before #1566. The older reader accepts the marker but replays
those notes with the cumulative rule: about one partial line in nine then no longer matches, and
every later credit on that invoice is refused. Fix forward instead, and move the switches above if
Books must stop. To check whether such a note exists:

```sql
SELECT count(*) FROM accounting_document
 WHERE kind = 'credit_note' AND payload->>'creditVatRule' = 'books';
```

## Seller and artist payouts (rehearsal)

A Bid seller payout becomes, when it stops taking lines (`payout.bill_due`: its transfer started, was
blocked or failed; or `payout.paid` when it is paid straight from open), a bill
`LAX-BID-BILL-<payout>` to the seller's vendor contact `LAX-BID-CON-vendor-<legal entity>` for the
payout's net (what LAX owes after the agreement's commission and the VAT on it), and, when it is
paid (`payout.paid`), the bill's payment `LAX-BID-BPAY-<payout>` from Stripe clearing. A Shop
artist payout becomes, when it is paid (`shop.payout.paid`), its vendor contact, bill and payment
together (`LAX-SHOP-…`). Amounts are the payout ledger's own (the payout row's net; the Shop ledger
row's net), to the penny. Nothing new is needed to rehearse them: they follow the product's switch.

They are **parked** (Finance › Accounting, "Needs a person") until the accountant answers, never
sent, and cannot be released by hand (the page refuses, and so does the database for api_app):

| Parked as | Why | What to do |
| --- | --- | --- |
| `seller_payout_treatment` | How a Bid seller payout is booked is not answered (`BID_SELLER_PAYOUT_BOOKING`). | Nothing. The change that ships the answer rebuilds these. Do not cancel them. |
| `artist_payout_treatment` | Principal or agent for Shop artists is not answered (`SHOP_ARTIST_PAYOUT_BOOKING`). | As above. |
| `payout_lines_unmapped` | The payout holds a line a bill cannot list (a refund or adjustment charged back, a private sale, a sale with no seller-terms snapshot) or a Stripe fee. | Book it by hand in Books as the accountant directs, then cancel the LAX document with a note. |
| `payout_paid_outside_stripe` | Staff marked the payout paid (no Stripe transfer), so LAX holds no account it left. | Record the payment by hand in Books from the account it left, then cancel the LAX document. |

A `payout.paid` whose payout's figures changed after its bill was registered (a line added later) is
refused for a person (Failed deliveries, `reference_in_use`): compare the payout with the bill, and
book the difference by hand. The daily reconciliation report's `payouts` section lists, for the day,
the payout ledger's net against the bills and payments registered for the target (issued, on their
way, parked); a payout with no document, or a document for another amount, is a mismatch and raises
`accounting_reconciliation_mismatch`. Payouts paid by Stripe transfer are taken out of the
clearing figure's known `transfer` movements once their payments are booked
(`transfersBookedAsPayoutPaymentsPence`), so they are counted once.
