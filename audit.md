# LAX Bid buyer journey: pre-launch audit

- **Audited:** `origin/main` at `c334af8f` (2026-11-24).
- **Method:** read-only. I traced the code paths by hand, reproduced two findings with scratch scripts run against the built workspace packages, and ran the existing unit tests.
- **Code changes:** none.

## Summary

The core integrity mechanics are sound:
- A bid and the lot close serialise on `SELECT … FOR UPDATE` of the lot, and both re-check status and end time under that lock.
- Money is held as `numeric(18,2)` and compared in bigint minor units.
- Buyer's premium uses integer BigInt maths.
- Stripe webhooks verify signatures and dedupe events inside the same transaction as the state change.
- REST reads mask the reserve, and sealed bids go to admins only on the websocket.

**Launch blocker (P0):** other bidders' secret proxy maximums leak through two paths:
- every `bidUpdate` websocket frame, which anonymous viewers receive;
- the HTTP response to `POST /bids` and `PUT /lots/:id/auto-bid`.

One minimum bid reveals the leader's ceiling. This defeats proxy bidding and invites seller-side bid-running.

**Also needing attention before launch:**
- Proxy tie-break and reserve bugs that give lots to the wrong bidder, or leave them unsold.
- Suspended users can keep bidding through standing maximums and absentee bids.
- The KYC threshold ignores the bid being placed.
- Ending a saleroom sale records lots that have bids as `no_sale`.
- Two payment-webhook edge cases can leave a second (double) payment unrecorded, or let a buyer pay an AML-held invoice.

| Priority | Count |
|---|---|
| P0 | 2 |
| P1 | 9 |
| P2 | 9 |

---

## Findings

### P0-1: The proxy maximum and bidder ids are broadcast to everyone watching a lot, including anonymous viewers

**Where**
- `packages/validators/src/lot-realtime-events.ts:14-24`: `lotRealtimeBidRecordSchema` ends in `.passthrough()`.
- `apps/api/src/infrastructure/redis-notification.sender.ts:20-40`: `notifyBidPlaced` passes the whole domain `Bid` as `bid`.
- `apps/worker/src/bidding/worker-bidding-infra.ts` (around lines 63-83) does the same for absentee and delegated bids.
- `apps/ws/src/services/redis-bridge.ts:136`: `io.to(room).emit("bidUpdate", payload)`.
- `apps/ws/src/handlers/socket-handler-registry.ts:159-177`: `handleJoinLot` lets any socket join `lot:{id}`, with or without a session.
- `packages/bidding-runtime/src/bid/proxy-auto-bid.resolver.ts:90-101`: the automatic counter-bid row is created with `maxAutoBidAmount: winner.ceiling`.

**Scenario**
1. A has a maximum of £500 and leads at £100.
2. B bids £110, and A's proxy answers at £120.
3. The `bid_placed` → `bidUpdate` frame sent to every viewer of the lot contains:
   - `maxAutoBidAmount: "500.00"`;
   - A's `placedByUserId` and `buyerLegalEntityId`;
   - when present, `clerkUserId` and `telephoneBookingId`.

**Proof**
- I ran a scratch script against the built `@auction/validators` dist.
- The input to `encodeBidPlacedPublicRedisMessage` was `{bid:{id, amount, placedByUserId:"u-leader", maxAutoBidAmount:"500.00", buyerLegalEntityId:"le-1"}}`.
- The encoded output still contained `"maxAutoBidAmount":"500.00","buyerLegalEntityId":"le-1"`.
- `redis-bridge.ts` forwards the payload without filtering it.

**Fix**
- Build an explicit public DTO in both senders, with only `id`, `amount`, `isAutoBid`, `placedVia` and `createdAt`.
- Change the schema to `.strip()` or `.strict()`.
- Replace user ids with the per-lot `lotBidderRef` that REST already uses. `viewer.outbid` already goes to the user's own room, so the lot-room event does not need `outbidUserId`.
- Add a test asserting that the encoded payload has no `maxAutoBidAmount` or `buyerLegalEntityId`.

