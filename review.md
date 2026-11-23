Verdict: SHIP

# Review of PR #1628: Books fair per-account limiting

- Head: `fix/books-per-account-cap` @ `aa5f52850`. Base: `main` @ `e6d97e6c9`.
- Scope: `AccountingStatusCheck.runNightly`, `StripeBooksSync`, `fairAccountTurns`, `listDue(…, legalEntity?)`, runbook.
- CI on the head commit: all 38 check runs are green or skipped (`ci-result` success).

## Summary

The change is correct and does what it says. No blocking issues. Every Zoho limit stays per
organisation, and no single organisation can get more calls than it could before. The nightly
status check and the Stripe sync now share work fairly between the two companies. The things
below are follow-ups and test-quality notes. None of them blocks the merge.

## Answers to the review questions

### 1. `fairAccountTurns` weave

It is correct. Each turn takes the n-th item from every queue, and the loop runs until the longest
queue is used up. Each queue keeps its own order, an empty queue takes no turn, and nothing is lost
or duplicated. The cost is O(longest × queues), which is fine for 2 entities and pages of about 300.
The adversarial tests cover 3 queues, all-empty, 10,000 against 1 (the single item comes out
second), and duplicate entities.

Two quirks, both harmless here:

- A queue holding `undefined` items has them dropped, because the check is `!== undefined`. That
  cannot happen with `BooksStatusDue`.
- Duplicate entities give two separate rotations. The caller passes `LEGAL_ENTITIES`, which are
  unique, so this does not arise.

### 2. Does the per-account `maxCalls` raise the total? Can it break Zoho limits?

Yes, the total per run rises. It is now 300 reads per account, so up to 600 Zoho GETs a night where
it used to be 300. That is safe, for four reasons:

- **The reader was already capped per organisation.** `CallBudgetShare` (in
  `accounting-zoho-books/src/call-budget.ts`) counts `taken` and `keepFree` per
  `organizationId`. Before this PR the run-level counter was the stricter, global limit. Now the two
  agree. One organisation can still receive at most 300 reads, and at most `limit - keepFree` (600
  of 1,000) of its day, exactly as before.
- **`RedisCallBudget` and `RedisRateWindow` are keyed per organisation.** The keys are
  `zoho_books:budget:<org>:<day>` and `zoho_books:rate:<org>`.
- **The two companies can never share one organisation.**
  - `parseOrgConfigs` refuses `shared_organization`.
  - `orgFor` picks the organisation from `legalEntityFor(product)`.
  - The DB CHECK `accounting_document_entity_ck` ties `legal_entity` to `product`.
  So the entity used for paging and counting is always the entity whose organisation is called.
- **The reads are sequential.** The run reads one document at a time, so the rate window is never
  hit harder. A night now takes at most about twice as long. That is minutes at Zoho's per-minute
  limit, and the worker runs with `concurrency: 1`.

The adversarial test uses the real `zohoStatusReaders`, `CallBudgetShare` and `InMemoryCallBudget`
with two organisations. It checks that:

- With 10,000 Bid documents and 3 Art documents, Bid makes exactly 300 HTTP calls and Art makes 3.
- With Bid's day already 590/1000 used (`keepFree` 400), Bid makes 10 calls. One extra call is
  counted against the budget and refused, as documented. Bid is never asked again, and Art still
  makes its full 300 calls.
- 300 + 300 calls in total, and each organisation keeps at least 400 calls free.

The runbook already describes the per-account share, so ops know about the doubling.

### 3. `listDue` paging per entity, and documents with an unknown or null entity

There is no third bucket. `legal_entity` is `NOT NULL`, and the CHECK only allows the two entities.
I tried inserting rows with `NULL` and `third_co` on real Postgres, and both were rejected. So
paging per `LEGAL_ENTITIES` covers every row.

The DB test `review-tests/zz-review-pr1628-listdue.integration.test.ts` ran against real
Postgres 16 and checks that each entity's page:

- puts documents named by a notice first, then never-read documents, then the oldest reads;
- holds only that entity's rows;
- together with the other entity's page, covers the whole unfiltered list.

A non-blocking note: there is no index on `legal_entity`. The query was already a join with a sort,
and it now runs twice. That is fine at current volumes, but worth watching if the backlog grows.

### 4. Stripe sync cap per entity

- **The cursor is correct.** It still moves only after a whole window has been recorded. When an
  account is at its cap, its cursor stops at the last full window. The next run carries on from
  there, so no charge is skipped. Recording is keyed on the Stripe id, so nothing is booked twice,
  including across runs and in two overlapping runs (tested).
- **Counting by `legalEntityFor(account.product)` is right.** Attribution parks any charge of the
  other company (`conflict`), so everything an account books belongs to that account's entity.
