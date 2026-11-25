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

## Final recheck

Verdict: SHIP

Head 62b832f73. I ran the touched tests: web 24/24, API runner 7/7, ws 17/17, worker lifecycle 17 (7 skipped), validators 12/12.

- Finding 1 is fixed. `activate()` returns whether this call made the lot active, and the tick and the activate job both go through it. If a run loses the row lock, it sends nothing: no `lot_opened` and no watchlist notice. A new runner test covers this.
- Finding 2 is fixed. `lot_opened` now carries `endTime`, and the gateway adds `serverNow`. The page applies the event without reading the lot. It only acts on a lot it holds as scheduled, so an open or ended lot is never moved back (tested). Only a publisher that names no close triggers one read. `serverNow` only asks the clock sync to measure again, at most once every 30 s, against `/api/bff/time`; the value comes from the gateway, so a publisher cannot set the clock.
- Finding 3 is fixed. The gateway returns after sending `lot.opened`, so the event goes out once.
- Finding 4 is fixed. The reporter is memoised, `clearNotice` keeps the old array when nothing is removed, and `refreshFromServer` is stable behind a ref. I ran the new tests against the old reporter and provider code: 4 fail, including "same object on every render" and "refreshFromServer is the same function". The new `lot-time-effects` test does not catch the bug on its own, because it mocks a stable `refreshFromServer`; the provider and reporter tests do.
- Finding 5 is fixed. The notifier is a required constructor argument.

Remaining (LOW, follow-up): `notifyLotOpened(a)` publishes `a.endTime` from the lot as read before the row lock. In a tick that works through many lots, that read can be seconds old. If staff move the close in that window, the event carries the old close, and its `openedAt` stamp is newer than the page's last read, so the page shows the old close until the next 15 s resync corrects it. The server still decides the close. Fix: return the locked row from `activate()` and publish from that row.