### P0-2: The bid and auto-bid HTTP responses return the competitor's proxy row

**Where**
- `packages/bidding-runtime/src/bid/place-bid-pipeline.ts:348-349`: `lastBid` is replaced by the proxy resolver's output, which can be the leader's counter-bid.
- `packages/bidding-runtime/src/bid.service.ts:210`: `return ok(txOutcome.created)`.
- `packages/bidding-runtime/src/bid/idempotent-bid.executor.ts:119-130`: wraps the result as `{ data: bid }` and caches it for replays.
- `apps/api/src/routes/bids.ts:66-69` and `lib/bidding-route-response.ts`: return it without filtering.
- `apps/api/src/services/auto-bid.service.ts:144-160`: `PUT /lots/:id/auto-bid` takes the same path.

**Scenario.** B bids just below A's maximum. The 201 body is A's counter-bid row, which carries A's exact `maxAutoBidAmount` and account ids. This is a cleaner leak than P0-1: it needs no socket, and the cached idempotent replay serves it again.

**Proof.** By code reading: `resolve()` returns `bids.create({... placedByUserId: winner.bidderId, maxAutoBidAmount: winner.ceiling ...})`, and nothing between there and the route projects the row.

**Fix**
- Return the caller's own bid, projected as `toSafeBidRow` does (`lot-public-api.ts:68-84`), plus `{ outbidByProxy: true, currentPrice }`.
- Apply the projection before writing the idempotency cache.
- Add tests for the response shape when a proxy counter-bids, on both endpoints.

---

### P1-1: A plain bid equal to an earlier maximum takes the lead

**Where:** `packages/domain/src/bid-money.ts:74-76`, used by `proxy-auto-bid.resolver.ts:80-82`.

**Scenario**
1. A sets a £200 maximum and leads at £100.
2. B places a plain bid of £200.
3. The sort ranks A first because A's maximum is earlier, with B as runner-up at a £200 ceiling.
4. `settleProxyPrice` reaches `winnerCeiling === runnerUp`, and because the ceiling is not greater than the current £200 it returns `null`.
5. `resolve` therefore returns B's bid, and `markWinningBid` makes B the leader.
6. At close, A has no £200 row, so B wins the lot. Standard practice, and the sort's own intent, is that the earlier maximum wins.

**Proof.** Scratch script against the built `@auction/domain`: `settleProxyPrice({winnerCeiling:"200.00", runnerUpCeiling:"200.00", winnerStep:"10.00", currentPrice:"200.00"})` → `null`.

**Fix.** In the equal-ceiling case where the winner is not the initial bidder, create the winner's bid at the ceiling. Change the guard to "winner ≠ initial bidder, or settle price > current". Add a test for an incoming bid equal to the leader's ceiling; the existing tie test at `proxy-auto-bid.resolver.test.ts:143` uses £120.

### P1-2: A proxy maximum at or above the reserve never lifts the price to the reserve

**Where**
- `settleProxyPrice` returns `null` when there is no runner-up (`bid-money.ts:62-64`).
- `ProxyAutoBidResolver.resolve` never reads `lot.reservePrice`.
- The close step counts only bid *amounts* that meet the reserve (`clerk-lot-outcome.service.ts:129-140`, `findEligibleBidsForLotClose`).

**Scenario**
- The reserve is £500, and a sole bidder has a £1,000 maximum.
- The price sits at the opening bid, and the lot closes unsold, although the bidder authorised £1,000.
- With two bidders (A max £1,000, B max £400), A leads at £410 and the lot is also unsold.

**Proof.** Scratch: `settleProxyPrice({winnerCeiling:"1000.00", runnerUpCeiling:null, …})` → `null`. The close path reads only `amount`.

**Fix.** When the top ceiling is at or above the reserve and the settle price is below it, settle at `max(settle, reserve)`, capped at the ceiling. Add tests for both cases.

### P1-3: "Earlier maximum wins" uses the wrong timestamp, and raising a maximum keeps the old one

