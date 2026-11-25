# LAX Bid round-2 audit: bidding, money and staff flows

- **Audited:** `origin/main` at `5f544eb2` (2026-11-25).
- **Checklist:** the flows in `docs/design/bid-auth-e2e-test-plan.md`, sections B, W, P, C, S and A, and its R-* regression rows.
- **Round-1 inputs:**
  - `review-notes-audit-bid-journey:audit.md` (BJ)
  - `review-notes-audit-payments-staff:audit.md` (PS)
  - `review-notes-audit-auth-account:audit.md` (AA)
- **Method:**
  1. Read the diffs of the eight fix PRs merged since round 1, and ran their tests.
  2. Ran the flows end to end with Playwright against a local seeded stack: Postgres 16, Redis, `db:migrate`, the `db:seed:local`, `demo-full` and `check-accounts` seeds, and the api, auth, web, account, shop-api, ws and worker apps, with CI's e2e environment.
  3. Read the code and wrote scratch tests for the paths a browser cannot reach.
- **Clean-up:** scratch tests were deleted after running, and this branch adds only this file.
- **Public repo:** security issues are described without step-by-step reproduction.

Severity:
- **P0:** blocks the launch, or is a security hole.
- **P1:** a real bug in a core flow.
- **P2:** hardening, or a minor issue.

## Summary

**The round-1 fixes that merged hold, and I could see them working in the browser and API:**
- Live bid updates and the bid and auto-bid responses no longer carry anyone's maximum or account ids.
- A suspended bidder's maximum stops answering, and their new bids are refused.
- With identity checks configured, the KYC threshold counts the bid being placed.
- The auth fixes (backup codes, the two-step policy, per-visitor rate limits, the `next` redirect) pass their tests.

**Still open in PRs, from round 1:**
- Seller organisations can mark their buyer's invoice paid or refund it: PS P0-1, PR #1720. This remains the one launch blocker.
- Proxy rules: BJ P1-1, P1-2 and P1-3, PR #1718. I reproduced P1-1 and P1-2 live.
- PS P1-1 and P1-3, in PRs #1720 and #1719.
- The cutover doc update, AA P1-5, in PR #1702.

**New:** 5 P1s and 28 P2s. The two most important P1s:
1. **The winner is overcharged after the leader is suspended.** When the leader of a lot is suspended, the lot goes to the next bidder, but they are invoiced at the suspended bidder's higher price. Live: a £1,700 winner was billed £2,070 instead of £1,955, and the lot-won email said £1,800 hammer. #1716 made this reachable.
2. **Sellers never get the "your lot has ended" notice.** All three close paths send it only when `lot.sellerId` is set, and no mapper sets it. Live: ten lots closed and no `lot_ended_seller` notification was queued.

