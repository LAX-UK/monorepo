# Review: PR #1726 (fix/r2-lot-close-price-and-draft)

Reviewed head `c46ce62d` against base `a38933a9` (origin/main). Scope: round-2 audit findings
**N1** (winner invoiced at the suspended bidder's price) and **N5** (a saleroom sale with a draft
lot cannot be ended), from `audit.md` on `review-notes-audit-r2-bid-money-staff`.

## What the PR changes

- `packages/lot-lifecycle-app/src/clerk-lot-outcome.service.ts`: in `runFinalizeLotTransaction`,
  after `setWinner`, when the chosen bid's amount differs from `lot.currentPrice` it calls
  `updateCurrentPrice(chosen.amount)`. When the chosen bid is not flagged winning, it calls
  `markWinningBid(chosen.id)`. Close notices are staged from the settled lot (`settledLot`), not
  from the stale row.
- `apps/api/src/services/sale-status-transition.service.ts`: inside the sale-end transaction a
  `draft` lot is skipped. Only a non-`scheduled`, non-closed lot (that is, `active`) throws
  `SaleEndLotStillOpen`.
- Tests: new `lot-close-suspended-leader.integration.test.ts`, a new draft-lot case in
  `sale-ending.integration.test.ts`, and mock updates in `timed-lot-transition-runner.test.ts`.

## Correctness, path by path

**N1, close paths.** `runFinalizeLotTransaction` is shared by the timed close
(`finalizeTimedLotEnding`, used by the worker sweep and the API runner), the clerk hammer
(`finalizeActiveLotFromClerkHammer`) and the sale end (`finalizeActiveLotsPastEnd`), so one change
covers all three.
- Early close (`bidding-runtime/src/bid/early-close.handler.ts`) is a buy-now by the bidder in
  flight. It never skips a leader, so it is not affected.
- `noSaleEndActiveLotFromClerk` has no winner, so it is not affected.

**N1, consumers of the price.**
- The invoice (`InvoiceRaiser` and `invoice-lines.ts`, which uses `majorToPence(lot.currentPrice)`)
  reads the lot after commit, so it now gets the chosen price. The integration test asserts that
  the hammer line is 170 000p.
- The lot-won notice and the seller notice: both `stageLotCloseNotificationsInTransaction`
  implementations (API coordinator and worker) price from the `lot` passed in, which is now
  `settledLot`.
- The `lot.ended` event payload already used `chosen.amount`.
- The realtime frame (`redis-notification.sender.ts`) uses `winningBid?.amount ?? lot.currentPrice`,
  so it was already right.

The price is only rewritten when the amounts differ, so an unsuspended leader keeps the same price
and no extra write happens (covered by the second integration case). A chosen bid below the
reserve cannot happen: `findEligibleBidsForLotClose` applies the reserve clause.

**N1, `is_winning`.** `markWinningBid` clears and then sets in two statements, which avoids
breaking `bid_one_winner_per_lot_uniq`. `findEligibleBidsForLotClose` selects `is_winning`, so the
`!chosen.isWinning` guard is reliable. The test asserts that exactly one winning row remains, and
that it is the runner-up's.

**N1, the no-guard branch.** Without an `antiShillingGuard`, `chosen = reserveMet[0]` and suspended
bidders are not skipped. That is pre-existing: the skip only exists in the SQL path. Both production
containers (`apps/api/src/container/create-lot-lifecycle.ts` and
`apps/worker/src/lifecycle/create-worker-lifecycle-executor.ts`) construct the service. Not a
regression from this PR.

**N5.** `lotStatuses` is `draft | scheduled | active | ended | cancelled | voided`. After the
closed-status skip, only `draft`, `scheduled` and `active` remain, so `draft` was the only status
wrongly sent to the 409. Retrying is now safe: `finalizeActiveLotsPastEnd` only touches `active`
lots and the loop breaks on success, so the "settled five times" symptom goes away. A genuinely
`active` lot (one that went on the block during the end) still rolls back and retries, which keeps
the #1714 race behaviour.