**Where**
- `packages/persistence/src/repositories/drizzle-bid.repository.ts:202-222`: `maxCreatedAt` is the earliest `created_at` of any of the bidder's rows on the lot, not the time the current ceiling was set.
- `drizzle-bid.repository.ts:246-260` (`updateProxySettingsForBidderOnLot`) rewrites the maximum on every row by that bidder on the lot. It is called from `apps/api/src/services/auto-bid.service.ts:130` when the bidder leads.

**Scenario**
- A bids at 09:00 with a £150 maximum.
- B sets a £300 maximum at 10:05.
- A raises to £300 at 10:10.
- A wins the tie on the basis of the 09:00 timestamp.

**Fix.** Record a per-bidder, per-lot `ceiling_set_at`, either in a proxy table or by inserting a new row when the maximum changes, and tie-break on it.

### P1-4: Suspended users keep bidding through standing maximums and absentee bids

**Where**
- Suspension is enforced only in the HTTP `requireAuth` middleware.
- `packages/bidding-runtime/src/bid-eligibility.rules.ts` has no rule on `suspendedAt`.
- `DrizzleAdminUserSuspender.suspendMany` (`apps/api/src/container/adapters/drizzle-admin-user-suspender.ts`) cancels nothing.

**Scenario**
- A suspended account's proxy maximum keeps answering other bidders; the standing-bid re-validation runs the same rules, so it passes.
- Its scheduled absentee bids replay in the worker (`apps/api/src/services/absentee-bid.service.ts:226` → `placeBid`).
- Either way, the suspended account can win lots.

**Fix**
- Add a `not_suspended` rule to `createBidEligibilityRules`, so it covers every channel.
- On suspension, clear the account's proxy maximums and void its scheduled absentee bids.
- Add tests for both.

### P1-5: The KYC threshold ignores the amount being bid

**Where**
- `apps/api/src/services/kyc/kyc-gate.service.ts:46-49`: `enforceThreshold(userId)` takes no amount.
- `packages/persistence/src/repositories/drizzle-kyc.repository.ts:259-272`: exposure is the sum of currently *winning* bid amounts only.
- `packages/bidding-runtime/src/kyc/evaluate-kyc-threshold.ts:24`: `exposureTotal >= thresholdAmount`.

**Scenario.** An unverified user with no exposure places a single £50,000 bid, or sets a £50,000 maximum. The default threshold is £1,000, and the bid is accepted. Strict eligibility is off by default in production (`resolveStrictBidEligibilityRollout`), so this threshold is the only KYC gate there.

**Fix**
- Pass the effective amount, `max(amount, maxAutoBidAmount)`, into the gate and test `existing + effective >= threshold`.
- Count open ceilings and scheduled absentee maximums as exposure.

### P1-6: Ending a saleroom sale manually closes active lots without settling them

**Where:** `apps/api/src/services/sale-status-transition.service.ts:82-106`, and the same pattern at around line 128.
- Lots that are `scheduled` or `active` are set to `ended`.
- The outcome is `l.winnerId ? "sold" : "no_sale"`, read from a list taken *before* the transaction.
- There is no lot lock and no settlement through `ClerkLotOutcomeService` or `runFinalizeLotTransaction`.

**Scenario.** A sale is ended while a lot is still active with bids. The lot has no `winnerId` yet, so it is recorded as `no_sale`. Its `is_winning` bid row stays, and no won or lost notices or invoice follow. A bid committed between the read and the update is also ignored.

**Fix.** Lock each lot and settle it through the normal finalise path. Alternatively, refuse to end a sale that has active lots with bids.

### P1-7: A second `payment_intent.succeeded` racing the first is consumed without an unapplied-money record (double charge left unrefunded)

**Where**
- `apps/api/src/services/stripe-webhook/payment-intent-succeeded.handler.ts:35`: `paymentRow` is read outside the transaction and without a lock.
- Lines 108-115 make the "paid twice" decision from that stale row.
- Lines 120-130 ignore `captured.captured === false` and return `{processed:true}`.
- `apps/api/src/services/payment/payment-capture.service.ts:60,79-84` returns `{captured:false}` when the row is already `captured`.