The other three P1s:
- An AML hold placed after a checkout has opened does not stop the payment being captured. This is the part of BJ P1-8 that #1715 did not cover.
- Saleroom check-in silently re-approves a rejected registration and can change its bid limit, with no fresh sign-in and no audit event.
- A saleroom sale that still has a draft lot can no longer be ended (a regression from #1714).

| Severity | New in round 2 | Round-1 items still open |
|---|---|---|
| P0 | 0 | 1 (PS P0-1, #1720) |
| P1 | 5 | 6 (BJ P1-1/2/3 #1718; PS P1-1 #1720; PS P1-2, P1-3 #1719) plus 3 LAX Shop (#1722) and 1 needing a decision (PS P1-7) |
| P2 | 28 | several (listed at the end of the table) |

## Round-1 status table

"Live" means I watched the behaviour on the local stack (see "Flows run and result" below).

### Bid journey (BJ)

| Item | Status on main | Fix | Proof on main |
|---|---|---|---|
| P0-1: proxy maximum and ids on the lot websocket | **Fixed** | #1713 | Tests: `packages/validators/src/public-bid.test.ts`, `lot-bid-update.test.ts`, `packages/bidding-runtime/src/bid/public-bid-projection.test.ts`, `apps/ws/src/services/redis-bridge.test.ts`. Live: an anonymous socket on three lots got 6 `bidUpdate` frames with no maximum, user id or `placedByUserId`, only `bidderRef`. |
| P0-2: competitor's proxy row in the `POST /bids` and `PUT /lots/:id/auto-bid` response | **Fixed** | #1713 | Test: `apps/api/src/services/bidding/bid-response-projection.test.ts`. Live: when B's bid triggered A's £2,000 maximum, B's response had `maxAutoBidAmount:null`, `placedByUserId:null` and `isViewerOwn:false`. See N11 for what is still odd about it. |
| P1-1: a plain bid equal to an earlier maximum takes the lead | **Open** | #1718 | Live on L7: A set a maximum of £1,500, C placed a plain £1,500 bid, and C's row became `isWinning:true`. |
| P1-2: a maximum above the reserve never lifts the price to the reserve | **Open** | #1718 | Live on L12 (reserve £36,000): the sole bidder set a £40,000 maximum, and the price stayed at £23,500 with `reserveMet:false`. |
| P1-3: "earlier maximum wins" uses the wrong time | **Open** | #1718 | Code: `drizzle-bid.repository.ts` still uses the earliest `created_at`. Setting a maximum also rewrites old rows (N12). |
| P1-4: suspended users keep bidding | **Fixed** | #1716 | Tests: `packages/bidding-runtime/src/bid-eligibility.suspension.test.ts`, `absentee-bid.suspension.test.ts`, `drizzle-admin-user-suspender{,.integration}.test.ts`, `drizzle-bid.close-suspension.integration.test.ts`. Live: after C was suspended, A outbid C's £40,000 maximum and it did not answer; C's next bid got `403 account_suspended`. See N1 and N6 for side effects. |
| P1-5: the KYC threshold ignores the bid amount | **Fixed** | #1716 | Tests: `packages/bidding-runtime/src/kyc/evaluate-kyc-threshold.test.ts`, `identity-bid-eligibility.gate.test.ts`. Live (with Veriff settings present): an unverified person with no exposure got `402 kyc_required` on a £4,300 bid and on a £9,000 maximum. Without Veriff settings the gate is a no-op by design, and production start-up requires them (`apps/api/src/env.ts:696-707`). |
| P1-6: ending a saleroom sale does not settle its lots | **Fixed, with a regression** | #1714 | Tests: `apps/api/src/services/sale-status-transition.service.test.ts`, `sale-ending.integration.test.ts`. Regression: see N5. |
| P1-7: a second succeeded webhook is swallowed, so a double payment goes unrecorded | **Fixed** | #1715 | Tests: `apps/api/src/services/stripe-webhook/payment-intent-succeeded.handler.test.ts`, `payment-intent-succeeded.race.integration.test.ts` (real Postgres). The row is locked and re-read in the transaction, and a capture that applied nothing becomes unapplied money. |
| P1-8: a held invoice is still payable through an open card session | **Mostly fixed** | #1715 | Tests: `apps/api/src/services/stripe/stripe-payment-gateway.test.ts`, `checkout-orchestrator.test.ts`. Revoking now expires every open session in the ledger. Not covered: an AML hold placed after a checkout opens (N3). |
| P1-9: a sale with a voided lot never ends | **Fixed** | #1714 | Tests: `apps/api/src/services/sale-lifecycle.service.test.ts`, `sale-ending.integration.test.ts`. |

### Payments and staff (PS)

| Item | Status on main | Fix | Proof on main |
|---|---|---|---|
| P0-1: seller organisation members can capture or refund their buyer's invoice | **Open** | #1720 | `apps/api/src/routes/payments.ts:257-292` still uses `requireFinanceEntityWrite`. The seller branch is still in `payment-admin-ops.ts:88,97` and `payment-refund-ops.ts:37,46`. |
| P1-1: any staff role can create a Connect onboarding link | **Open** | #1720 | `admin-stripe-connect.routes.ts:42-44` is guarded only by `requireLegalEntityBrowse`. Live: `staff-readonly@` got past the guard (the request failed on body validation, not on permission). |
| P1-2: unallocated disputes send no alert and do not hold the payout | **Open** | #1719 | `dispute-case-recorder.ts:172-173,233-258` only publishes an event, and nothing in the worker consumes it. |
| P1-3: client services can reset 2FA and change the sign-in email of LAX Admin staff | **Open** | #1719 | `admin-two-factor-reset.service.ts:54`, `admin-staff-email-change.service.ts:107,166`. The same cause lets client services suspend someone who holds only LAX Admin roles. |
| P1-4 (LAX): a dispute block is lost when possession is recorded | **Open** | #1722 | Not re-verified (Shop, out of scope). |
| P1-5 (LAX): retry leaves a failed refund pending forever | **Open** | #1722 | Not re-verified. |
| P1-6 (LAX): a catalogue editor can change an artist's payee | **Open** | #1722 | Not re-verified. |
| P1-7 (LAX): payouts have no deductions | **Open, needs a business decision** | none | No PR. |

### Auth and account (AA)

| Item | Status on main | Fix | Proof on main |
|---|---|---|---|
| P0-1: backup codes fail with the at-rest envelope | **Fixed** | #1710 | `apps/auth/src/infrastructure/backup-code-at-rest.integration.test.ts` on Postgres: first use works, reuse fails, concurrent use gives one session. Also `packages/auth/src/adapter-at-rest.test.ts`. |
| P0-2: one rate-limit bucket for all BFF traffic | **Fixed** | #1712 | `apps/api/src/middleware/rate-limit.test.ts`, `apps/api/src/env.test.ts`, the web BFF `route.test.ts`, `apps/web/src/lib/http/client-ip-token-config.test.ts`. Bid and auto-bid writes are now counted per session. Live: six bidders bid through one BFF with no 429. |
| P0-3: the 2FA policy is skipped when authorize resumes after sign-in | **Fixed** | #1711 | `apps/auth/src/container/two-factor-policy-every-code.better-auth.test.ts`, `issued-authorization-code-gate.test.ts`. |
| P1-1: control characters in `next` allow an open redirect | **Fixed** | #1712 | `apps/web/src/lib/auth/safe-next-path.test.ts`, plus the identity-rp, admin `returnTo` and magic-link tests. |
| P1-2: `prompt=none` with a silver acr skips the gate | **Fixed** | #1711 | Same suites as P0-3. |
| P1-3: the legacy phone endpoints | **Fixed** | #1710 | `packages/auth/src/phone-number-plugin.test.ts`. A scratch test found that every path variant returns 404. |
| P1-4: `AUTH_TRUSTED_PROXY_CIDRS` unset | **Fixed** (the value only has to be non-empty) | #1717 | `apps/auth/src/env.test.ts`. See P2-20 on the doc's suggested value. |
| P1-5: the API client-IP settings are missing from the cutover doc | **Open** | #1702 (doc, not merged) | The PR head lists all three settings; see P2-20. |

### Round-1 P2s still open, most relevant first

- **BJ P2-4:** the invoice hammer price comes from `lot.currentPrice`. It is no longer latent; it is now N1.
- **BJ P2-6:** public lot reads still return `sellerLegalEntityId`, `winnerId`, `buyerLegalEntityId`, `voidedReason` and `deletedByUserId`. Live: these keys came back on an anonymous `GET /lots/:id`.
- **BJ P2-7, buyer-cancel half:** the status write at `payment-buyer-ops.ts:114` is still unconditional.
- **PS P2-7:** a staff full refund ignores refunds already recorded (`payment-refund-ops.ts:79,158`).
- **PS P2-1:** read-only staff can requeue marketing events.

## New findings

### P1

#### N1: after a suspended leader is skipped at close, the winner is invoiced at the suspended bidder's price

**Where**
- `packages/lot-lifecycle-app/src/clerk-lot-outcome.service.ts:146-158`: the close picks the next bid that is not suspended.
- `packages/persistence/src/repositories/drizzle-lot.repository.ts:430` (`setWinner`): sets the winner but not `currentPrice`, and leaves `is_winning` on the old row.
- `packages/validators/src/invoice-lines.ts:44`: the invoice hammer is `majorToPence(lot.currentPrice)`.

**Failure in plain words.** Suspending an account takes it out of the winning position, which is what #1716 intends. The lot then goes to the next bidder, but the price stays at the suspended account's bid. The winner is charged the higher bid plus premium on it. The `lot.ended` event and the live frame show the real, lower hammer, so the buyer sees one price and is billed another. The lot-won email, the purchases page and the payment all use the wrong figure.

**Proof (live, local stack)**
1. On L5, A (`user1@`) led at £1,800 with a £2,000 maximum. B (`collector@`) had bid £1,700.
2. Staff suspended A. I moved L5's end time forward and the worker sweep closed it.
3. Result:
   - The lot has `winner_id` = B, but `current_price` is 1800.00 and `is_winning` is still on A's £1,800 row.
   - The `lot.ended` payload has `"hammerPrice":"1700.00"`.
   - B's payment is `2070.00` (£1,800 plus 15% premium). The correct total is £1,955.00.
   - The `lot_won` notice carries `hammerPrice: "1800.00"` and `totalDue: "2070.00"`, and B's `/purchases` shows "total due £2,070.00".
4. A scratch unit test (by a helper agent, since deleted) with A £300 suspended and B £200 gave an invoice of 30000p hammer plus 7500p premium.

**Fix**
- In the close transaction, when the chosen bid is not the current leader, set `currentPrice` to the chosen amount (or store a `hammer_price` column and invoice from it).
- Move `is_winning` to the chosen row.
- Add an integration test: suspended leader, close, then the invoice hammer equals the runner-up's amount.

#### N2: sellers never get the lot-ended notice

**Where**
- `packages/types/src/lot.ts:82-83`: `sellerId?: string; /** Transitional compatibility only; new API mappers do not emit this field. */`
- `packages/persistence/src/lib/mappers/lot-row-mapper.ts` maps only `sellerLegalEntityId` (lines 31 and 140).
- All three close paths send the seller notice only `if (lot.sellerId)`:
  - `apps/api/src/services/lot-lifecycle/lot-lifecycle-notification.coordinator.ts:95`
  - `apps/worker/src/lifecycle/worker-lot-lifecycle-notifications.ts:106`
  - `packages/bidding-runtime/src/bid/bid-critical-notification.stager.ts:98` (buy-now)

**Failure in plain words.** When a lot sells or goes unsold, the consignor is never told: no `lot-ended-seller` email and no in-app item. The comment just above the branch says "The consignor learns the outcome, sold or unsold, whether or not anyone bid." Test plan B-09 and section M list `lot-ended-seller` as a P0 email.

**Proof (live).** After ten lots closed on the local stack, `notification_outbox` held 10 `lot_won`, 8 `lot_lost` and 7 `outbid` rows, but no `lot_ended_seller` row. `email_outbox` has no `lot-ended-seller` row.

**Fix**
- Resolve the seller recipients from `sellerLegalEntityId`, using the entity's owner, admin and consignor members (as the payout fan-out does with `listEntityRecipients`), and send one notice per person.
- Drop the dead `sellerId` branch.
- Add an integration test that a timed close stages the seller notice.

#### N3: an AML hold or sanctions block set after a checkout opens does not stop the capture

**Where**
- `apps/api/src/services/stripe-webhook/payment-intent-succeeded.handler.ts:215-230` and `payment-group-settlement.service.ts:227-236` ask only the account-eligibility gate; the webhook has no compliance dependency.
- `DrizzleAmlHoldStore.setHold` (`packages/persistence/src/repositories/drizzle-aml-screening.repository.ts:270-280`, called from `aml-webhook-ingest.service.ts:141-143`) writes only the user profile. It does not move open invoices to review or revoke their checkouts.
- Collection rules have no AML check either.

**Failure in plain words**
- A buyer opens Stripe checkout. Screening then puts them on hold.
- The Stripe page they already have still completes, the invoice is captured, and collection opens.
- The seller is queued for payout.

This is the case round-1 BJ P1-8 described that #1715 does not cover; #1715 covers holds raised through the checkout orchestrator.

**Proof.** Code trace by a helper agent, which I re-read. Not run against Stripe test mode.

**Fix**
- When a hold is set, move that person's open invoices to `requires_manual_review` and revoke their checkout sessions (reuse `revokeOpenCheckoutForPayment`).
- In both succeeded handlers, check the compliance state and send held money to the hold or unapplied path.
- Add a test: hold set after the session opens, then the succeeded webhook gives no capture.

#### N4: saleroom check-in re-approves a rejected registration and overwrites its bid limit, with no fresh sign-in and no audit event

**Where**
- Route: `apps/api/src/routes/admin/saleroom.routes.ts:67-100`. Sales managers and administrators can reach it.
- Validator: `saleroom-check-in-eligibility.validator.ts` never reads the existing registration.
- Write: `packages/persistence/src/repositories/drizzle-saleroom-check-in.repository.ts:135-163`. The upsert's conflict branch sets `status:"approved"`, clears `rejectionReason` and replaces `bidLimit`.
- Audit: only a `console.info` line.

**Failure in plain words**
- A person staff rejected for a sale (for example, after a compliance concern) becomes approved when checked in at the desk.
- The same call can set any bid limit.
- The normal paths are stricter:
  - approve and reject accept only pending registrations and publish `sale_registration.decided`;
  - limit changes require a fresh sign-in and publish `sale_registration.bid_limit_changed`.

**Proof**
- I read the code at the lines above.
- A helper agent's scratch test of the real repository printed the conflict `SET` as `{"status":"approved","bidLimit":"1000000.00","rejectionReason":null}`.

**Fix**
- Refuse check-in for a rejected registration, or require an explicit override with a reason.
- Never overwrite the limit of an existing approved registration; route limit changes through `updateBidLimit` (step-up plus event).
- Publish the decided and limit-changed events with the actor.

#### N5: a saleroom sale with any draft lot can no longer be ended, and each attempt hammers the active lots (regression from #1714)

**Where:** `apps/api/src/services/sale-status-transition.service.ts:111-119`. Any open lot whose status is not `scheduled` throws `SaleEndLotStillOpen`, and that includes `draft`.

**How a draft lot ends up in a sale:** `revertLotToDraft` leaves a lot in its sale when scheduling its jobs fails.

**Failure in plain words**
- Staff press "End sale" and get 409 "A lot is still being put on the block", five times over.
- Each attempt has already run `finalizeActiveLotsPastEnd`, so the room's active lots are closed while the sale stays `active`.
- The sale can never be ended from the admin.

**Proof.** A helper agent's scratch unit test against the real service returned that 409 after five attempts; the active lot was ended and settlement ran five times.

**Fix**
- Throw only for `active` lots, and close or detach `draft` lots under the lock.
- Add a test with one draft lot.

### P2

**Bidding**

1. **N6: suspensions are broadcast to the lot room.** `bid.proxy_cancelled` reaches every viewer of the lot, anonymous ones included (`apps/ws/src/services/redis-bridge.ts:187`). It carries the user id and a reason that can now be `account_suspended`. **Fix:** send it only to the user's own room. **Proof:** a helper agent's scratch ws test.
2. **N7: the per-lot bidder reference can be linked to a person.** It is an unkeyed SHA-256 of `lotId:userId` (`packages/bidding-runtime/src/bid/public-bid-projection.ts:13`), and is now on every live frame. User ids still leak through public reads (BJ P2-6), so anyone with an id can follow that person's bidding. **Fix:** HMAC with a server secret.
3. **N8: KYC exposure counts maximums that were already outbid** (`drizzle-kyc.repository.ts:276-282`). This fails safe, but gives false KYC prompts. **Fix:** count a maximum only while it is above the current price or leading.
4. **N9 (plausible): the KYC check races across lots.** There is no per-user lock, so two concurrent bids on different lots can together pass the threshold. **Fix:** a per-user advisory lock plus a re-check in the transaction.
5. **N10: the KYC refusal from the bid pipeline gives no next step.**
   - Live: a person with no prior exposure got `402 {"error":"Complete identity verification before bidding","code":"kyc_required"}` with no `summary`. The route-level gate returns a full `summary.feedback`.
   - The web bid dialog does not treat `kyc_required` as a typed refusal (`packages/domain/src/lot-page/place-bid-refusal.ts:5-14`), so the person sees plain text with no "start verification" action.
   - **Fix:** return the same `summary` from `KycBidGate` (`packages/bidding-runtime/src/bid/kyc-bid.gate.ts:29-31`), and add `kyc_required` to the typed codes.
6. **N11: the bid response is misleading.**
   - Live: every `POST /bids` answer had `isWinning:false`, including the sole bidder's leading bid. The row is read before `markWinningBid`.
   - When the caller's bid triggers a rival's maximum, `data` is the rival's projected counter-bid, not the caller's bid.
   - The web lot page re-reads its state, so nothing user-visible broke. Integrations and the `applyOwnBid` optimistic update get wrong data.
   - **Fix:** return the caller's own bid with the final `isWinning`, plus `{ outbidByProxy, currentPrice }`, as round 1 suggested.
7. **N12: setting a maximum rewrites history.** `updateProxySettingsForBidderOnLot` (`packages/persistence/src/repositories/drizzle-bid.repository.ts:255-268`) sets `isAutoBid:true` and the new maximum on every earlier row the bidder has on the lot.
   - Live: B's plain £940 bid showed as an auto-bid in the history after B set a maximum.
   - This corrupts the bid record that staff and disputes rely on, and it is the root of BJ P1-3.
   - **Fix:** insert a new proxy row, or store the ceiling in its own table.
8. **N13 (plausible): standing-bid re-validation always checks as the web channel.** It always uses the web channel (`standing-bid-eligibility.validator.ts:36-44`), so a telephone or paddle bidder's standing maximum may be wrongly dropped. Plausible; needs a test.
9. **N14 (plausible): per-viewer frames assume one ws node.** With more than one gateway node, the bidder's own frame can arrive as the anonymous one. A proxy counter-bid made for them then shows as someone else leading. **Fix:** document the single-node requirement, or build the viewer flag client-side from `/users/me`.
10. **N15: more work inside the lot lock.** #1716 adds a suspension query and a heavier KYC query to the per-bidder eligibility check that runs on every bid while the lot is locked. Not measured; worth a load test before a busy live sale.

**Money**

11. **N16 (near P1): "Reinstate payment" can undo a capture that already committed.**
    - `payment-blocked-capture-ops.ts:95-114` catches any error and writes the invoice back to `cancelled`, unguarded.
    - `PaymentCaptureService.capture()` commits, then lets follow-up failures escape (fulfilment hook, notifications, Xero; `payment-capture.service.ts:70-90,177-216`).
    - Result: the money is taken and `payment.captured` is published, but the invoice is `cancelled`. "Try again" captures it a second time, with duplicate events and receipts.
    - **Proof:** a helper agent's scratch test with the real service and a throwing hook printed `reopened, captured, event:payment.captured, updateStatus:cancelled`.
    - **Fix:** run follow-ups through `runAfterCapture` so they report instead of throwing, and revert only `WHERE status='pending'`.
12. **N17:** `markCapturedByAdmin` and `releaseManualReviewForCapture` return 500 after a committed capture when a follow-up fails, and the failed follow-ups are lost. **Fix:** the same as N16.
13. **N18: single-invoice payments are not checked for currency.** `payment-intent-succeeded.handler.ts:69` compares only the amount; the group path also checks currency. **Fix:** compare currency too.
14. **N19: Stripe calls run while the payment row is locked.** `resolveStripeChargeId` (`payment-capture.service.ts:220-241`) calls Stripe inside the webhook transaction when the event has no `latest_charge`. **Fix:** read `latest_charge` from the event, or resolve the charge before taking the lock.
15. **N20 (plausible): replay detection trusts the payment intent stored on the row** (`payment-intent-succeeded.handler.ts:18-21`, `card-checkout.rail.ts:72`, `bank-transfer-checkout.rail.ts:82`). A capture keeps the stored intent rather than the one that paid. **Fix:** record the paying intent and match on it.
16. **N21: the clawback notice prints "Net amount undefined 0.00".**
    - Live: the worker sent `payout-clawback-required-notice` to staff and sellers with that text.
    - Cause: the seed event (`packages/db/src/seed/dev/legacy-demo-seed.ts:4895`) uses `amount` rather than the contract's `netAmount` and `currency`. The fan-out (`apps/worker/src/projectors/notification-fanout/clawback-fanout.ts:34-35,56-57`) does not validate the payload and falls back to `"0.00"`.
    - The production producer (`connect-transfer-initiation.service.ts:171`) is correct.
    - **Fix:** parse the payload with the event schema and skip or alert on a mismatch; fix the seed.

**Staff and permissions**

17. **N22: approving a telephone-bid limit increase records no actor and no old or new amount** (`telephone-bid-booking-staff.service.ts:86-111`). Saleroom clerks can approve. **Fix:** put the actor and both amounts in the event; consider limiting approval to `auction.manage`.
18. **N23: the fulfilment steps (shipped, ready for collection, delivered) discard the actor and write no audit event** (`lot-fulfilment-admin.service.ts:51,76,93`). **Fix:** stamp the actor and publish fulfilment events.
19. **N24 (depends on policy): client services can lift any suspension,** including one for buyer default or compliance (`admin-user.service.ts:264-270`). **Fix:** record where a suspension came from, and require the matching capability to lift it.
20. **N25: some money and queue actions have no fresh-sign-in requirement:**
    - Xero sync on a payment;
    - failed-jobs retry, discard and restore (finance);
    - job-queue pause, resume and retry (administrator).

    **Fix:** add them to `dangerous-staff-actions.ts`.
21. **N26: the no-access page names the wrong roles.** Live: `staff-readonly@` opening `/admin/sales/new` got "Sales is open to the Sales manager, Cataloguer and Read-only roles", and was refused. The roles come from the nav item for `/admin/sales` (read access), not from the create capability (`apps/web/src/app/admin/(shared)/no-access/page.tsx:21`, `packages/staff-ui/src/display/states.tsx:117`). **Fix:** derive the roles from the capability of the page actually requested.

**Auth follow-ups to the merged fixes**

22. **N27 (plausible): saleroom Wi-Fi rate limits.** Signed-in requests other than bid and auto-bid writes are still limited to 120 a minute per address and path (`apps/api/src/middleware/rate-limit.ts:29-33,51-67`). That covers lot pages, absentee bids and page loads, so a crowd on one venue's Wi-Fi at a hybrid sale could get 429s. **Fix:** key signed-in reads per session as well.
23. **N28: the gate for codes issued after sign-in lets a code through when the identity session row is missing** (`apps/auth/src/infrastructure/two-factor-authorize-gate.middleware.ts:132-133`). Refresh tokens are never re-checked when a 2FA policy is switched on later. **Fix:** fail closed when the row is missing, and check the policy on refresh, or revoke refresh tokens when the policy is enabled.
24. **N29: the cutover doc in PR #1702 is out of date** (the AA P1-5 follow-up).
    - On the api, `API_SSR_CLIENT_IP_TOKEN` is now required whenever `NODE_ENV=production`, which includes the test stack.
    - The `AUTH_TRUSTED_PROXY_CIDRS` row suggests "Cloudflare ranges". It must be the ingress range: a Cloudflare-only value passes the new non-empty check and quietly brings AA P1-4 back.

**Operations, tests and emails**

25. **N30: the external lot-picture job fails every minute.**
    - `listUnmeasuredExternalLotPictures` (`apps/worker/src/repositories/drizzle-media-asset-processor.repository.ts:34`) builds `refs.url <> all(${exclude}::text[])`. Drizzle expands the JS array into a parameter list, so Postgres gets a row constructor and answers `cannot cast type record to text[]`.
    - This fails whenever `exclude` is not empty, which happens after any picture fetch fails. Live: worker warnings every minute with that error.
    - Lot pictures with remote URLs are then never measured, so they have no blur placeholder or size.
    - **Fix:** bind the array as one parameter (`sql.param(exclude)`, or `= any(...)` with a single array parameter), and add a test with a non-empty `exclude`.
26. **N31: outbid emails are off by default,** although test plan B-04 and section M expect a `bid-outbid` email. `packages/db/src/schema/notification-preferences.ts:32` defaults `outbid_email` to false. Live: 7 outbid notices went in-app only. **Fix:** record a product decision, and either change the default or the test plan.
27. **N32: CI's browser gates never exercise invoices or bidding notices.**
    - With `CRON_INTERNAL_SECRET` unset (as in `e2e-pr.yml`), the worker turns finance services off (`apps/worker/src/container/create-worker-container.ts:272`). No invoice is raised on close.
    - With finance cron owned by `api_rollback`, nothing drains `notification_outbox` unless the API has the same secret. Lot-won, lot-lost and outbid notices sat `pending` until I set it on both.
    - Production requires the secret, so this is a test gap, not a production bug. It does explain why N1 and N2 were not caught.
    - **Fix:** set a CI-only secret on api and worker in the e2e jobs, and add an e2e that closes a lot and asserts the invoice and the notices.
28. **N33: integration fixtures collide when run in parallel.** `sale-ending.integration.test.ts`, `bid.eligibility.integration.test.ts` and `emergency-lot-add.integration.test.ts` share a legal-entity id; in parallel they gave 5 duplicate-key failures. Run one at a time, they pass. **Fix:** use per-file ids.

## Flows run and result

All flows ran on the local stack described below. IDs refer to `docs/design/bid-auth-e2e-test-plan.md`. "API via BFF" means the request went through the web app's `/api/bff` proxy from a signed-in browser page, with a same-origin fetch.

| ID | Flow | Result |
|---|---|---|
| V | Signed-out lot page and anonymous `GET /lots/:id` | Pass: no reserve value, "Sign in to bid" shown. BJ P2-6 fields still present. |
| I | Hosted sign-in for 10 seeded people (bidders, staff, read-only, empty) | Pass |
| B-03 | Timed English bid through the BFF; second viewer on the websocket | Pass. Frames are clean. `isWinning:false` in the response (N11). |
| B-04 | Outbid: UI says "You've been outbid / The next bid is …", the leader sees "You're the highest bidder" | Pass, in-app only (N31). |
| B-05 | Maximum and auto-bid PUT; proxy settles at the runner-up plus one step (A £2,000 against B £1,500 gave £1,600) | Pass. History rewrite noted (N12). |
| R-BJ1/2 | Leak checks on frames and on the bid and auto-bid responses | Pass |
| R-BJ3 | A plain bid equal to an earlier maximum | **Fail:** BJ P1-1 still open (#1718). |
| R-BJ4 | A sole maximum above the reserve | **Fail:** BJ P1-2 still open (#1718). |
| R-BJ6 | Suspend a bidder who holds a maximum; they then bid | Pass. The lot then closed at the wrong price (N1). |
| B-18 / R-BJ7 | KYC threshold for unverified people (with Veriff settings present) | Pass. Next-step gap noted (N10). |
| B-06 | Absentee bids on a scheduled lot (two at equal maximums); absentee for another person's organisation | Recorded. Another person's organisation got `403 legal_entity_mismatch` (pass). Replay at open was not exercised. |
| B-09 | Timed close by the worker sweep, then lot-won and lot-lost notices | **Fail:** wrong price (N1), no seller notice (N2). |
| W-01 | Watch a lot, then it appears in the watchlist | Pass |
| P-01 | Invoice raised after close (finance services on) | **Fail** (N1): £2,070 instead of £1,955. The invoice went to review (manual-review emails to the buyer and staff). |
| P-02/03/05/09 | Card, 3-D Secure, bank transfer, dispute | Not run: no Stripe test keys. Covered by code reading and tests (N3, N16-N20). |
| R-PS1 | Seller organisation capture | Not run live (no pending seeded invoice for that seller). Code still open (#1720). |
| R-PS2 | Read-only staff onboarding link | **Fail:** the guard lets them through (#1720). |
| A-19 | Read-only staff on payments, payouts, disputes, and the new-sale and new-lot pages | Pass on access. Wrong wording on the no-access page (N26). |
| A-12 | Staff suspend and restore | Pass. Emails `account-suspended`, `proxy-cancelled-notice`. |
| Empty states | `check-new-person@` on `/bids`, `/purchases`, `/watching`, `/notifications`, `/selling` | Pass: each shows its empty-state copy. |
| `/results`, `/purchases` with an invoice | Pages load | Pass |
| M | Emails seen in the console mailer and `email_outbox` | `lot-won`, `account-suspended`, `proxy-cancelled-notice`, `payment-manual-review-*`. `lot-ended-seller` never sent (N2), `bid-outbid` off by default (N31), clawback notice text broken (N21). |

## Commands run

```text
git config --global user.name/user.email (as instructed)
git fetch origin main review-notes-audit-{auth-account,bid-journey,payments-staff}
git switch -c review-notes-audit-r2-bid-money-staff origin/main          # 5f544eb2
git log --oneline c334af8f..origin/main                                  # 15 commits, 8 fix PRs
service postgresql start; service redis-server start; createdb auction_ci
pnpm install --frozen-lockfile
# env: the browser-gates env from .github/workflows/e2e-pr.yml merged with account-e2e-pr.yml
pnpm --filter @auction/db... build
pnpm --filter @auction/db db:migrate
pnpm --filter @auction/db db:seed:local && db:seed:demo-full && db:seed:check-accounts
DATABASE_URL_OWNER=$DATABASE_URL pnpm --filter @auction/db db:roles
OIDC_CLIENT_IDS=lax-bid-web,lax-shop-web,lax-shop-admin,lax-account-web pnpm --filter @auction/db db:configure-oidc-clients
pnpm turbo run build --filter=@auction/{api,auth-app,web,account,shop-api,worker,ws}   # 44 tasks, ok
PORT=3001 pnpm --filter @auction/api start      # later restarted with placeholder VERIFF_* and CRON_INTERNAL_SECRET (local only)
PORT=3003 pnpm --filter @auction/auth-app start
PORT=3011 pnpm --filter @auction/shop-api start
pnpm --filter @auction/account start
PORT=3000 node scripts/ci/start-e2e-web.mjs
PORT=3002 pnpm --filter @auction/ws start
pnpm --filter @auction/worker start              # later restarted with the same local CRON_INTERNAL_SECRET
node scripts/ci/flush-auth-rate-limits.mjs
pnpm --filter @auction/web exec playwright test e2e/<temporary driver spec> --project=chromium --workers=1 --retries=0 --trace off
  # 7 runs, Chromium at /opt/pw-browsers/chromium; the spec was deleted afterwards
psql: read lot, bid, payment, domain_events, projector_state, notification_outbox, email_outbox;
      local-only writes: moved L5's end time forward; set one seeded person's kyc_status to unverified
# Tests re-run (all pass unless noted):
(packages/validators)       vitest run public-bid lot-bid-update                      # 40
(packages/bidding-runtime)  vitest run suspension kyc public-bid-projection           # 55
(apps/ws)                   vitest run redis-bridge                                   # 15
(apps/api)                  vitest run bid-response-projection sale-status-transition saleroom sale-lifecycle
                            payment-intent-succeeded stripe-payment-gateway checkout-orchestrator
                            stripe-payment-webhook payment.service payment-group rate-limit env      # all pass
(apps/api, real Postgres)   payment-intent-succeeded.race.integration, payment-group integration,
                            sale-ending.integration, bid.eligibility.integration,
                            drizzle-bid.close-suspension.integration                  # pass one at a time (N33)
(packages/persistence)      drizzle-payment.capture-and-transfer.integration          # 8
(apps/auth)                 backup-code-at-rest.integration (Postgres), two-factor-policy-every-code,
                            issued-authorization-code-gate, two-factor-authorize-gate.middleware, env  # pass
(packages/auth)             adapter-at-rest, server, phone-number-plugin              # pass
(apps/web)                  safe-next-path, sso-probe, BFF route, client-ip-token-config             # pass
# Scratch tests (deleted after running): N1 and N5 close and sale-end; N6 ws room payload;
# N16 reinstate after a failed follow-up; N4 check-in upsert; route enumeration across staff roles.
```
