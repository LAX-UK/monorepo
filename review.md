Verdict: FIX FIRST

PR #1737, Show pre-sale maximums on My bids and the lot's Bidding tab. Independent review against head of fix/absentee-maximum-visibility.

## Privacy and security: clean
- GET /lots/:id/scheduled-maximums is refused (403) for anyone without auction.manage, the same capability the lot bids read uses for bidder identity; no-store cache. Clients, rivals and finance staff cannot read it.
- /users/me/absentee-bids reads only the caller's rows (user_id = session user), the same breadth as /users/me/bids.
- /users/me/account/absentee-bids reuses accountBidScope: owner/admin see the account, buyer agent only their own, finance refused. Tested.
- uniqueBidders and scheduledMaximums are only on the admin metrics routes (requireAdminDashboard); the public lot view is unchanged. Counts only, no amounts.

## Findings

1. P2, "Edit maximum" is a dead end for a scheduled maximum. apps/web/src/lib/bid/my-bid-status.ts:79 maps the row to "maximum-set", whose action is "Edit maximum". There is no route to change or cancel an absentee bid (bidding.routes.ts has only POST /:id/absentee-bids), the lot page does not read the existing one, and a second POST fails with 409 "An absentee bid is already scheduled" (packages/bidding-runtime/src/absentee-bid.service.ts, absentee_duplicate). Scenario: the bidder taps Edit maximum, enters a higher figure and gets an error. Fix: give scheduled maximums a truthful action ("View lot") until replace/cancel exists, or add replace semantics for a scheduled row, and add a test for the action label.

2. P3, a failed read looks like "none". apps/web/src/lib/admin/lots/load-lot-bids-page.ts:31 catches every error to [], and the section is hidden when empty (lot-bids-tab-board.tsx:201). Meanwhile the lot overview says "incl. N scheduled maximums". Scenario: an API 500, or staff without auction.manage (Read-only, saleroom clerk), see Bidders 2 incl. 1 scheduled maximum but no rows and no explanation. Fix: tell a 403 apart from a failure; show the kit's error state on failure. Also decide whether Read-only should use readOrWrite("auction.manage").

3. P3, rows that are never replayed stay "scheduled". Replay only runs on activation, but schedule also accepts lots that are already active (packages/bidding-runtime/src/absentee-bid.service.ts:94). A maximum left in the opening race stays scheduled. My bids shows it as "Maximum set" on a live lot and then "Not won" with "your maximum" after close, and admin counts the person as a bidder. The bug is older than this PR, but this PR makes it visible. Follow-up: refuse, or replay at once, when the lot is active.

4. P3, the repository SQL is untested. listScheduledForBidder, listScheduledForBuyerAccount (sale subquery) and summariseScheduledForSale (packages/persistence/src/repositories/drizzle-absentee-bid.repository.ts:64-110) only meet mocks. Add a DB integration test that covers the status filter, the sale filter and the distinct count.

5. P4, summariseScheduledForSale returns `bidders`, and nothing reads it. Drop it or use it. listScheduledForBidder filters on user_id with no index on that column. Add a partial index (user_id) where status = 'scheduled'.

6. P4, the route test (apps/api/src/routes/lots.scheduled-maximums.routes.test.ts) has no case for staff without auction.manage (for example a finance role), so nothing checks that they get 403.

## Duplicates and counting: correct
- Executed, lost, cancelled and voided rows are excluded (status = 'scheduled'), so a replayed maximum shows once, as its bid.
- uniqueBidders is a Set union of bid bidder ids and absentee user ids, so nobody is counted twice.
- In the brief "executing" window the row shows neither way. That is acceptable.

## UI
Uses the staff-ui kit (RelatedRecordsSection, StatusBadge, PersonCell, StaffMoney, StaffDate, rowActionsColumn), matching the Bids section. "opens" now gives the time in the sale's zone. Online bids stay separate from "Scheduled maximums". Copy is truthful apart from finding 1.

## SOLID
DashboardQueryService takes a narrow Pick port. The read methods sit on the absentee repository, and the mapper keeps placed bids and maximums separate. Fine.