**Scenario**
1. A buyer pays the same invoice through two checkouts, for example a card session and "Pay several".
2. Both succeeded webhooks arrive together, and webhook B reads `pending` before webhook A commits.
3. B takes the capture branch. Its conditional update matches 0 rows, and `capture()` returns `{captured:false}`.
4. B returns success, and its event id is now claimed.
5. No unapplied-money task is raised, and `closeAfterCapture` deliberately leaves paid sessions to "their own succeeded event", which is the event that was just swallowed.

The money from B has been taken, and nothing in the system records it.

**Fix**
- After claiming the event, lock and re-read the payment row inside the transaction (`lockPaymentInTransaction` exists) and branch on the locked row.
- As a backstop, map `captured === false` (when the money is not already recorded) to `unapplied(..., "invoice_already_paid" | "invoice_cancelled")`.

### P1-8: Revoking a checkout does not expire open card Checkout sessions, so an AML-held invoice can still be paid and is captured (needs confirming in Stripe test mode)

**Where**
- `apps/api/src/services/stripe/stripe-payment-gateway.ts:343-384` (`revokeOpenCheckoutForPayment`) only finds sessions by PaymentIntent.
- Card checkouts have no PaymentIntent on the row until capture. `payment-capture.service.ts:139` says so, and `card-checkout.rail.ts:71` stores one only if the session returned one.
- So for an open session the function falls back to `paymentIntents.search` and expires nothing.
- The session ledger (`IPaymentCheckoutSessionStore`) has the session ids, but this path does not use it.

**Scenario**
1. The winner opens a card checkout.
2. An AML hold moves the payment to `requires_manual_review` through `checkout-orchestrator.ts:64-72,135`, and the revoke closes nothing.
3. The buyer completes payment with the Stripe URL they already have.
4. In the succeeded handler, `holdReason()` checks only identity and account eligibility, not AML.
5. `capture()` accepts `requires_manual_review`, so the held money is captured and fulfilment follows.

Buyer cancel, buyer default and the "Pay several" join share the same gap; those cases end up as unapplied money.

**Proof.** By code reading. This relies on current Stripe API behaviour, where a Checkout Session in payment mode creates its PaymentIntent only on confirmation. Confirm against Stripe test mode.

**Fix**
- Expire every unclosed session in the session ledger, reusing the `HeldInvoiceCheckouts.close` logic.
- In the succeeded handler, do not capture a `requires_manual_review` row that has no money attached; route it to hold or unapplied instead.

### P1-9: A sale with any voided lot never reaches `ended`

**Where:** `packages/lot-lifecycle-app/src/sale-lifecycle.service.ts:28`: `allTerminal` counts only `ended` and `cancelled`. `voided` (`packages/db/src/schema/lots.ts:35`, "no valid winner after anti-shilling re-check") is missing.

**Scenario.** One lot is voided at close, and the sale stays `active` indefinitely. Sale-level end jobs, results pages and reports that wait for `ended` never run.

**Fix.** Treat `voided` as terminal, and add a test.

---

### P2-1: Raising an auto-bid while leading ignores the acting organisation and skips the locked limit check

**Where:** `apps/api/src/services/auto-bid.service.ts:102-136` and `drizzle-bid.repository.ts:246-260`.
- Eligibility is checked for the *acting* account.
- The update rewrites every one of the user's rows on the lot, whatever their `buyer_legal_entity_id`.
- There is no `limitGuard.assertInTransaction`.

**Scenario.** A buyer agent leading for organisation X switches to their personal account and raises X's ceiling past X's limit. Two concurrent raises can also exceed the limit.

**Fix**
- Filter by `buyerLegalEntityId`.
- Require the acting account to match the leading bid's account.
- Run the limit guard in the transaction.

