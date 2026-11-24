# Review: PR #1713, one public projection of a bid on every buyer-facing path

Reviewed head `3dc7d1cc` (base `8b428be1`). This was an independent adversarial review.

## Summary

The PR fixes audit findings **bid-journey P0-1** (the websocket `bidUpdate` carried the leader's proxy maximum and account ids to every viewer) and **bid-journey P0-2** (the `POST /bids` and `PUT /lots/:id/auto-bid` answers, and their idempotent replays, returned a competitor's proxy row).

**About the auth-account audit.** P0-1 there is backup codes returning 409 under the at-rest envelope. P0-2 there is the BFF rate-limit bucket shared by every visitor. Neither is about bid projection. This PR does not touch them and does not claim to. They are still open.

**What the fix does**

- One browser-safe projection, `toPublicBid` (validators), plus server helpers in bidding-runtime: `publicBidForViewer`, `realtimeBidRecord` and `lotBidderRef`, which moved here from api/lib.
- Both Redis publishers send a record chosen field by field.
- The record schema now uses `.strip()`.
- The ws gateway builds each socket's frame with `bidPlacedFrameForViewer`. The room gets an anonymous frame. The bidder's own sockets, the displaced bidder's sockets and staff each get a frame of their own.
- A `bid_placed` message that fails the contract is dropped.
- Fresh and replayed HTTP answers are both projected for the caller.
- `GET /lots/:id/bids` uses the same projection.

**Assessment**

- The layer is right. Projection happens at the outward boundary: the HTTP application services and the ws gateway. The publishers also minimise what goes onto Redis, as defence in depth.
- Bid placement, the stored rows and the idempotency cache are unchanged, and the cache is server-side only.
- No other bidder's maximum, step, legal entity, clerk or telephone booking reaches a buyer on any path I traced.
- The bidder still sees their own maximum over HTTP, and their own step over ws.
- Staff keep what the clerk console and the admin bid tab need.

Tests fail without the fix, every suite passes with it (including the API integration suites against real Postgres and Redis), and all guards are green. The findings below are non-blocking.

## Findings

1. **Two field lists for the "own row" rule (design, low).**
   - **Where:** `packages/validators/src/public-bid.ts:59-72` (`toPublicBid`) and `packages/validators/src/lot-realtime-events.ts:118-145` (`bidPlacedFrameForViewer`), with `packages/bidding-runtime/src/bid/public-bid-projection.ts:35-44` (`realtimeBidRecord`) as a third.
   - **What is shared:** the ownership decision (`bidOwnerUserId`, `isViewersBid`).
   - **What is not:** which extras the owner gets is written twice. HTTP gives the owner `placedByUserId`, `maxAutoBidAmount` and `autoBidStepAmount`. The ws frame gives `placedByUserId` and `autoBidStepAmount`, and never the maximum, because `realtimeBidRecord` drops it before Redis.
   - **Why it is not a leak today:** the wire shapes really do differ (the ws frame has `bidderId` and no `lotId`, `isWinning` or `createdAt`), and the ws side is stricter.
   - **Failure scenario:** a later change adds an owner-only field, say `buyerLegalEntityId` for "bidding as X", to one list and not the other. Or someone "fixes" the ws frame by adding `maxAutoBidAmount` to `realtimeBidRecord`, which would put every leader's maximum back on Redis for the gateway to filter.
   - **Fix:** either a short comment on `realtimeBidRecord` saying the maximum must never be added (the gateway cannot send it only to its owner without it being on the channel), or a single `ownBidExtras(bid, viewer)` helper in `public-bid.ts` that both projections spread.

2. **The anonymous frame overloads `bidderId`, so parsed `placedByUserId` can hold a bidder reference (low).**
   - **Where:** `lot-realtime-events.ts:133` sets `bidderId: owner ?? bidderRef`. The shared parser `lot-bid-update.ts:89-105` then sets `placedByUserId: placedBy ?? bidder`.
   - **Failure scenario:** on an anonymous or other bidder's frame, the browser's `ParsedBidUpdateFromRealtime.placedByUserId` is the 16-hex reference, not a user id.
   - **Why it is harmless today:** every current consumer only compares it with the viewer's own id (`my-bids-live.ts`, `auto-bid.ts`, `user-bids.ts`), and that comparison fails closed. A future consumer that treats it as a user id, for example to look up a name, would be wrong.
   - **Fix:** in the parser, when `bid.isViewerOwn === false` and there is no `placedByUserId`, leave `placedByUserId` undefined, or expose `bidderRef` and `isViewerOwn` on the parsed type. This can be a follow-up.

## Nits

- `apps/ws/src/handlers/socket-handler-registry.ts:176-178`: `canSeeBidders` is a snapshot taken at `joinLot`. If staff lose the capability, they keep bidder ids on that socket until they rejoin or are revoked. This matches the existing `isAdmin` idiom, so it is acceptable.
- `apps/api/src/services/lot/lot-public-api.ts:146` (`listPublicBidHistory`) still decides "mine" with `bid.placedByUserId === viewerId` rather than `isViewersBid`. The result is the same, but reusing the helper would keep one ownership rule.
- `apps/api/src/services/lot/lot-public-api.ts:93-98`: the staff branch (`auction.manage`) still spreads the whole row, including `clerkUserId` and `telephoneBookingId`. This is intended and was there before. A comment saying so would stop someone "fixing" it into the public path.
- **Test coverage:** no route-level or real-Postgres test drives a real proxy answer (`BidService` → `POST /bids` → JSON body). The projection is a pure function applied in the application service, and the route only wraps `data`, so the unit tests are adequate. An end-to-end assertion in `bid.concurrency.integration.test.ts` or a route test would still lock it in.
- **Gateway membership:** `emitBidPlaced` reads this node's in-memory membership. With a cluster adapter, remote sockets would get the anonymous frame. That fails safe, never open, and the comment says so. No Socket.IO adapter is configured today.

