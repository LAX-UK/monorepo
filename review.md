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

## Final recheck (head 64f010b6)

Head `64f010b6` is `b26a3f89` plus a merge of current `origin/main` (`e5ce9cd5`: #1717 client-IP start-up check, #1709 card links). The merge was clean, with no migration-number clash (`0417` on main, `0418` here). It was pushed as a normal merge commit. Everything below ran on that head against local Postgres 16, after `db:migrate` and `db:roles`.

### Each finding against a test that fails without its fix

Reverts were local only and never pushed. Packages are consumed through `dist`, so each revert was rebuilt before the test ran.

| # | Finding | Revert | Result |
|---|---|---|---|
| 1 | Leader reserve lift bypassed the pipeline | `auto-bid.service.ts` back to `5f3e369a` | "reserve lift is broadcast and extends the end time…" and "keeps the tie time of an unchanged maximum" fail (2 failed / 10 passed). Fixed. |
| 2 | Absentee tie time (P2-3) | `absentee-bid.service.ts` + `drizzle-absentee-bid.repository.ts` | "equal absentee maximums: the earlier booking wins…" fails. Fixed. Reverting either half alone still passes. That is by design (the booking time alone, or the booking order alone, gives the right winner), but neither half has its own test. |
| 3 | `now()` tie time | `clock_timestamp()` back to `now()` in `drizzle-bid.repository.ts` | "two maximums set in one transaction are told apart…" fails. Fixed. |
| Nit 1 | Migration `lock_timeout` | `0418` back to `'30s'` | `migration-0418-lock-timeout.test.ts` fails. Fixed. |

`raiseOwnMaximum` cannot be reached from a client. The HTTP and idempotent executor paths build the placement input field by field, and only `AutoBidService` sets the flag.

### New issue introduced by the Finding 1 fix

**R1. FIX FIRST.** In `apps/api/src/services/auto-bid.service.ts:126-147` and `packages/bidding-runtime/src/bid/place-bid-pipeline.ts:212-226`, the decision to lift uses the lot read *outside* the lock, and the pipeline does not recheck it under the lock. The old in-transaction code did recheck it.

`prepareOwnMaximumRaise` checks only that the caller still leads. Under the `raiseOwnMaximum` flag, `applyStrategyBidValidation` skips the increment check, so nothing stops a lift that a previous request has already made.

- **Failure (reproduced with a scratch integration test, deleted):**
  1. A leads at £110 with a £400 maximum. The reserve is £500, and the lot ends in 30 seconds.
  2. Two identical concurrent `PUT /lots/:id/auto-bid` requests arrive with a £600 maximum (a double submit or a client retry).
  3. Both return ok.
  4. The result is two £500 bid rows, two bid broadcasts (two bid-milestone events and notifications), and an end time extended by 60 seconds instead of 30.
- **On `main`:** a repeated PUT from the leader was a settings-only update and idempotent, so this is a regression. The lift path also ignores `idempotencyKey`.
- **Related case:** a raise request that read the lot before the price passed the reserve can add a below-current-price £500 row to the bid history. In a scratch test the final price and leader were still correct (£810, A).
- **Fix:**
  - In `prepareOwnMaximumRaise`, recompute the lift under the lock from the locked `lotRow`: `settleProxyPrice` with `lotRow.reservePrice` must still be greater than `lotRow.currentPrice`, and `input.amount` should equal that value.
  - Otherwise throw a distinct code (for example `lift_not_needed`). `AutoBidService` treats that code like "no lift" and runs the settings-only transaction.
  - Add an integration test: two concurrent identical leader raises produce exactly one lifted row, one broadcast and one anti-snipe extension. That test fails today.

This is a control-flow change across two layers, plus a concurrency test. It is not mechanical, so it is not fixed here.

### Checks (head 64f010b6)

```
pnpm exec biome check .                                             # ok (3 pre-existing warnings)
pnpm turbo run typecheck --filter='...[origin/main]' --concurrency=2   # 63/63
every static-checks guard in ci:verify, incl. lint:e2e-tags, lint:bid-public-kit, lint-queue-registry  # 29/29 pass
vitest --maxWorkers=2:
  packages/domain           3985 passed, 1 skipped
  packages/bidding-runtime  122 passed
  packages/persistence      1180 passed, 19 skipped
  packages/db               1169 passed, 438 skipped
  apps/api (incl. integration, DATABASE_URL set)  790 files, 8107 passed, 1 skipped
  apps/worker               2622 passed, 571 skipped
bid.proxy-rules.integration.test.ts  12/12
```

No regressions found in the suites. e2e and the web build were not run.

Verdict: FIX FIRST

Remaining items:
- R1: recheck the reserve lift under the lot lock and fall back to the settings-only update, so concurrent or retried leader raises lift once. Add a concurrency integration test.
- Optional: one test per half of the absentee fix (booking-time stamp, replay order).

## Fixes after final recheck

Fix commit: `91d09f16d` on `fix/bid-proxy-rules` (on top of `64f010b67`, already merged with current `origin/main`, so no new merge was needed). Reverts below were local only and never pushed; packages are consumed through `dist`, so each revert was rebuilt first.

| # | Item | Fix | Evidence |
|---|---|---|---|
| R1 | Concurrent or retried leader raises lifted the reserve twice | `prepareOwnMaximumRaise` in `place-bid-pipeline.ts` now takes the locked `lotRow`, recomputes the lift with `settleProxyPrice` and the locked reserve, and requires it to still exceed the locked current price. It then uses that recomputed amount instead of the caller's. Otherwise it throws `lift_not_needed` (409). `AutoBidService` treats that code as "no lift" and runs the settings-only transaction; `leader_changed` still falls through to a normal bid. | New integration test "concurrent identical leader raises lift the reserve once". A barrier holds both requests until both have read the lot, so they decide from the same view. It expects both ok, one £500 row, one broadcast and one extension. With the pipeline file reverted it fails: 2 rows instead of 1. A second test, "a repeated leader raise after the lift only saves the settings", checks the follow-up raise changes only the maximum and sends no broadcast. |
| Optional, half 1 | Absentee booking-time stamp | none needed (already fixed) | New test "absentee replay stamps the maximum with the booking time". It fails with the `maxAutoBidSetAt` line removed from `absentee-bid.service.ts`. |
| Optional, half 2 | Absentee replay order | none needed (already fixed) | New test "scheduled absentee bids with equal maximums are listed earliest booking first". It fails with `asc(placedAt)` removed from `listScheduledForLot` (the older whole-flow test fails too). |

Design note: I used the proposed approach. One addition is that the pipeline overrides `amount` with the lock-time lift rather than only comparing it, so a stale caller amount can never be placed. This also covers the related case in the recheck (a request that read the lot before the price passed the reserve): it now gets `lift_not_needed` and no below-price row is added.

### Checks (head 91d09f16d, Postgres 16, after `db:migrate` and `db:roles`)

```
pnpm exec biome check .                                  # ok (3 pre-existing warnings)
pnpm turbo run typecheck --filter='...[origin/main]'     # 63/63
all 29 static-checks guards from ci:verify, incl. lint:e2e-tags, lint:bid-public-kit, lint-queue-registry   # 29/29 pass
vitest --maxWorkers=2:
  packages/bidding-runtime  122 passed
  packages/persistence      1180 passed, 19 skipped
  packages/db               1169 passed, 438 skipped
  apps/api (incl. integration)  791 files, 8111 passed, 1 skipped
  bid.proxy-rules.integration.test.ts  16/16
```

The first persistence and api runs had 3 failures (`set local role api_app`), because the sandbox had not run `db:roles` with `DATABASE_URL_OWNER` set. After applying the roles those three tests pass, and no code changed in between. `packages/domain` and `apps/worker` were not rerun: nothing they depend on changed in this commit. e2e and the web build were not run.

## Final recheck 2 (head 91d09f16)

Rechecked 2026-11-25 at `91d09f16`. The head merges cleanly with current `origin/main` (`a27c74a7`: #1716, suspended bidders refused on every bid path, and #1714, saleroom sale ending). Because there was no conflict, nothing was merged or pushed to `fix/bid-proxy-rules`. #1716 touches the same bid and absentee files, so every check below ran on a **local merge** of the head with `origin/main`. That merge was not pushed. Postgres 16 was used, after `db:migrate` and `db:roles`.

### R1 (reserve lift rechecked under the lot lock): fixed

- **Under the lock:** `prepareOwnMaximumRaise` now receives the `lotRow` that `validateLotForBid` locked. It recomputes the lift with `settleProxyPrice` and the locked reserve, and requires that lift to be above the locked current price. If not, it throws `lift_not_needed` (409). It then places the recomputed amount, not the caller's amount. This also covers the stale-read case from the last recheck (a request that read the lot before the price passed the reserve).
- **Fallback:** `AutoBidService` treats `lift_not_needed` as "no lift" and runs the settings-only transaction. `leader_changed` still falls through to a normal bid. Any other error is returned.
- **Not reachable from a client:** `raiseOwnMaximum` is only set by `AutoBidService`, so the new code cannot reach HTTP callers.
- **Each half proven by a test that fails without it.** Both reverts were local only, rebuilt through `dist`, and restored with `git checkout -- .`:
  - With `place-bid-pipeline.ts` put back to `64f010b6`, "concurrent identical leader raises lift the reserve once (R1)" fails: `expected [ …(2) ] to have a length of 1 but got 2`, so two £500 rows are written.
  - With `auto-bid.service.ts` put back to `64f010b6` and the pipeline fix kept, the same test fails: `expected [ 'ok', 'No reserve lift is needed' ] to deeply equal [ 'ok', 'ok' ]`. Without the fallback, the second request would get an error.
- **The concurrency test is sound.** It runs against real Postgres through the real `BidService`. A barrier holds both requests until each has read the lot outside the lock, so both decide to lift from the same view. It then checks four things: both requests succeed, exactly one £500 row is written, exactly one broadcast goes out, and the end time is extended by one anti-snipe window or less.
- **Observation (not blocking):** "a repeated leader raise after the lift only saves the settings (R1)" passes with or without the fix. A sequential retry already sees the lifted price on its outer read, so this test guards against regressions rather than proving the fix. The concurrency test is the proof.

### Regressions: none found

| Check (local merge with `origin/main`) | Result |
|---|---|
| `pnpm exec biome check .` | ok (the same 3 pre-existing warnings) |
| `pnpm turbo run typecheck` | 88/88 |
| Static guards from `ci:verify`, incl. `lint:e2e-tags`, `lint:e2e-portfolio`, `lint:bid-public-kit`, `lint:staff-list-template`, `lint:legal-names` and `lint-queue-registry` | 31/31 pass |
| `bid.proxy-rules.integration.test.ts` | 16/16 |
| `packages/bidding-runtime` | 139 passed (this count includes #1716's new suspension tests) |
| `packages/persistence` (real Postgres) | 1180 passed, 19 skipped |
| `apps/api`, whole suite incl. integration | 794 files, 8141 passed, 1 skipped |
| `apps/worker` | 2622 passed, 572 skipped |
| `packages/db` | 1164 passed, 438 skipped, and 5 failed in `backfill-collection-reminder-keys.integration.test.ts` |

The 5 `packages/db` failures come from leftover rows in a database that the api and worker suites had just used. On a freshly migrated database that file passes 7/7. No code in this PR touches it.

Not run: e2e, the web build, `packages/domain` (unchanged since the last recheck, which passed), and `ci:auth-terraform-env` (it needs the external infra file).

Verdict: SHIP

## CI fix

CI job `worker-role-contract` failed with `syntax error at or near "::"` in `DrizzleBidRepository.updateProxySettingsForBidderOnLot`.

**Root cause.** The `maxAutoBidSetAt` expression interpolated `settings.maxAutoBidAmount` into a raw `sql` fragment followed by `::numeric`. Drizzle drops an `undefined` interpolation instead of binding a parameter, so the statement became `... IS NOT DISTINCT FROM ::numeric`. The worker role-contract probe guessed its arguments by name and passed a plain string for `settings`, which made the field undefined.

**Change.**
- `drizzle-bid.repository.ts`: the value is normalised with `settings.maxAutoBidAmount ?? null` and bound as a real parameter, so the SQL stays well formed.
- `worker-store-role-contract.integration.test.ts`: the probe now has real `ARGUMENTS` for this method, so it exercises the intended statement.
- New `apps/api/src/repositories/drizzle-bid.update-proxy-settings.integration.test.ts` (real Postgres): checks that `maxAutoBidSetAt` moves only when the maximum changes, and that a missing maximum no longer produces a syntax error. It fails without the repository change.

**Verified locally** (Postgres 16): tsc for persistence, api and worker; `biome check .`; the repo `lint:*` guards; the worker role-contract suites (577 tests); the API bid repository suites, with `--maxWorkers=2`.