## Money and concurrency

- All writes (`setWinner`, `updateCurrentPrice`, `markWinningBid`, status, event and notices) run in
  one transaction under the `findByIdForUpdate` lot lock, using the transaction-scoped repositories.
  A concurrent bid cannot interleave, and a second close sees `status !== "active"` and returns null.
- `updateCurrentPrice` is unconditional (no expected-price compare). That is fine here, because the
  row is already locked.
- The hammer the buyer is billed now equals the `lot.ended` hammer. For the audit scenario that is
  £1,700 + 15% = £1,955.00, not £2,070.00.

## Security

There is no new input surface and no authorization change. `markOnsiteSaleEnded` still requires
`auction.manage`.

## SOLID and design

- The change stays inside the existing close service and uses existing repository ports. There are
  no new interfaces and no schema change.
- Nit: the equality test
  `!(moneyGte(a, b) && moneyGte(b, a))` is hard to read. A small `moneyEq` helper in
  `@auction/validators` (or comparing pence with `majorToPence`) would say what it means. This does
  not block the merge.

## Tests that fail without the fix (verified)

These were run against a local Postgres 16, migrated with `db:migrate` and `db:roles`.

- With the PR as is: the 4 changed or added files pass (23 tests).
- With `clerk-lot-outcome.service.ts` and `sale-status-transition.service.ts` reverted to main
  (tests kept, package rebuilt), two tests fail:
  - `lot-close-suspended-leader … sells to the runner-up at the runner-up's price …` fails: the
    stored price is still 1800.00.
  - `sale-ending … ends a sale that holds a draft lot …` fails: `result.isOk()` is false (the 409).
  - The unsuspended-leader control case still passes, as it should.
- Restoring the fix makes both pass again.

## #1714, #1715 and #1716 behaviour

All of these pass on the PR branch:

- `apps/api`:
  - `src/services/sale-status-transition.service.test.ts`
  - `sale-ending.integration.test.ts` (all six cases, including the two-ends race and the lot that
    goes on the block mid-end; #1714)
  - `src/services/lot-lifecycle/**` (including `clerk-lot-outcome.service.test.ts`)
  - `src/repositories/drizzle-bid.close-suspension.integration.test.ts`
  - `src/container/adapters/drizzle-admin-user-suspender{,.integration}.test.ts` (#1716)
  - `src/services/bidding`
  - In total: 17 files, 84 tests.
- `packages/bidding-runtime`: `bid-eligibility.suspension.test.ts` and
  `absentee-bid.suspension.test.ts` (15 tests; #1716).
- #1715 (payments) is not touched by this diff.
- `tsc --noEmit` passes for `apps/api` and `packages/lot-lifecycle-app`, and `biome check` is clean
  on the changed files.

## Follow-ups (not blocking)

1. **A draft lot left in an ended sale.** The audit also suggested closing or detaching draft lots
   when the sale ends. The PR leaves them as `draft`, which matches the non-transactional path, so
   this is not a regression. However, `assertLotPublishable` (`apps/api/src/lib/lot-publish-policy.ts`)
   does not check whether the sale is ended, so a later publish of that draft into an ended sale
   should be confirmed as refused. Worth a test, or a `sale.status === "ended"` refusal in the
   publish policy.
2. **A unit test in the package.** Add a unit case in `clerk-lot-outcome.service.test.ts` (or in
   the package) for "chosen bid is not the leader → `updateCurrentPrice` and `markWinningBid`
   called". Today only the DB-gated integration test covers it, and that test is skipped wherever
   `DATABASE_URL` is unset.
3. **The no-guard branch.** Consider making the suspended-skip apply in the no-`antiShillingGuard`
   branch too, or asserting that the guard is always wired. This is pre-existing.

Verdict: SHIP