### P2-2: Two absentee schedules can both pass the organisation limit

**Where:** `apps/api/src/services/absentee-bid.service.ts:155-171`: `biddingLimitGate.check` (no lock) runs, then `insertScheduled`, outside a transaction.

**Impact.** Replay re-checks under the lock, so one schedule is later marked lost. Until then, the inflated exposure blocks the organisation's other members.

**Fix.** Do the check and insert in one transaction with `checkInTransaction` and the advisory lock.

### P2-3: Absentee replay order is undefined for equal maximums

**Where:** `packages/persistence/src/repositories/drizzle-absentee-bid.repository.ts:61`: `.orderBy(desc(absenteeBid.maxAmount))` only.

**Impact.** With equal maximums, the first absentee bid to be placed is decided by database row order, and it then wins the tie under P1-3.

**Fix.** Order by `maxAmount DESC, createdAt ASC`, and carry the absentee `createdAt` into the ceiling time.

### P2-4: The invoice hammer price is `lot.currentPrice`, not the winning bid (latent)

**Where:** `packages/validators/src/invoice-lines.ts:44`. The close's `setWinner` does not update `currentPrice`.

**Impact**
- **Sealed lots:** `currentPrice` stays at the starting price (`place-bid-pipeline.ts:286-289`), so a sealed winner would be invoiced at the starting price.
- **Anti-shilling close:** when the close picks a lower eligible bid, the buyer is billed the excluded, higher amount.
- **Why it's latent:** `ENGLISH_ONLY_AUCTIONS` defaults to true. The anti-shilling case is live, though rare.

**Fix.** In the close transaction, set `currentPrice = chosen.amount` (or store `hammer_price`) and invoice from that.

### P2-5: Sealed bids are marked winning by recency, and the "outbid" notice reveals the rival's amount (latent)

**Where:** `place-bid-pipeline.ts:285` (`markWinningBid(lotId, lastBid.id)`) and `packages/bidding-runtime/src/bid/bid-critical-notification.stager.ts:61-77` (`meta.bidAmount = created.amount`, which the email renders as "The current bid is £X").

**Gate.** Behind `ENGLISH_ONLY_AUCTIONS=true`.

**Fix.** For sealed lots, skip `markWinningBid` and outbid notices, and never put an amount in a sealed-lot notice.

### P2-6: Public lot and sale reads expose buyer and seller account ids, and a public user endpoint resolves ids to names

**Where**
- `apps/api/src/lib/lot-public-view.ts:26-37`: `toPublicLotView` removes only `reservePrice`.
- Sold lots on `GET /lots/:id` and the sale catalogue (`sale-read.ts:97-100,233-235`) therefore return `winnerId`, `buyerLegalEntityId` and `sellerLegalEntityId`.
- Websocket `lot_ended` (`redis-notification.sender.ts:98`), saleroom events (`saleroom-session-control.service.ts:271`) and `proxy_cancelled` carry user ids, and `proxy_cancelled` also carries the reason.
- `GET /users/public/:userId` (`routes/users/public.routes.ts:19`) returns the name and image of any user, with no login.

**Impact**
- Anyone can link a buyer to their purchases across lots.
- The code intends to prevent this: `lot-public-api.ts:30` drops the `winnerId` filter for exactly this reason, and `withoutBuyerIds` exists (`public-lot-result.ts:53`) but is used only by the dashboard.
- The `sellerId` list filter combined with the leaked `sellerLegalEntityId` lets anyone enumerate a consignor's lots.

**Fix**
- Apply `withoutBuyerIds` and drop `sellerLegalEntityId`, `voidedReason` and `deletedByUserId` in `toPublicLotView` for non-staff.
- Remove ids from public socket events.
- Send `proxy_cancelled` only to the user's own room.
- Limit `/users/public/:userId` to public artist profiles.

### P2-7: Status writes without a guard can overwrite a capture that commits in the meantime

