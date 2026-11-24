# Review: PR #1718, proxy auto-bid rules (equal bids, reserve, earlier-maximum tie-break; audit bid P1-1..P1-3)

Reviewed head `1c86a145` (commits `b156b200` migration and `1c86a145` rules, base `9cd61ee3`).

The base predates #1713, so every test below ran on a local merge of the head with current `main` (`4f6c03e4`, which includes #1713). The merge is clean.

Audit sources:
- `origin/review-notes-audit-bid-journey:audit.md` P1-1, P1-2, P1-3, plus P2-3, which is adjacent.
- `origin/review-notes-audit-auth-account:audit.md` and `origin/review-notes-audit-payments-staff:audit.md` have no proxy-bidding findings. Their P1-1..P1-3 cover redirects, 2FA and payouts, which are out of scope.

## Summary

The core rule change is right and sits in the right layers:
- the price calculation in `@auction/domain` `settleProxyPrice`;
- the resolver decision in `ProxyAutoBidResolver`;
- the tie-break data and close ordering in `DrizzleBidRepository` SQL.

It holds for the standard UK online-auction scenarios in the table below. The integration tests run through the real `BidService` against Postgres, and 6 of 8 fail without the fix. The settlement ORDER BY change has its own failing test when reverted alone. The migration is additive and safe on a live table.

One code path is wrong, though. When a leader raises their maximum through `PUT /lots/:id/auto-bid` and the new maximum reaches the reserve, `AutoBidService` lifts the price in its own transaction. That transaction skips the whole bid pipeline: no bid broadcast or public projection update, no domain events, no anti-snipe extension, no early close and no notifications. The price and leader change in the database while every watcher still sees the old price. I proved this with a scratch integration test (below). That is a design-level fix, not a mechanical one, so: **FIX FIRST**.

## Scenario table (standard proxy rules)

Lot: £100 opening, £10 increments, auto-bid step £10.

