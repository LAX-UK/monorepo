Verdict: FIX FIRST

# Review of #1747: masked paddle in the public bid history

Reviewed against the owner decision of 26 Nov (masked paddle "Paddle ••47", screen readers hear "Paddle ending 47", "You" for own bids, "Online bidder" with no paddle, staff keep full identity, sealed lots never labelled). There is no separate design page for this change in `lax-rollout-files/ref/`.

## Privacy: passes

- Public `/lots/:id/bids` (non-staff branch), `/lots/:id/bid-history` and the per-viewer `bid_placed` frames carry only the two-digit `paddleEnding`. No full paddle, registration id, rival user id or legal-entity id reaches them. The reader returns `paddleNumber` only to `resolvePaddleEndings`, which keeps `n % 100`.
- Staff detection is server-side (`roleHasCapability(viewerRole, "auction.manage")`). Neither route sets a shared cache, and the web reads history live (`useLotPublicHistory`, React `cache` is per request).
- Sealed lots while open: both senders publish the sealed frame with no bid, and both HTTP reads return empty before the resolver runs. The ending is never computed.
- The web parser drops anything that is not exactly two digits (`public-bid-history-parse.ts`).
- Info, accepted by the owner: an ending stays the same on every lot in a sale. With channel, time and amount, one person can be followed across a whole sale (before this, the public `bidderRef` was per lot). Approved room display screens show the leader's full paddle, so anyone watching both can unmask that bidder.

## Findings

1. **P2: a paddle lookup failure drops the whole price frame.** `apps/api/src/infrastructure/redis-notification.sender.ts:37` and `apps/worker/src/bidding/worker-bidding-infra.ts:79` await `resolvePaddleEndings` before `publish`. If that read throws (a pool timeout or a database blip), `BidNotificationCoordinator.runBestEffort` swallows the error and no `bid_placed` is published. Every watcher misses the new price and next bid until the next event. It also adds a database round trip ahead of every publish on the hot path. Fix: make the resolver fail soft (catch, log, return `NO_PADDLES`) so a frame is never lost over a label, and add a sender test for a throwing reader.

2. **P2: the realtime `paddleEnding` has no consumer.** No web code reads `ParsedBidUpdateFromRealtime.paddleEnding`. The lot page refetches `/bid-history` on each revision, and the drawer reads `/bids`. The field costs one query per bid frame (finding 1) for nothing. Fix: either remove it from the senders and validators (simplest; the history refetch already shows the label), or wire it into a live consumer and test that.

3. **P2 (needs a decision): sealed lots show endings once closed.** `apps/api/src/services/lot/lot-public-api.ts:85-92` and `:140-146` hide history only while a sealed lot is `active`. After close, `/bid-history` and `/bids` return every sealed bid with its `paddleEnding`, which shows who bid what. The brief says "sealed lots never show labels". Fix: if that holds after close as well, pass no reader (or return `paddleEnding: null`) when `lot.auctionType === "sealed"`, and add a test.

4. **P3: "Online bidder" contradicts room and phone bids.** Paddles are assigned at room check-in (`sale-registration.ts:44`), so a phone bid, a clerk bid or a room bid without a resolved paddle renders as "Online bidder" next to "Phone · 2 min ago" or "Room · …". The tests' own fixtures show this (`lot-bid-history.test.tsx` 240.00 row; `lot-history-rows.test.ts` phone row). Fix: use a channel-neutral "Bidder" fallback, or have the domain pick "Online bidder" only when `channel === "online"`. Put the wording in `@auction/domain` next to `maskedPaddleLabel`, so the drawer and the lot page share it.

5. **P3: worker database grant and probe.** The worker builds `DrizzleBidderPaddleReader(db)` with `DATABASE_URL_WORKER`. `packages/db/src/migrate-roles.ts` grants `worker_app` nothing on `sale_registration`, and the reader is created outside `createWorkerRepositories`, so `worker-role-contract` never probes it. With `ABSENTEE_REPLAY_OWNER=worker`, the read fails with 42501 and, through finding 1, drops the frame. (The existing `DrizzleSaleRegistrationBidReader` has the same gap, so local replay may already be unusable.) Fix: column-level `SELECT (sale_id, user_id, buyer_legal_entity_id, paddle_number)` for `worker_app` plus a role-contract probe, or drop the worker read (finding 2).