**Where:** `apps/api/src/services/payment/payment-buyer-ops.ts:114` (`updateStatus(paymentId, "cancelled")`) and `checkout-orchestrator.ts:136` (`updateStatus(..., "requires_manual_review")`). Both write `UPDATE … WHERE id = ?` (`drizzle-payment.repository.ts:218`) after Stripe calls that follow a `pending` check.

**Scenario.** A succeeded webhook commits inside that window. The captured row becomes `cancelled`, a `payment.cancelled` event can re-offer the lot, and the money has already been taken.

**Fix.** Use conditional transitions (`WHERE status='pending'`) and act on the number of rows affected.

### P2-8: Concurrent soft-close extensions can leave the end job firing early

**Where:** `rescheduleEnd` in `apps/worker/.../worker-lot-job-scheduler.ts:23-37` and `apps/api/src/jobs/lot-job-scheduler.ts:66-81`. It runs remove then add with a fixed `jobId`, after commit, in whatever order the calls finish.

**Impact.** Only a delay: the 10s `findActivePastEnd` sweep closes the lot, and the database `endTime` stays correct.

**Fix.** Put the end time in the job id (`end-<lotId>-<ts>`).

### P2-9: `clearAutoBid` races an in-flight bid

**Where:** `apps/api/src/services/auto-bid.service.ts:176-194`. It takes no lot lock and does not check status.

**Scenario.** A bid transaction has already read A's ceiling. A clears the maximum. The transaction then inserts a proxy row carrying `maxAutoBidAmount`, which restores the maximum.

**Fix.** Clear inside a transaction that holds `findByIdForUpdate` on the lot.

**Minor (not ranked):**
- `updateDutchCurrentPriceIfMatch` (`drizzle-lot.repository.ts:243-259`) has no `status='active'` filter, and the decrement uses float `toFixed`. Dutch auctions are behind the flag.
- Bid cut-off and extension checks use the API host's `Date.now()`, while the close uses the worker's clock. Consider DB `now()` inside the transaction.

---

## Checked and correct

- **Bid against close:** both lock the lot with `SELECT … FOR UPDATE`.
  - The bid re-checks `status === "active"` and `now <= endTime` under the lock.
  - The close re-checks status and `endTime > now` after locking, so an extension that commits first stops the close.
  - The close reads bids in the same transaction.
- **Anti-snipe extension:** computed from the locked row's `endTime`, so concurrent bids chain correctly. It applies only to the lot being bid on.
- **Money types:** `numeric(18,2)`, compared through bigint minor units, with no float comparison on the bid path. There is a flat per-lot increment and no ladder table; amounts off the ladder are accepted by design.
- **Bidding against yourself:** blocked while leading (`already_leading`).
- **Idempotency:**
  - Bid idempotency keys are scoped to user and lot.
  - Absentee replay uses a placement key with a unique index and `claimExecuting`.
  - The close transaction is idempotent and rolls back atomically.
  - Outbox notices carry idempotency keys.
- **Organisation limits on direct bids:** `pg_advisory_xact_lock` plus a re-check inside the transaction, in both the API and the worker.
- **Authority:**
  - `BidAuthorityService` checks membership, role and buyer-agent grants on every channel.
  - `X-Legal-Entity-Id` requires active membership, and body entity ids must match the acting context.
  - Impersonated sessions cannot bid.
  - The anti-shilling guard runs in the bid transaction.
- **Telephone and paddle bids:** the booking must match sale, user and entity, and paddle caps are enforced.
- **WebSocket:**
  - The gateway is read-only; there is no bid write over the socket.
  - Tickets are one-time `GETDEL` with audience and scope checks.
  - Admin capability is re-checked live.
  - Sealed `bid_placed` events go to admins only.
  - `viewer.outbid` goes to the user's own room.
- **Reserve:**
  - Masked on every REST read (`maskLotForPublicView`).
  - Refusal messages never mention the reserve.
  - `reserveMet` derives from the binding current price, so it cannot be binary-searched; there is no retraction.
  - The sitemap, JSON-LD and OpenGraph code contains no reserve or buyer fields.
  - The web lot page strips buyer ids before client props.
  - Staff preview is gated and not cached.