## Checked and correct

- **Websocket path**
  - Both publishers (`redis-notification.sender.ts:33` and `worker-bidding-infra.ts:75`) send `realtimeBidRecord(bid)`, with no maximum, account, clerk or booking.
  - `.strip()` on the record and the default-strip outer object remove anything a careless publisher adds.
  - The gateway's frame is rebuilt field by field, never forwarded.
  - A non-conforming `bid_placed` is dropped.
  - The sealed path is unchanged: a marker only, and to admins only.
  - `viewer.outbid` goes only to the displaced user's room.
  - The room broadcast uses `except(tailored)`, so no socket gets two frames.
- **No other bid-carrying socket path.**
  - The gateway sends no join-time snapshot of bids.
  - `sale:*:saleroom` and `display` do not carry bid rows. They do carry `winnerId`, which the PR lists as a follow-up.
- **HTTP**
  - Fresh and replayed `POST /bids` answers are projected. The replay works through a JSON round trip.
  - `PUT /lots/:id/auto-bid` projects a placed bid (`"id" in value`; `AutoBidSettings` has no `id`) and returns the caller's own settings unchanged.
  - `GET /lots/:id/bids` uses `publicBidForViewer` for non-staff.
- **Other buyer-facing reads**
  - `GET /lots/:id/bid-history` uses amount, channel, time and "you" only.
  - The lot viewer state is scoped to the viewer and their account.
  - The dashboard and account bids are the caller's own or their account's.
  - Lot and sale reads and SSR do not embed bid rows. SSR fetches the same API routes with the viewer's token.
  - Outbid, won and lost emails carry no maximum.
- **No regression for bidders.** The web client stays consistent. A REST row's `bidderId` is `placedByUserId ?? bidderRef`, and the ws frame's `bidderId` is the user's own id on their own bids and the reference otherwise. Leader, "you" and outbid logic therefore all still work. `applyOwnBid` after a proxy answer now records the leader as a reference instead of a user id.
- **Staff**
  - The clerk console (`use-clerk-lot-live-price`) reads `placedByUserId`, which staff frames still carry.
  - `SALEROOM_ACCESS` covers `auction.manage`, `saleroom.operate` and `platform.admin.full`.
  - Paddle and telephone placement keep the full row behind their admin capability.
  - Every bid row has a non-null `bidder_id`, so a staff frame always has an owner and always parses.
- **Ownership:** `lotBidderRef` exists once, in bidding-runtime, and the old api/lib copy is deleted. Hashing stays server-only, and validators stays browser-safe (`lint:layers` and `lint:deps` pass).
- **Revert proof.** I reverted every non-test file to the base, keeping a `lotBidderRef` shim only so the test imports resolve:
  - `redis-bridge.test.ts`: 5 of 12 fail;
  - `bid-response-projection.test.ts`: 3 of 4 fail.

  This matches the PR description. The tree was restored afterwards and nothing was pushed.

## Commands run

```
git fetch origin pull/1713/head:pr1713 && git checkout pr1713            # 3dc7d1cc
pnpm install --frozen-lockfile
service postgresql start; redis-server --daemonize yes; createdb auction_ci
pnpm turbo run build --filter=@auction/db... && pnpm --filter @auction/db db:migrate && db:roles
pnpm turbo run build --filter=@auction/api... --filter=@auction/worker... --filter=@auction/ws... (deps only)   # 29 ok
(packages/validators)      vitest run --maxWorkers=2   # 68 files, 718 passed
(packages/bidding-runtime) vitest run --maxWorkers=2   # 19 files, 113 passed
(apps/ws)                  vitest run --maxWorkers=2   # 4 files, 25 passed
(apps/worker)              vitest run --maxWorkers=2 bidding   # 3 files, 16 passed (DB present)
(apps/api, DATABASE_URL+REDIS_URL set) vitest run --maxWorkers=2   # 790 files, 8091 passed, 0 skipped
(apps/web) vitest run --maxWorkers=2 src/lib/realtime src/lib/bid src/lib/data/http src/hooks src/components/lot-page   # 113 files, 519 passed
pnpm turbo run lint typecheck --filter validators,bidding-runtime,api,worker,ws,web   # 46/46 ok
pnpm exec biome check .            # clean (3 pre-existing warnings)
pnpm lint:deps lint:layers lint:client-boundary lint:test-mocks lint:z-schema-transform ci:identity-boundary; node scripts/lint-queue-registry.mjs   # all ok
# revert proof: non-test files checked out from 8b428be1 (+ lotBidderRef shim), then:
(apps/ws)  vitest run src/services/redis-bridge.test.ts                    # 5 failed
(apps/api) vitest run src/services/bidding/bid-response-projection.test.ts # 3 failed
git reset --hard pr1713
```

Verdict: SHIP