6. **P3: stale comment.** `apps/api/src/routes/lots/detail.routes.ts:41` still says the read "names no bidder, paddle or account".

7. **Info: the resolver ignores registration status.** `drizzle-bidder-paddle.reader.ts` does not filter on status, so a withdrawn or rejected registration that still holds a paddle labels its earlier bids. This is harmless but undocumented; say so in the port comment or filter on `approved`.

## Correctness checks that pass

- The registration is matched on (sale, user, buyer legal entity) through the unique key `sale_registration_user_sale_entity_uid`, so the lookup is indexed. The same person bidding as another entity resolves to null (tested).
- Clerk and telephone bids resolve to the bidder's paddle (`bidOwnerUserId` prefers `placedByUserId`). Proxy auto-bids carry the bidder's account, so they resolve the same way.
- A paddle assigned after a bid relabels that earlier bid on the next read, because the lookup runs on read and is not stored on the bid. The label is consistent across rows; this is by design.
- One batched read per HTTP request and one per frame, so there is no N+1.

## Design

- The label, the sr-only name, "You" and the tokens (`text-lax-fg`, `sr-only`, `rounded-lax-badge`) match. The grid column is `minmax(0,1fr)`, so there is no layout shift at 375px. Small polish: `tabular-nums` on the ending would line the digits up.
- Inconsistency: the saleroom display feed labels non-leader rows "Bidder" (`saleroom-display-bid-feed.tsx:22`), while the lot page uses "Online bidder" or "Paddle ••NN". Pick one family wording (see finding 4).
- The dashboard drawer used to tell bidders apart by `bidderRef`. Rivals without a paddle now all read "Online bidder", which is a small loss of distinction there.

## Tests and CI

- The domain, validator, resolver, lot service, history row, parser and component tests are meaningful and would fail without the change. Missing: a sender test (a throwing reader, and the ending on the published frame), and a test for a closed sealed lot.
- `gh pr checks 1747`: 33 pass. build, test, browser-gates and home-lighthouse were still pending at review time.

## Final recheck

Verdict: SHIP

Rechecked at ba27bc727. Merge once CI is green; most jobs were still pending at recheck.

- **Findings 1, 2 and 5 are fixed.** `paddleEnding` is gone from `lotRealtimeBidRecordSchema`, `bidPlacedFrameForViewer`, `bidPlacedRedisMessageToBidUpdate`, the hand parser in `lot-bid-update.ts` and `realtimeBidRecord`. Both senders publish with no registration lookup, and the worker and API containers no longer build the reader. The Zod schema and the hand parser stay in step: the field is removed from both, and the schema's `.strip()` drops it if it ever reappears. The public-bid test now asserts that a socket carries no `paddleEnding`. The reader is used only by the API catalogue repos, as `api_app`.
- **Finding 3 is fixed.** `paddleSaleId(lot)` returns null for sealed lots, and both `listPublicBidHistory` and `listBidsForPublicApi` use it (`lot-public-api.ts:96` and `:156`). Sealed lots never look up a paddle, open or closed, in the non-staff `/bids` read as well. A test covers the history read only (see the remaining items).
- **Finding 4 is fixed.** The fallback is `UNPADDLED_BIDDER_LABEL = "Bidder"` in `@auction/domain`, shared by the lot page and the drawer. It also matches the saleroom display wording.
- **Finding 6 is fixed.** The comment in `detail.routes.ts` is accurate now.

Remaining (non-blocking):
- No test covers `/bids` on a closed sealed lot. Add one, so `listBidsForPublicApi` keeps returning null endings and makes no lookup.
- `lot-history-rows.ts`: the constant `ONLINE_BIDDER` now holds "Bidder"; rename it `UNPADDLED_BIDDER`.
- On sealed lots, staff `/bids` rows also carry a null ending. This is harmless, because staff screens use the admin reads.
