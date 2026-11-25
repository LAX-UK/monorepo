Verdict: FIX FIRST

# Review: PR 1740 (lot page leaves "Opening..." when the server says active)

Head reviewed: fix/lot-page-opens-live. CI green.

## 1. Classifier (classify-lot-timer-state.ts)

The status-first rule is correct and matches the server. The bid pipeline accepts a bid when
`lot.status === "active"` and nothing else (packages/bidding-runtime/src/bid/place-bid-pipeline.ts:65,
sealed-bid.strategy.ts:10). It does not check startTime. So "active and the close is in the future means live"
is the server's own rule.

- scheduled: never live; past start it still gives msLeft 0 ("Opening..."). Correct.
- active: live when end > now. Extended still comes from `recentlyExtended`. Closing is unchanged
  because the end <= now check runs first.
- ended, cancelled, voided: decided by status before the clock. Unchanged.
- sealed, dutch, buy_it_now: same rule as the server. No new exposure.
- saleroom/hybrid: an active lot that reads as live still goes through `underSaleroomControl` in
  lot-lifecycle.ts, so a gated or clerk-run lot shows liveSaleroom/saleroomPaused and never the online Bid.
- Skew: if the shared clock is behind the server, the page now shows live with a slightly long
  countdown (it reads the shared clock). If the clock is ahead, the page shows "Opening..." until a
  read or the event arrives. Both are fine.

## 2. Does the new page-view test fail on main?

I ran it in a worktree with origin/main's classifier:
- `use-lot-page-view.opening.test.tsx` fails (expected 'live', received 'scheduled'). The classify.test.ts case also fails.
- With the PR's classifier, all 25 tests in the 4 touched web files pass.

BUT the test mocks the page clock to START - 500. In a variant with the page clock at START + 500,
main's classifier already moves to live once a read says active (that test passes on main). So main
only stays stuck when the page clock is before start. The page clock wakes at start + 1 ms on the
same shared clock that prints "Opening..." (use-lot-page-now.ts:25). "Opening..." itself means that
clock has reached start. The polling seen on test (finding 4) only runs when lifecycle msLeft <= 0,
which also needs the page clock past start. **So the diagnosis does not explain the observed bug.**
The fix is safe and worth keeping. Before closing the bug, open a lot on test with the network panel and
confirm the page leaves "Opening..." without a reload.

## Findings

1. MEDIUM: duplicate `lot_opened` (and, already on main, duplicate watchlist-starting notices).
   packages/lot-lifecycle-app/src/timed-lot-transition-runner.ts:58-71 and :89-102. Inside the
   transaction, `return` runs when the row is no longer scheduled. After that, notify runs anyway. Scenario: the tick and the
   delayed activate job (or two worker instances) both pass the outer check, and one loses the row lock.
   Both publish lot_opened, and both send watchlist "starting" notices. Fix: have the transaction return
   `activated: boolean` and notify only when it is true. Add a runner test for the lost race.

2. MEDIUM: herd on opening. lot-bid-history-provider.tsx:347. Every viewer calls
   `refreshFromServer` at the same instant: two no-store reads each (/lots/:id and /bids), with no
   jitter and no in-flight coalescing. A popular lot at sale start means 2N API hits in the same
   second, on top of the closing fetches. Fix: wait a random 0 to 2 s, skip it if a refresh is already in
   flight, or carry the public `status`/`endTime` in the event and read only if they are missing. Also pass
   `serverNow` to `browserClockSync().observeServerNow`, as onLotExtended already does.

3. LOW: apps/ws/src/services/redis-bridge.ts:195 sends `lot_opened` a second time to
   the room as the old `lotEvent`. No web client handles it (onLotEvent has no consumer). Return
   after `deliverLotLiveEvents` for `lot_opened`.

4. P1 (already on main, and the PR's "no 2 s poll" note is wrong): the closing/opening fetch back-off
   restarts at attempt 0 after every read. lot-time-effects.tsx:68 depends on `refreshFromServer`.
   That callback depends on `noticeReporter` (lot-bid-history-provider.tsx:275).
   `useLiveConnectivityNoticeReporterOptional` returns a new object on every render
   (live-connectivity-notice.tsx:73,80), and `clearNotice` always stores a new array (:36). Each read
   re-renders the provider, which recreates refreshFromServer and restarts the back-off. The page then asks
   every 4 to 6 s, never 10/20/40/60 s, for up to 10 minutes. With the 15 s resync that is about 16
   reads a minute, two requests each, which is about 32 calls a minute: what was seen on test.
   Every viewer at every close does the same. Fix: memoise the reporter, return `prev` when nothing was removed,
   and keep `refreshFromServer` in a ref so the effect depends only on `[closing, zeroAtMs]`. Add a
   test that a re-render does not reset the attempt.

5. LOW (SOLID): `ILotOpenedNotifier | null = null` as a trailing default parameter
   (lot-lifecycle-notification.coordinator.ts:27). If it is not wired, it silently does nothing. Make it required, as it is
   wired in the container anyway.

The payload is public-safe: lotId plus opened-at/serverNow, no bidder, no price. Delivery is room-scoped
(`lot:<id>` from the channel). Publish failures are logged and do not undo the opening (worker try/catch,
API runBestEffort). Tests are meaningful, apart from the clock assumption in section 2.