- **Bid history:** `toSafeBidRow` allow-list. Sealed, withdrawn and still-open results are hidden.
- **IDOR:** watchlist, saved searches, alerts, bids, payments (`/me`, `/entity`), exports (`findByIdForUser`), collection bookings (`CollectionLotGuard`) and delivery quotes (a lot the account won) are all correctly scoped.
- **Buyer premium** (`packages/domain/src/buyer-premium-maths.ts`): marginal bands, with the threshold kept in the lower band, and BigInt ten-thousandths with a single half-up rounding per lot. Invoice total = hammer + premium exactly. Checkout is built from the stored lines, and the webhook refuses a `pi.amount` that differs from the frozen amount.
- **VAT:** no VAT or ARR lines are produced yet. This is deliberate, pending accountant sign-off, so it is a product gap rather than a bug. It should be confirmed before launch.
- **Duplicate invoice per lot:** prevented by a unique open-payment index plus race handling.
- **Stripe keys and webhooks:**
  - Checkout, capture, cancel and refund calls carry idempotency keys.
  - Webhook signatures are verified on the raw body.
  - Refunds are reconciled against Stripe's refund list under the row lock, and over-refund is not possible.
  - The dispute state machine uses an event claim, newest-copy-wins and a per-case lock.
- **Timezones:** `packages/datetime/src/wall-clock.ts` handles DST gaps and overlaps explicitly.

## Test gaps

- `bid_placed` and `bidUpdate` payload shape: nothing asserts that `maxAutoBidAmount` and ids are absent (P0-1).
- Shape of the `POST /bids` and `PUT /lots/:id/auto-bid` response when a proxy counter-bids (P0-2).
- A bid equal to the leader's ceiling; tie-break after a maximum is raised; absentee replay with equal maximums.
- A proxy maximum above the reserve, with one bidder and with two.
- Suspension enforced inside the eligibility pipeline; the KYC threshold including the current amount.
- Manual saleroom sale end while lots have bids; a sale with a voided lot.
- Two concurrent succeeded webhooks for one payment; revoking a card checkout that has no PaymentIntent (`checkout-orchestrator.test.ts:66` mocks `"pi_1"`).
- Public lot and sale reads not returning `winnerId` or `sellerLegalEntityId`.
- Integration tests on a real database and Redis (bid and close race at the extension boundary, `bid.concurrency.integration.test.ts`): skipped here because no database or Redis was configured.

## Commands run

```
git fetch origin main && git checkout origin/main          # c334af8f
pnpm install --frozen-lockfile
pnpm turbo run build --filter=@auction/api... --filter=@auction/worker... --filter=@auction/ws... \
  --filter=!@auction/api --filter=!@auction/worker --filter=!@auction/ws   # 29 workspace packages built
(packages/bidding-runtime) pnpm exec vitest run   # 18 files, 110 tests passed
(packages/finance-runtime) pnpm exec vitest run   # 36 files passed, 1 skipped; 261 passed, 4 skipped
(apps/api) pnpm exec vitest run bid absentee auto-bid premium invoice payment stripe webhook refund \
  dispute watchlist sale-registration eligibility kyc reserve sealed lot-close
  # 165 files passed, 24 skipped; 1548 tests passed, 181 skipped (DB integration)
(apps/worker) pnpm exec vitest run bidding lifecycle close alert notification outbid finance sale
  # 50 files passed, 15 skipped, 1 failed: bid-refunds-books.integration.test.ts
  # "TypeError: Invalid URL" / ECONNREFUSED 127.0.0.1:6379 (no DATABASE_URL or Redis here; environment, not code)
(apps/ws) pnpm exec vitest run                    # 4 files, 19 tests passed
node <scratch script, deleted>  # settleProxyPrice tie → null; sole bidder above reserve → null;
                                # encodeBidPlacedPublicRedisMessage keeps maxAutoBidAmount/buyerLegalEntityId
```
