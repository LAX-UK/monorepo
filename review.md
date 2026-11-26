Verdict: FIX FIRST

# Review: #1746 Bid client fixes (sale bar, outbid chip, held payment, maximums)

CI: all checks green. Route middleware for `POST /lots/:id/absentee-bids` matches `POST /bids`
(auth, onboarding, kill switch, buyer role, KYC gate, legal entity, rate limit), and the new path
goes through `BidService.placeBid`, so anti-sniping, the saleroom on-block gate, sale mode,
eligibility, anti-shilling, events and notifications are the normal ones. Double submit cannot
place two bids: the second call meets `already_leading`. The held-payment change only rewrites the
`blocker` copy field; `state` stays `in-review`, so nothing becomes payable.

## Must fix

1. P1 `packages/bidding-runtime/src/absentee-bid.service.ts:238` - the next bid is recomputed here
   (`currentPrice + increment`) instead of using the domain `nextBidAmount(lot)`. For a sealed lot
   it places a sealed bid of starting price + increment while the bidder authorised a higher
   maximum (sealed lots run no proxy, so the maximum is ignored and the bid can lose below the
   amount the bidder agreed to). For a Dutch lot the amount can never match and the refusal reads
   "must match current dutch price". Fix: place on an open lot only for `english` / `buy_it_now`;
   refuse other auction types with a clear code; use `nextBidAmount` / `amountRefusal` from
   `@auction/domain`.

2. P1 `absentee-bid.service.ts:90` with `:238` - the lot is read before about eight awaited gates,
   then the amount is fixed from that stale price. This path is hit mainly at the moment a lot
   opens, which is exactly when absentee replays move the price, so the pipeline refuses with
   `amount_invalid` although the maximum still covers the next bid. Fix: re-read the lot just
   before placing and retry once on an amount refusal while the maximum still reaches the new next
   bid (or let the pipeline choose the opening amount inside the locked transaction).

3. P2 `absentee-bid.service.ts:254` - the refusal drops `details` (and `BidPlacementError` has no
   `details`), so a typed `amount_invalid` or `over_limit` reaches the dialog without
   `nearestValidAmount` / `remaining`. Also `maximum_below_next_bid` is not a typed code, so the
   dialog shows the raw message with an unformatted "41000.00". Fix: carry `details`, raise the
   typed `amount_invalid` refusal with `nearestValidAmount`.

4. P2 `absentee-bid.service.ts:257` - returns `placed.value.id`, which is the last row created; when
   a rival maximum answers, that is the rival's bid id. The client is told "maximum set" with no
   outcome. Fix: return the bidder's own bid and whether they lead (`leading | outbid`), and show
   it in the dialog.

5. P2 `apps/web/src/lib/auth/auth-session-provider.tsx:61` - `fetchCurrentBffSession` returns null
   for any non-OK answer (5xx during a deploy, 429). A signed-in organisation member then loses the
   account choice silently and the next bid is placed for the default account. Fix: forget only on
   a definite signed-out answer (401 / empty session), never on an error.

6. P2 `apps/web/src/lib/navigation/ended-lots.ts:47` - a lot enters `ledLotIds` and only leaves when
   the lot page says so. After the bidder leaves the lot page (client navigation) and is outbid,
   the refreshed account facts say outbid but the chip stays hidden until a full reload. Fix:
   remove the lot when the lot page unmounts, or only override facts read before the signal.

## Should fix

7. P3 `absentee-bid.service.ts:182` - the opening race the PR describes still exists the other way:
   lot read as scheduled, opens and replays, then `insertScheduled` parks a row nobody bids. Re-read
   the status after insert and replay that row if the lot is now active.
8. P3 no idempotency key reaches the open-lot placement; a retried request after a lost answer
   gets "You are already the highest bidder". Pass the client key as `internalPlacementKey`.
9. P3 `apps/api/src/container/create-user-route-services.ts:119` - the document request is looked
   up for the viewer; for an organisation hold the request may sit with another person. Confirm.
10. P3 `RecordFigure.hiddenNarrow` only works with `figuresNarrow="all"`, so `bid-row.tsx` switches
    modes per row. Make `hiddenNarrow` respected in both modes.
11. Tests: the open-lot tests are all mocks. Add one integration test through the real pipeline:
    rival with a higher maximum (bidder outbid at once), and a price move between read and place.

## Design and copy

- Refusal copy shows an unformatted amount ("41000.00"); use the dialog's money format.
- "Nothing to send yet" and the new body read well and match the held-payment chip.
- Phone sale bar and desktop banner now count from the same function and the same page of lots.

## Final recheck

Verdict: SHIP

Rechecked at 03e4160fd (fix commit 930221c41 plus a merge of main). CI green; the two new
integration tests ran against Postgres in `api vitest (1/2)` (19 tests in
`bid.proxy-rules.integration.test.ts`, not skipped). The fix commit touches 22 files, all in scope,
no stray files.

Verified:
- 1/2: `withOpeningBid` (place-bid-pipeline.ts) runs after `findByIdForUpdate`, uses domain
  `nextBidAmount`, refuses non english/buy_it_now with typed `maximum_not_available`. The limit guard
  still checks the maximum (`committedAmount`), `already_leading` still applies.
- 3: typed `maximum_below_next_bid` with `nextBidAmount`; `details` now carried; dialog notice offers
  the amount, formatted.
- 4: own bid found by placement key (`bidRepo` is wired); position leading/outbid returned.
- 5: only 401 or an empty session clears the account choice; 5xx/429 keep it. Test covers it.
- 6: lead marks dropped when account facts are replaced; accepted edge is reasonable.
- 7/8: re-read after insert then replay; replay claims each row once and bids with
  `absentee:{row}` key, so no double placement; no outer transaction, so no lock-order deadlock.
- 9: the documents blocker only comes from the payer's own check, so the viewer lookup is right.

Follow-ups (not blocking):
- P3 `drizzle-absentee-bid.repository.ts:158` `markLost` has no status guard. With the new
  request-thread replay running beside the opening replay, one replay can mark a row lost after the
  other executed it (the bid stands, the row reads "lost"). Guard on `status = 'scheduled'`.
- P3 the web absentee writer (`apps/web/src/lib/data/http/absentee-bid.ts`) sends no
  Idempotency-Key and ignores `position`, so the durable key is always random and the dialog still
  says "maximum set" when the bidder is outbid at once (same as the POST /bids path today).