| # | Scenario | Expected (UK online norm) | PR result | Evidence |
|---|---|---|---|---|
| 1 | A max £200, leads £110; B plain bid £200 | A keeps the lead at £200 (earlier maximum); A wins at close | ✅ A leads at £200; `listForLotSettlement` and `findEligibleBidsForLotClose` both pick A | integration "equal plain bid" (fails on `main`, and also fails when only the ORDER BY change is reverted) |
| 2 | A max £300 first, B max £300 later | A leads at £300 | ✅ | integration "equal maximum set later" (also passed before; regression guard) |
| 3 | Sole bidder, max £1,000, reserve £500 | Price lifted to £500 | ✅ £500 | integration (fails on `main`) |
| 4 | B plain £110; A max £1,000, reserve £500 | A at £500, not £120 | ✅ | integration (fails on `main`) |
| 5 | Sole max £450 below a £500 reserve | Price stays at the opening bid; reserve not revealed | ✅ £110 | integration |
| 6 | A max £150 (09:00), B max £300 (later), A raises to £300 | B keeps the lead (B's £300 was set first) | ✅ B at £300 | integration (fails on `main`) |
| 7 | Leader changes only the step | Tie time kept | ✅ via `updateProxySettingsForBidderOnLot` | integration |
| 8 | Leader raises the maximum | Tie time restarts | ✅ | integration |
| 9 | Leader raises max £400 → £600 with a £500 reserve | Price lifted to £500 **and broadcast like any bid** | ⚠️ Price lifted, but nothing broadcast, no events, no anti-snipe | Finding 1 |
| 10 | Rival max £400 vs leader max £1,000, reserve £500 | Leader at £500 (max(one step over rival, reserve)) | ✅ `settleProxyPrice` unit tests | domain tests |
| 11 | Equal maxima set by two absentee bids | Earlier *booking* wins | ⚠️ Replay time wins | Finding 2 (audit P2-3) |

- **Increments:** `winnerStep` still comes from `effectiveBidderStepMoney(lot, autoBidStepAmount)`, and the next minimum still comes from the lot's increment table. The PR does not touch either.
- **Reserve lift:** settling exactly at the reserve, rather than on an increment step, matches common practice.

## Findings

1. **FIX FIRST.** `apps/api/src/services/auto-bid.service.ts:140-162`: the leader's reserve lift bypasses the bid pipeline.
   - **Where:** inside `runInTransaction`, the code calls `bids.create`, `bids.markWinningBid` and `lots.updateCurrentPrice` directly.
   - **What it skips:** everything `runPlaceBidInTransaction` / `notifyAfterBidCommitted` do for every other price change (`packages/bidding-runtime/src/bid/place-bid-pipeline.ts:227-330` and onwards):
     - `publishBidMilestoneDomainEvents` (outbox);
     - `applyAntiSnipeExtension`;
     - `earlyCloseHandler.tryEarlyClose`, which matters on buy-it-now lots;
     - `criticalNotificationStager`;
     - the after-commit bid broadcast through `notificationCoordinator.afterBidCommitted`. That is the websocket and public-projection path #1713 unified, and it includes cache revalidation.
   - **Failure:**
     1. A leads at £110 with a £400 maximum. The reserve is £500, and the lot closes in 60 seconds.
     2. A raises to £600 through the auto-bid endpoint.
     3. `lot.current_price` becomes £500 and A holds a new winning row.
     4. Watchers' websocket and cached lot pages keep showing £110 and "reserve not met". No `bid.placed` event is written. The anti-snipe window is not applied to this price change.
     5. A rival who bids £120 off the stale page is refused against a minimum they cannot see.
   - **Proof:** a scratch integration test (not committed) wired `notifyBidPlaced` to a spy:
     - `placeBid` with a sole £1,000 maximum and a £500 reserve → 1 broadcast;
     - `setAutoBid` raising £400 → £600 → **0 broadcasts**. Price and leader were the same (£500, A) in both cases.
   - **Related:** the lifted row is created without `maxAutoBidSetAt`, so it gets `now()` (`drizzle-bid.repository.ts:44`). When the maximum is unchanged (for example a step-only change after staff lowered the reserve), `listBidderCeilingStates` picks this newest row (`DISTINCT ON … created_at DESC`, `:221-242`), and the leader's tie time restarts. That contradicts scenario 7.
   - **Fix:**
     - Keep `AutoBidService` to "update settings only" when no lift is needed.
     - When `settleProxyPrice(...)` is above `currentPrice`, place the lift through the pipeline, so it shares every side effect: for example `placeBidWithIdempotency` / `bidPlacer.placeBid` with `amount` = the reserve, the new max and step, and `placedVia` as in the rest of the method. Alternatively, extract a pipeline entry point that runs `persistBidOutcome` plus `notifyAfterBidCommitted` for a resolver-created bid.
     - Pass the leader's current ceiling time as `maxAutoBidSetAt` when the maximum did not change.
     - Add an integration test asserting that the leader-raise lift calls `notifyBidPlaced` and extends the end time inside the anti-snipe window.

2. **Medium, can follow up (audit P2-3).** `packages/bidding-runtime/src/absentee-bid.service.ts:227-234`: absentee replay stamps the tie time at replay, not at booking.
   - **Cause:** each replayed absentee bid goes through `placeBid` with `maxAutoBidAmount: max`, so `max_auto_bid_set_at` = the `now()` of that replay transaction.
   - **Failure:** X books an absentee maximum of £300 on Monday and Y books £300 on Tuesday. The replay order comes from `drizzle-absentee-bid.repository.ts:61` (`ORDER BY max_amount DESC` only). If Y's row replays first, Y's maximum is "earlier" and Y wins the tie. That breaks "the earlier maximum wins" in its most common real-world form. The PR's new column makes the fix small.
   - **Fix:**
     - Add an optional `maxAutoBidSetAt` to the placement input and pass `row.createdAt` from absentee replay into `createInitialBid`.
     - Order replay by `max_amount DESC, created_at ASC`.
     - Add an integration test with two equal absentee maximums.

3. **Low.** `packages/persistence/src/repositories/drizzle-bid.repository.ts:44,277`: the tie time uses `now()`, which in Postgres is the *transaction start* time, not the time the lot lock was taken.
   - **Failure:** two bidders submit the same new maximum a few milliseconds apart. Transaction T2 began first but waited on `findByIdForUpdate` while T1 held the lot lock. T1 commits first and leads, then T2 writes a `max_auto_bid_set_at` *earlier* than T1's and takes the lead with its later-processed maximum. `created_at` has the same property today, but this column exists only to decide such ties.
   - **Fix:** use `clock_timestamp()` (or `statement_timestamp()`) for `max_auto_bid_set_at` in both the insert default and the `updateProxySettingsForBidderOnLot` CASE. The lot row is locked before either runs, so lock order then matches time order.

## Nits

- `packages/db/drizzle/0418_bid_max_auto_bid_set_at.sql:8` uses `lock_timeout = '30s'` for an `ALTER TABLE … ADD COLUMN` on `bid`. The statement is metadata-only, but while it waits for the ACCESS EXCLUSIVE lock, every bid read and write queues behind it, for up to 30 seconds in a live sale. `0400` used `'5s'`. Prefer `'5s'` and a retry, or a deploy outside live sale windows.
- `leadsEarlierOnTie` (`drizzle-bid.repository.ts:22-27`) runs a correlated `EXISTS` on `lot` per row to read the lot's auction type. That is fine at lot scale. The caller already knows the auction type in `clerk-lot-outcome.service.ts`, so it could pass it in and keep the SQL a plain `is_winning DESC`.
- `proxy-auto-bid.resolver.ts:83-87`: in `leaderMustAnswer` the "earlier max" case needs `!settlePrice` checked first. The order is correct, but a short comment explaining why `settlePrice < initialBid.amount` cannot happen when the winner is not the initial bidder would help the next reader.
- `listBidderCeilingStates` (`:225-238`): the legacy fallback `MIN(created_at)` over rows with a maximum still reproduces the old P1-3 behaviour for maximums set before the migration. That is acceptable as documented (no backfill), but a line in the PR or cutover notes would help.

## Checked and correct

- **P1-1:**
  - The resolver now answers a rival's equal bid at that amount when the earlier maximum holds the lead (`leaderMustAnswer`).
  - Close ordering ranks the standing leader first among equal amounts on English and buy-it-now lots only. Sealed and Dutch lots keep "earliest bid wins".
  - On legacy lots where an equal plain bid already took the lead, `is_winning` still points at it, so close does not change a result that was already displayed.
  - Every close path uses these two repository methods: `clerk-lot-outcome.service.ts:123,142`, worker `worker-lot-lifecycle-notifications.ts:121`; early close (`bidding-runtime/src/bid/early-close.handler.ts`) acts on the bid just placed. `findHighestForLot` has no callers.
- **P1-2:** `settleProxyPrice` returns max(contested price, reserve) only when the winner's ceiling is at or above the reserve. A maximum below the reserve does not move the price, so it reveals nothing. Applied on the bid path, and (see Finding 1) on the raise path.
- **P1-3:**
  - The tie time is the time the current maximum was set.
  - Counter-bids carry their bidder's original time (`resolver.ts:99`).
  - A changed maximum restarts the time and an unchanged one keeps it (the CASE with `IS NOT DISTINCT FROM`).
  - Clearing a maximum nulls the time.
  - A plain bid's time is its own `created_at`.
- **Websocket and public projection from #1713:** not changed. `Bid` / `mapBidRow` do not expose `max_auto_bid_set_at`, the resolver's counter-bid still returns through `notifyAfterBidCommitted`, and `lint:bid-public-kit` passes.
- **Migration:**
  - `ADD COLUMN IF NOT EXISTS … timestamptz`, nullable, with no default, so there is no table rewrite and no backfill.
  - The running release neither reads nor writes the column, so mixed-version deploys are safe.
  - The journal `idx` 410 and `when` follow `0417`, with no clash on `main`.
  - The paired rollback drops the column and deletes the journal row. The `migration-0257` and `migration-0261` rollback-chain tests run every later rollback, including `0418_rollback.sql`, and pass on a fresh database.
- **Layering:** money rules in `@auction/domain`, resolution in `bidding-runtime`, SQL in `persistence`, and the interface comment updated. Naming follows existing idioms (`ceilingSetAt`).

## Commands run

All run on the head merged with `origin/main`, on local Postgres 16, with `db:migrate` and `db:roles` done first.

```
pnpm exec biome check .                                            # ok (3 pre-existing warnings)
pnpm turbo run typecheck --filter='...[origin/main]' --concurrency=2   # 63/63 ok
# every static-checks guard from ci:verify (lint:ui-guardrails … lint:e2e-portfolio, lint:e2e-tags,
# lint:test-mocks … lint:route-js-budget, ci:shop-architecture, ci:seo-migration, ci:docker-patches,
# ci:identity-boundary, ci:identity-extractability, ci:identity-exit-criteria, lint-queue-registry)  # 29/29 pass
(cd packages/domain && pnpm exec vitest run --maxWorkers=2)           # 3985 passed, 1 skipped
(cd packages/bidding-runtime && pnpm exec vitest run --maxWorkers=2)  # 122 passed
(cd packages/persistence && pnpm exec vitest run --maxWorkers=2)      # 1180 passed, 19 skipped
(cd packages/db && pnpm exec vitest run --maxWorkers=2)               # 1497 passed, 2 failed on a reused DB:
    # migration-0257/0261 "history holds actions 0382 does not know" (test pollution from earlier runs);
    # both pass on a fresh DB (6/6)
(cd apps/api && DATABASE_URL=… pnpm exec vitest run --maxWorkers=2)   # 790 files, 8101 passed, 1 skipped (incl. integration)
(cd apps/worker && DATABASE_URL=… pnpm exec vitest run --maxWorkers=2) # 2622 passed, 571 skipped
# Revert proofs (local only, never pushed):
git checkout origin/main -- auto-bid.service.ts proxy-auto-bid.resolver.ts bid-money.ts bid.repository.ts drizzle-bid.repository.ts
  bid.proxy-rules.integration.test.ts: 6 failed / 2 passed; bid-money.test.ts: 12 failed; resolver test: 6 failed / 12 passed
revert only the leadsEarlierOnTie ORDER BY terms → "equal plain bid" integration test fails (close picks the plain bidder)
# Scratch integration test (deleted): notifyBidPlaced spy → place path 1 call, leader-raise lift 0 calls
```

Verdict: FIX FIRST

## Fixes after review

Fix commit: `b26a3f898` on `fix/bid-proxy-rules` (merged with current `main` first, no rebase). Every fix has a test that fails without it, run against local Postgres 16 by reverting the fix alone.

| # | Finding | Fix | Evidence |
|---|---|---|---|
| 1 | Leader's reserve lift bypassed the bid pipeline | `AutoBidService` now places the lift through the pipeline with a new `raiseOwnMaximum` input. That skips only the "already leading" and minimum-increment checks, requires the bidder to still lead under the lot lock (otherwise a `leader_changed` 409, and the service falls back to a normal bid), and keeps the tie time of an unchanged maximum. A settings-only change still uses `updateProxySettingsForBidderOnLot`. | integration "reserve lift is broadcast and extends the end time inside the anti-snipe window" (one broadcast, end time extended) and "keeps the tie time of an unchanged maximum"; both fail with `auto-bid.service.ts` reverted |
| 2 | Absentee replay tie time (P2-3) | Replay passes the booking time (`placedAt`) as `maxAutoBidSetAt`, and orders by `max_amount DESC, placed_at ASC`. The column is `placed_at`, not `created_at`. | integration "equal absentee maximums: the earlier booking wins whatever the replay order"; fails when reverted |
| 3 | `now()` as tie time | `clock_timestamp()` in the insert default and the update CASE | integration "two maximums set in one transaction are told apart by when each was written"; fails when reverted |
| Nit 1 | Migration `lock_timeout` 30s | Lowered to `5s`; the PR notes to deploy outside live sale windows and retry | new `migration-0418-lock-timeout.test.ts` |
| Nit 2 | Pass auction type into the tie-break SQL | Not done. The `EXISTS` is an indexed per-lot lookup, and the change would widen two repository methods used by workers for no measurable gain. | n/a |
| Nit 3 | Comment on `leaderMustAnswer` ordering | Added | n/a |
| Nit 4 | Legacy `MIN(created_at)` fallback note | Added to the PR body as a cutover note | PR body |

Checks, all on the fixed head merged with `origin/main`: `biome check .` clean (3 pre-existing warnings); turbo typecheck 63/63; all 29 static-checks guards pass, including `lint:e2e-tags`; vitest `--maxWorkers=2` against Postgres: domain 3985, bidding-runtime 122, persistence 1180, db 1166 (441 skipped), apps/api 8105, apps/worker 2622, all passing. The PR body was updated.
