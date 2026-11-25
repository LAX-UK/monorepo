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

## Final recheck

Verdict: FIX FIRST

I rechecked PR #1737 at head 1571bfb90, which carries the fixes listed in the PR body under "Fixes after review".

### Findings 1 to 6
1. Fixed. My bids now gives a waiting maximum the action "View lot" (SCHEDULED_MAXIMUM_ACTIONS), and a test covers it. A second maximum replaces the waiting one. The replace happens only after every eligibility gate has passed (suspension, identity, account status, authority, registration, limits), and the limit check leaves out the same lot, so a replace is never refused by mistake. The UPDATE is keyed on lot, user, buyer account and status 'scheduled', so it cannot touch another person's or another account's maximum. The integration test proves this. Once the lot is live, a second maximum still gets a 409.
2. Fixed. The read now returns ok, forbidden or error. The page shows the kit's AccessDeniedState for forbidden and its ErrorState for error, and the loader no longer catches every error to an empty list.
3. Left as a follow-up, as the PR body says. Accepted.
4. Fixed. A DB integration test covers member and sale narrowing, the status filter, the count and replace-only-theirs. The cases share state in order, which is acceptable.
5. Fixed. The unused bidder count is gone. The builder skipped the user_id index with a reason, which is acceptable.
6. Fixed. A test now checks that Read-only and Cataloguer get 403.

### New issues from the replace
A. P2, replacing a maximum can race the opening replay. The service checks that the lot is scheduled once, at the start of the request (packages/bidding-runtime/src/absentee-bid.service.ts:197). The UPDATE (packages/persistence/src/repositories/drizzle-absentee-bid.repository.ts:108) does not check the lot's status. Replay reads its list of maximums once, then claims and bids them one by one, using the amount from that list (absentee-bid.service.ts:234 and :253).

Scenario: at the opening, replay has already read the list. The bidder lowers their maximum from £9,000 to £5,000 and gets a success. The saleroom then bids up to £9,000 for them. A raised maximum goes the other way: the bidder is told £12,000 and can lose the lot at £9,001.

Fix:
- Add `lot.status = 'scheduled'` to the UPDATE, for example `lotId IN (select id from lot where id = $1 and status = 'scheduled')`. A replace after the opening then falls through to the 409.
- In replay, read the amount and placedAt again after claimExecuting, or have the claim return the row, and bid from that.
- Add a test that a replace is refused once the lot is active.

B. P3, a replace leaves no record of the old maximum. The UPDATE overwrites maxAmount and placedAt. It writes no audit entry or event, and keeps no copy of the earlier amount. Before this change the row never changed, so the row itself was the record. Now staff cannot answer "I left £9,000". Fix: in one transaction, mark the old row cancelled (cancellationReason 'replaced') and insert a new one. That uses columns the table already has, and every list still reads only 'scheduled'. Otherwise, write an audit or domain event that holds both amounts.

C. P4, the roles named on the access-denied state are hard-coded (apps/web/src/components/admin/lot-detail/lot-bids-tab-board.tsx:229). "Administrator" and "Sales manager" are the right roles today, but the list is not derived from the capability matrix. Saleroom clerks hold bids.read, not auction.manage, and cannot see maximums before the opening. That is a product decision to confirm.

No regressions found elsewhere. The sale metrics wiring was renamed to countScheduledForSale consistently.

## Second recheck

Verdict: SHIP

I rechecked PR #1737 at head 50dd4fcb9. Compared with 1571bfb90, the PR's own changes are commits 3496d4ae0 and 50dd4fcb9. The auth files in the range diff came in with the merge of main and are not part of this PR.

### The opening race is closed
- replaceScheduledAmount runs in one transaction:
  1. `SELECT lot … WHERE id = $lot AND status = 'scheduled' FOR UPDATE`.
  2. Close the caller's scheduled row (voided, reason 'replaced', cancelledAt).
  3. Insert a new scheduled row.
- Opening is a status update on that same lot row. Postgres serialises the two:
  - If the replace holds the lock, opening waits until the replace commits, so replay, which runs after activation (create-lot-lifecycle.ts:94), reads only the new row.
  - If opening wins, the FOR UPDATE re-checks the WHERE under READ COMMITTED, sees `active`, and returns null. The bidder then gets the 409.
- Replay does not need to take the lot lock itself, because no replace can commit once the lot is active.
- Skipping a re-read after claimExecuting is correct. Amounts are never edited any more, and claimExecuting only claims a row whose status is 'scheduled' (repository :173). A replaced row therefore cannot be claimed, and the new unit test covers that.

### Other checks
- Deadlocks: the replace locks the lot first and only then touches absentee_bid. Bid placement in replay holds the lot lock only while the lot is active, when the replace's SELECT returns nothing and takes no further locks. No lock cycle.
- Unique index: it covers status 'scheduled' only. The old row is voided before the insert in the same transaction, so the insert cannot conflict. Two concurrent replaces are serialised by the lot lock.
- Exposure and every list read 'scheduled' only, so a voided row drops out of all of them.
- Audit trail: the old amount stays on its voided row with the reason and the time. The integration test checks this, and that the replace is refused once the lot is active. No domain event is emitted; first scheduling never emitted one either, so the two are consistent.
- Role labels now come from staffRolesGranting(SALES_ACCESS) and the role registry. Today they give Administrator and Sales manager, which matches the API.

### Remaining (P4, not blocking)
- The API checks the literal "auction.manage", while the page names roles from SALES_ACCESS, which also includes platform.admin.full. The two give the same roles today. Exporting one shared requirement for both would stop them drifting apart.
- Follow-up from earlier, still open: a first maximum inserted while the lot is opening, or on a lot that is already live, is never replayed. The first insert does not take the lot lock.