- **The cap overshoots by up to one window.** This was already true before the PR. The cap is only
  checked between windows, and the default window is a whole day, so one busy day is booked in full
  (tested: with a cap of 2, one window of 6 books 6). It is harmless for Zoho, because booking only
  queues documents and the sender keeps to the budget. But "at most 200 per account" in the runbook
  is approximate.
- **Follow-up, minor: one company can still starve within itself.** If two Stripe keys map to the
  same entity (Shop and lax.art both map to `london_art_exchange`), the first key in reader order
  can spend the entity's share every run. The second key then waits until the first key's backlog
  is cleared (tested: more than 3 runs). Today the worker only holds the Bid and Shop keys, so this
  does not arise yet.
- **Metric, minor: `accountsAtCap` can undercount.** It counts Stripe accounts left behind, not
  Books accounts as its doc comment says. A key skipped by the early return ("another key of the
  same Books account already spent this run's share") is logged but not counted. Count it there
  too, or rename the field.

### 5. Concurrency

- **Nightly check.** BullMQ runs it with a repeat `jobId` and `concurrency: 1`. If two runs did
  overlap (for example a stalled job being retried), each would build its own share, so each
  organisation could see up to 2 × 300 reads. The shared day budget still enforces `keepFree`, and
  the advisory lock in `lockForRecord` prevents double records or double tasks. This was already
  the case before the PR, and the PR does not make it worse.
- **Stripe.** Two overlapping runs never double-book (tested). Each run has its own cap, so
  together they can book up to 2 × the cap per entity. This was also already the case.

### 6. Logs and metrics

- `accounting_status_check_finished` now carries `reads` per entity and `accountsAtCap`, a sorted
  list that also includes accounts stopped by the day budget.
- `accounting_stripe_sync_done` now carries `bookedByAccount` and `accountsAtCap`, which is a
  number.
- Minor: the same name, `accountsAtCap`, is an array in one log and a number in the other. Pick one
  shape so dashboards and alerts stay simple.
- The run `outcome` becomes `budget_spent` when either account stops, even if the other finished.
  Nothing alerts on that outcome (checked with grep), and the per-account fields tell the cases
  apart.

## Test quality notes on the PR's own tests (non-blocking)

- **The status-check fairness tests use a reader with no cap** (`readersOf`). They never exercise
  `CallBudgetShare`. Their "Art" clones also keep `product: "bid"` and the Bid document payload, so
  with the real reader they would be sent to the Bid organisation (they would fail the
  `entity_mismatch` check). The adversarial file shows how to build real Art documents
  (`product: "shop"` and `document.entity`) and use the real reader and budget.
- **The Stripe test "order does not matter: the busy account listed first…" runs the same order as
  the test before it** (`[bid, shop]`). It never tries the reverse. The adversarial file adds the
  `[shop, bid]` case, which passes.

## What I ran (PR head `aa5f52850`)

| Check | Result |
|---|---|
| `@auction/accounting-domain` vitest | 481/481 pass |
| `@auction/finance-runtime` vitest | 261 pass / 4 skipped |
| `@auction/persistence` vitest, no DB | 272 pass. 1 file fails at import (`drizzle-zoho-listing-lock.integration`, DB missing). It is not touched by the PR. |
| `@auction/worker` vitest, no DB | 2157 pass. 1 file fails at import (`bid-refunds-books.integration`, `Invalid URL` without a DB). It passes with the DB (next row). |
| **Real Postgres 16** (local cluster, migrated, roles applied): all 25 worker files in `src/finance/accounting`, including `books-status-check.integration` and `stripe-books.integration` | 354/354 pass |
| **Real Postgres 16**: persistence `src/repositories/accounting` integration | 86 pass / 2 skipped |
| Adversarial tests (`review-tests/`): 14 unit tests and 1 DB test | all pass |
| `turbo typecheck build` for accounting-domain, persistence, worker and finance-runtime | 32/32 pass |
| `lint:layers`, `lint:deps`, `lint:datetime`, `lint:test-mocks` | exit 0 |
| `biome check` on the changed files | clean |

The adversarial tests are kept here, not in the PR branch. To run them, copy them into the PR tree:

- `zz-review-pr1628.adversarial.test.ts` goes in `apps/worker/src/finance/accounting/`.
- `zz-review-pr1628-listdue.integration.test.ts` goes in
  `packages/persistence/src/repositories/accounting/`. It needs `DATABASE_URL`.

## Suggested follow-ups (not blocking)

1. In `StripeBooksSync`, count the early-return skip in `accountsAtCap`, or rename the field to
   say it counts Stripe accounts.
2. If a second Stripe key for `london_art_exchange` is added, rotate the order of keys that share
   an entity, or split the share between them.
3. Use one shape for `accountsAtCap` in both logs.
4. Tighten the PR's fairness tests: give the Art clones a real Art product and entity, use a reader
   that keeps to its share, and actually reverse the order in the "order does not matter" test.
