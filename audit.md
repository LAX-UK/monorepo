# LAX Bid round-3 audit: bidding, money and staff flows

- **Audited target:** a local branch made from `origin/main` at `f1d19c81` (2026-11-25), with three queued PR heads merged in. None of them had merged yet. They merged with no conflicts.
  - `fix/r2-seller-notice-and-checkin` (#1730) at `4b0db6f8`
  - `fix/r2-bid-p2-bundle` (#1732) at `fb8bfa14`
  - `fix/lax-payout-dispute-refund-payee` (#1722) at `0ba5b758`
- **Merges already on main since round 2:** #1718, #1719, #1720, #1721, #1724, #1726, #1727, #1731. Their bidding, money and staff parts are in scope.
- **Baseline:** round 2 audited `5f544eb2` (`review-notes-audit-r2-bid-money-staff:audit.md`).
- **Scope:** only `git diff 5f544eb2..<target>` within bidding, lot close, invoicing, checkout and payments, payouts, disputes, refunds, KYC/AML gates, saleroom, and staff roles and two-step, plus the flows those changes touch. Code that did not change was not audited again.
- **Method:**
  1. Read the diffs, in four areas: bidding; close, notices and saleroom; payments; staff, disputes and Shop.
  2. Ran each fix's unit tests, and its integration tests against real Postgres 16, one file at a time.
  3. Ran one live check per round-2 finding on a local seeded stack:
     - Postgres and Redis; `db:migrate`; the `db:seed:local`, `demo-full` and `check-accounts` seeds; the api, auth, web, ws and worker apps with CI's e2e environment;
     - a local-only cron secret, so the worker raises invoices;
     - **Stripe mocked:** a placeholder test key and a local webhook secret, with `payment_intent.succeeded` events signed locally and posted to the API. Nothing called Stripe.
  4. Hand-ran only the flows with no E2E spec, through the web BFF as signed-in seeded people, using temporary Playwright drivers. For flows with a spec, I relied on that spec.
- **Clean-up:** the temporary drivers and scratch tests were deleted, and no code changed. This branch adds only this file.
- **Public repo:** security issues are described without step-by-step reproduction.

Severity: **P0** blocks the launch or is a security hole; **P1** is a real bug in a core flow; **P2** is hardening or a minor issue.

## Summary

**Every round-2 P1 (N1 to N5) is fixed on the target, and the round-1 launch blocker (PS P0-1) is fixed on main.** I saw each of these work on the local stack:
- **N1:** with the leader suspended, the lot closed at the runner-up's £1,700. The invoice was £1,955.00, which is correct (round 2 billed £2,070).
- **N2:** the seller's owner got a `lot_ended_seller` notice.
- **N3:** a payment that arrived for an AML-held or sanctions-blocked payer went to manual review and was not captured. The control payment, with no hold, was captured.
- **N4:** checking in a rejected registration was refused with 409, and the registration was left unchanged.
- **N5:** covered by integration tests only (see the table).
- **PS P0-1:** a seller-organisation member got 403 on both capture and refund.
- **PS P1-1:** read-only staff got 403 on the onboarding link.
- **Proxy rules (#1718):** the R-BJ3 and R-BJ5 E2E cases pass live. The R-BJ5 case is still marked `fixme` in the repo, so CI skips it (P2-1).

**New findings:** no P0, 2 P1s and 14 P2s.
- **R3-P1-1:** "Reinstate payment" captures money from a payer on an AML hold or sanctions block. This is the remaining gap in N3, and I reproduced it live.
- **R3-P1-2:** a maximum that the bidder lowers is ignored when the price is lifted to the reserve, so the old, higher maximum keeps bidding for them. This is a regression from #1718.

**Still open from earlier rounds** (not touched by these changes, or only partly fixed):
- PS P1-3: client services can still suspend a LAX-Admin-only staff account.
- N12, N7, N9, N10, N11, N13, N19, N20, N24, N28 and the rest of the round-2 P2s listed in the table.
- PS P1-7 (payout deductions) is open and is the owner's decision; not audited.

| Severity | New in round 3 | Earlier items still open |
|---|---|---|
| P0 | 0 | 0 |
| P1 | 2 | 1 (PS P1-3, suspension half), plus PS P1-7 awaiting an owner decision |
| P2 | 14 | the round-2 P2s marked Open or Partial below |

## Round-2 status table

**Tests:** the named tests passed on the target, and the integration tests ran against real Postgres. **Live** means the check was run on the local stack described above.

### Round-2 findings

| Item | Status on target | Fix | Code and tests | Live check |
|---|---|---|---|---|
| **N1:** the winner is invoiced at the suspended leader's price | **Fixed** | #1726 | `clerk-lot-outcome.service.ts:160-171` sets `currentPrice` to the chosen bid and moves `is_winning`. Every close path goes through `runFinalizeLotTransaction`. Test: `lot-close-suspended-leader.integration.test.ts`. | A had a £2,000 maximum and led at £1,800; B had bid £1,700. A was suspended and the worker closed the lot. Result: `winner_id`=B, `current_price` 1700.00, `is_winning` on B's row, payment **1955.00**. |
| **N2:** sellers never get the lot-ended notice | **Fixed, with two gaps** (P2-2, P2-3) | #1730 | `lot-ended-seller-notice.stager.ts` is wired into the API, worker and buy-now paths. Recipients are the seller entity's accepted owner, admin and consignor members (`drizzle-lot-seller-notice-recipient.reader.ts:93-101`). Tests: `lot-ended-seller-notice.integration`, `create-lot-lifecycle.seller-notice.integration`, `worker-lot-lifecycle-notifications.integration`, `bid-critical-notification.stager.integration`, `drizzle-lot-seller-notice-recipient.reader.integration`. | After the close above, the outbox had `lot_won` (B), `lot_lost` (A) and one `lot_ended_seller` for the seller organisation's owner, and nothing for anyone else. |
| **N3:** an AML hold set after checkout opens does not stop the capture | **Fixed on the webhook paths; gap on Reinstate** (R3-P1-1) | #1727 | One capture gate (`payment-eligibility.gate.ts`) is used by the single-invoice webhook, by Pay-several settlement (it checks every lot's winner) and by the held-checkout sweep. It fails closed when the hold store is missing. Tests: `payment-eligibility.gate.test.ts`, `held-invoice-checkouts.test.ts`, `payment-intent-succeeded.handler.test.ts`, `payment-intent-succeeded.race.integration`, `payment-group.integration`. | A signed, mocked `payment_intent.succeeded` for the £1,955 invoice gave `payment_intent_succeeded_held` / `aml_hold`, and the status became `requires_manual_review`. The same happened with `blocked`. With no hold, the invoice was `captured`. |
| **N4:** check-in re-approves a rejected registration and overwrites its bid limit | **Fixed** | #1730 | `drizzle-saleroom-check-in.repository.ts:151-206` locks the row, gives 409 for rejected or withdrawn, never overwrites `bidLimit`, and keeps the original approver. Events carry the actor and are written in the same transaction. A check-in with a limit needs a fresh sign-in. Tests: `drizzle-saleroom-check-in.repository.integration` (11), `saleroom-check-in.service.test`, `admin-check-in.routes.test`. | Staff check-in of a rejected registration got `409 registration_not_check_in_eligible`. Afterwards the row was still `rejected` with the same limit. |
| **N5:** a saleroom sale with a draft lot cannot be ended | **Fixed** (see P2-4) | #1726 | `sale-status-transition.service.ts:121` skips draft lots under the lock. Tests: `sale-ending.integration.test.ts` (6, including the draft-lot case), `sale-status-transition.service.test`. | Not run live: the integration test drives the real service and database. |
| N6: proxy cancellations are broadcast to the lot room | **Fixed** | #1732 | `apps/ws/src/services/redis-bridge.ts:182-189` sends them to `user:<id>` only. Test: `redis-bridge.test.ts`. | Not run (unit test only). |
| N7: the bidder reference is an unkeyed hash | Open | none | `public-bid-projection.ts:13-15` | |
| N8: KYC counts maximums that were already outbid | **Fixed** | #1732 | `drizzle-kyc.repository.ts:285`. Test: `drizzle-kyc-pending-exposure.integration`. | |
| N9: the KYC check races across lots | Open | none | There is no per-user lock. | |
| N10: the KYC refusal gives no next step | Open | none | `kyc-bid.gate.ts:28-31`, `place-bid-refusal.ts:5-14` | |
| N11: the bid response is misleading | Open | none | A scratch test gave the sole bidder `isWinning:false`. | |
| N12: setting a maximum rewrites earlier bid rows | Open | none | `drizzle-bid.repository.ts:281-293` still sets `isAutoBid` and the new maximum on every earlier row. It also contributes to R3-P1-2. | |
| N13: standing bids are always re-checked as web bids | Open | none | `standing-bid-eligibility.validator.ts:42` | |
| N14: per-viewer frames assume one ws node | Open | none | unchanged | |
| N15: more work inside the lot lock | Open, and larger | none | #1718 adds a tie-break subquery and an extra ceiling read under the lock. A load test is still advised. | |
| N16: Reinstate can undo a committed capture | **Fixed** | #1732 | `payment-blocked-capture-ops.ts:108-109` reverts only an invoice that is still pending. This is a read then a write, so a narrow window remains. Test: `payment-blocked-capture-ops.test.ts`. | |
| N17: a 500 after a committed capture | **Fixed** | #1732 | Follow-ups run through `runAfterCapture` (`payment-capture.service.ts:93-95`). Test: `payment-capture.service.test.ts`. | |
| N18: single-invoice payments are not checked for currency | **Fixed** | #1732 | `payment-intent-succeeded.handler.ts:24-26,75` compares currency, ignoring case. A mismatch becomes unapplied money. Handler test. | |
| N19: a Stripe call while the payment row is locked | Open | none | `payment-capture.service.ts:68,233-246` | |
| N20: replay detection trusts the stored intent | Open | none | unchanged | |
| N21: the clawback notice prints "undefined 0.00" | **Fixed** | #1732 | `clawback-fanout.ts:11-32` validates the payload; the seed is fixed. Test: `payout-fanout.test.ts`. | The worker log on the seeded stack shows "Net amount GBP -32200.00". |
| N22: telephone limit approval records no actor or amounts | **Partly fixed** | #1732 | The actor and both amounts are now in the event (`telephone-bid-booking-staff.service.ts:103-110`). Still open: clerks can approve; the update and the event are not in one transaction; the URL's `saleId` is not checked against the booking. | |
| N23: fulfilment steps drop the actor | Open | none | `lot-fulfilment-admin.service.ts:51,75` | |
| N24: client services can lift any suspension | Open | none | unchanged | |
| N25: money and queue actions have no fresh-sign-in requirement | **Fixed** | #1732 | `dangerous-staff-actions.ts:167-179`. Tests: `bid-admin-step-up.refusal`, `dangerous-staff-actions.drift`, and the web step-up tests. | |
| N26, N27, N31 | Open | none | Unchanged files. | |
| N28: the 2FA gate passes when the session row is missing | Open | none | `two-factor-authorize-gate.middleware.ts:133` | |
| N30: the lot-picture job fails every minute | **Fixed** | #1732 | `drizzle-media-asset-processor.repository.ts:34-42`. Test: repository integration test. | |
| N32: CI browser gates never exercise invoices or notices | Open | none | E2E jobs still run with finance cron off. There is still no E2E for close, invoice, seller notice, AML hold or Reinstate. | |
| N33: integration fixtures collide in parallel | **Partly fixed** | #1732 | `bid.eligibility` has its own ids now. The new `lot-close-suspended-leader` test reuses legal-entity `7777…771`, which other suites use and which its clean-up deletes. | |

### Round-1 items that were open at round 2

| Item | Status on target | Fix | Proof |
|---|---|---|---|
| **PS P0-1:** seller organisation members can capture or refund their buyer's invoice | **Fixed** | #1720 | `routes/payments.ts:261,284` use `requirePlatformFinanceWrite`, the service re-checks, and the seller branch is gone. Tests: `payments.security.test.ts`, `payment-admin-ops.staff-only.test.ts`. **Live:** the seller organisation's member got `403` on capture and refund. |
| **PS P1-1:** any staff role can create an onboarding link | **Fixed**, but it also locks out finance (P2-5) | #1720 | `admin-stripe-connect.routes.ts:26,43` use `requirePayoutProcess`, with step-up enforced on the server. **Live:** read-only staff `403`, finance-only staff `403`, administrator past the guard (`400` on the empty body). |
| PS P1-2: unallocated disputes send no alert and do not hold the payout | **Fixed** (see P2-8, P2-9) | #1719 | Finance is alerted (`dispute-fanout.ts:117-163`). The transfer refuses while a dispute awaits allocation (`connect-transfer-initiation.service.ts:265`), and payout runs leave those payments out (`drizzle-payout.repository.ts:185-223`). Tests: `payout-dispute-hold.integration`, `drizzle-payout.dispute-hold.integration`. |
| **PS P1-3:** client services can reset 2FA, change the sign-in email of, or suspend LAX Admin staff | **Partly fixed** | #1719 | 2FA reset and email change now check LAX Admin roles and fail closed (`staff-target.ts`). **Suspension is still open:** `admin-user.service.ts:276` checks only `role === "staff"`. **Fix:** use `targetIsStaffAccount` in `assertModeratable`. |
| LAX P1-4: a dispute block is lost when possession is recorded | **Fixed** (see P2-7) | #1722 | `payout-dispute-guard.ts` applies to eligibility, the transfer (both the outer query and the locked re-read) and both mark-paid paths. Test: `shop-connect-payouts.integration`. |
| LAX P1-5: retry leaves a failed refund pending forever | **Fixed** | #1722 | The retry checks Stripe's state, then bumps `submit_generation`, which feeds the idempotency key. Late events for an older attempt are ignored. Migration 0419. Test: `shop-refund-safety.integration` (15). |
| LAX P1-6: a catalogue editor can change an artist's payee | **Fixed** | #1722 | Needs `payout.mark_paid` and a fresh sign-in (`admin-artist-identity.routes.ts:49-50,81-82`). Test: `admin-artist-identity.routes.test.ts`. |
| PS P1-7 (LAX): payouts have no deductions | **Open: owner decision** | none | Not audited, as instructed. |
| BJ P1-1: an equal plain bid takes the lead | **Fixed** | #1718 | `proxy-auto-bid.resolver.ts:81-92`; `bid.proxy-rules.integration`. **Live (E2E):** R-BJ3 in `bid-live-two-bidders.spec.ts` passed. |
| BJ P1-2: a maximum above the reserve never lifts the price | **Fixed, with a regression** (R3-P1-2) | #1718 | `bid-money.ts:61-73`, `auto-bid.service.ts:126-170`; reserve tests in `bid.proxy-rules.integration`. Not in E2E: the spec sets no reserve. |
| BJ P1-3: the maximum tie-break uses the wrong time | **Fixed for new maximums** (see P2-10, P2-11) | #1718 | New `max_auto_bid_set_at` column (migration 0418). **Live (E2E):** R-BJ5 passed once its `fixme` was removed in a temporary copy (P2-1). |
| BJ P2-7 (buyer-cancel half) | Open | none | `payment-buyer-ops.ts:114` |
| PS P2-7: a full refund ignores earlier refunds | Open | none | `payment-refund-ops.ts:68,147`. A Pay-several charge is larger than one invoice, so Stripe would accept the over-refund. |
| BJ P2-6, PS P2-1 | Open | none | Unchanged. |
| AA P1-5 (cutover doc, #1702) | Not in this scope | n/a | Not re-checked. |

## New findings

### P1

#### R3-P1-1: "Reinstate payment" captures money from a payer on an AML hold or sanctions block

**Where**
- `apps/api/src/services/payment/payment-blocked-capture-ops.ts:52-103` (`reinstateBlockedCapture`). Its dependencies (lines 16-24) include no compliance check.
- `payment-intent-succeeded.handler.ts:80` handles money for a cancelled invoice (the blocked-capture inbox) before it looks at the hold (`:132`).
- The other staff capture paths do check: "Mark paid" and "Capture and process" call `complianceReleaseHold` (`payment-admin-ops.ts:103,203`).

**Failure in plain words**
- A held payer's money that lands on a closed invoice goes to finance's blocked-capture inbox.
- When finance clicks Reinstate, the invoice is captured with no AML or sanctions check, and the seller becomes payable.
- This bypasses what #1727 set out to guarantee, and the staff member is not told that the payer is held.

**Proof (live, local stack, Stripe mocked)**
1. The buyer's invoice was closed, the buyer was put on hold, and a signed `payment_intent.succeeded` was posted. The webhook answered `payment_intent_succeeded_terminal_blocked`.
2. Finance (`accountant@`) called Reinstate through the BFF and got `200 {"ok":true}`.
3. The invoice became `captured`, with the charge recorded, while the hold was still set.

**Proposed fix**
- Before reopening, call the capture gate (`captureBlock`, the same check as the webhook) or `complianceReleaseHold`. When it blocks, refuse with a clear reason, or move the invoice to `requires_manual_review` with `aml_hold`.
- Add a test: hold set, blocked capture, then Reinstate does not capture.
- Related decision for the MLRO: the manual-review screen still offers "Refund" on `aml_hold` and `blocked` invoices (`manual-review-staff-list.tsx:309-311`), and `refundManualReviewPayment` has no compliance check. Returning money to a sanctions-blocked payer may not be allowed. More money now lands in this queue because of #1727.

#### R3-P1-2: a maximum the bidder lowers is ignored when the price is lifted to the reserve (regression from #1718)

**Where**
- `apps/api/src/services/auto-bid.service.ts:136-147` and `packages/bidding-runtime/src/bid/place-bid-pipeline.ts:207-243`: when the leader's new maximum reaches the reserve, a new lift row is inserted. The bidder's older rows are not updated.
- `packages/persistence/src/repositories/drizzle-bid.repository.ts:230-252` (`listBidderCeilingStates`): `DISTINCT ON (bidder_id) … ORDER BY ceiling DESC` takes the highest maximum on any row the bidder has.
- The settings-only path (`updateProxySettingsForBidderOnLot`) does update every row, so only the new lift path is affected.

**Failure in plain words**
- If the leader sets a maximum lower than one they set earlier, and that new maximum triggers the reserve lift, the earlier, higher maximum keeps bidding for them.
- They can be taken above the maximum they see on screen and then invoiced for it.
- **When it happens:**
  - staff lower the reserve on an active lot (a supported action, per the existing tests);
  - or a lot that was stuck below its reserve because of the old BJ P1-2 bug is changed after deploy.

**Proof.** A scratch integration test against real Postgres, by a helper agent, since deleted:
1. The reserve was £1,200. A bid £110 with a £1,000 maximum.
2. Staff lowered the reserve to £500. A set an £800 maximum.
3. The price lifted to £500, and the proxy settings showed £800. The ceiling read still returned £1,000.
4. B bid £900, and A then led at **£910**, above A's stated £800 maximum.

**Proposed fix**
- In the lift transaction, update or clear the bidder's earlier rows' maximums (call `updateProxySettingsForBidderOnLot`) before inserting the lift row.
- Better, close N12 by storing the maximum in one place per bidder per lot.
- Add this case to `bid.proxy-rules.integration`.

### P2

**Bidding**

1. **P2-1: R-BJ5 is still disabled in E2E.**
   - `apps/web/e2e/bid-live-two-bidders.spec.ts:243-246` keeps `test.fixme(true, "...fixed by #1718")`, although #1718 has merged.
   - A temporary copy without the `fixme` passed against the target. The spec also runs only in the weekly `e2e-stabilization` workflow, not on PRs.
   - **Fix:** remove the `fixme`, and consider adding the spec to a PR gate.
2. **P2-10 (plausible): plain bids and maximums are timed differently for the tie-break.**
   - A plain bid's tie time is `created_at` (`now()`, the start of its transaction, before it waits for the lot lock).
   - A maximum uses `clock_timestamp()`, taken after the lock (`drizzle-bid.repository.ts:249`, `schema/bids.ts:55`).
   - So a plain bid that started before a rival's equal maximum committed can win the tie.
   - **Fix:** take both times from `clock_timestamp()` under the lock, or from a sequence.
3. **P2-11: migration 0418 has no backfill.**
   - Existing rows keep a null `max_auto_bid_set_at` and fall back to the old rule. This matters for lots that are active at deploy.
   - **Fix:** deploy between sales, or backfill the active lots.

**Close and notices**

4. **P2-2: a relisted lot's seller notice is dropped.**
   - The notice key is `lot_ended_seller:{lotId}:{userId}` (`lot-ended-seller-notice.stager.ts:73`). The outbox key is unique for all time, and a relist keeps the lot id.
   - So the second close (sold or unsold) never reaches the seller. A helper agent's scratch integration test confirmed this.
   - **Fix:** add a close generation to the key, such as the `lot.ended` event id.
5. **P2-3: lots that never opened get no seller notice when a saleroom sale is ended.**
   - `sale-status-transition.service.ts:123-133` and `:169-182` record those lots as ended with no notice.
   - **Fix:** stage the seller notice in that loop.
6. **P2-4: a lot can be voided rather than unsold when every bidder at or above the reserve is suspended.**
   - This includes the case where the runner-up is below the reserve. The lot is voided as `no_valid_winner` (`clerk-lot-outcome.service.ts:172-189`).
   - That raises the staff anti-shilling alert, sends the seller the "voided" email, and never sets the unsold-choice deadline. A helper agent's scratch test confirmed this.
   - **Fix:** when suspension is the only reason no bid qualifies, end the lot as no sale.
   - Related (plausible): a draft lot left in an ended saleroom sale can still be scheduled, because `assertLotPublishable` refuses only draft sales.
7. **P2-12: the `lot_won` notice has `legalEntityId: null`.**
   - `settledLot` is built before `setWinner`. A win by an organisation therefore shows as personal, and that account's mute does not apply.
   - **Fix:** include `winnerId` and `buyerLegalEntityId` in `settledLot`.

**Money and staff**

8. **P2-5: finance-only staff cannot use the Connect onboarding-link or sync actions.**
   - #1720 gates these on `payout.process` for finance, but the routes are mounted behind `requirePlatformShell` (`routes/admin.ts:110,176`), and the page sits in `(platform)`. Both exclude finance-only staff.
   - **Live:** `accountant@` got 403. The route test passes only because it mounts the routes without the shell.
   - **Fix:** mount the routes on the finance router and move the page.
9. **P2-6 (needs a decision): an invoice marked paid by hand with no Stripe record is never paid out.**
   - The payout run now requires a charge or a payment intent (`drizzle-payout.repository.ts:167-170`). "Capture" (`admin_manual`) still accepts a pending invoice that has neither.
   - Collection then opens, but the seller is never paid, and nothing reports it.
   - **Fix:** refuse such a capture, or add an explicit "paid offline" record that payouts accept, and alert on captured invoices the payout run skips.
10. **P2-13 (plausible): a hold placed during webhook processing does not stop the capture.**
    - The hold is read before the transaction and the row lock (`payment-intent-succeeded.handler.ts:49`; group `payment-group-settlement.service.ts:103`).
    - **Fix:** read the hold again inside the transaction.
11. **P2-8: Bid manual "mark paid" ignores the dispute hold.**
    - `apps/api/src/services/payout/payout-admin.ts:244-265`. A payout held for an unallocated dispute looks like an ordinary `scheduled` payout in the admin UI, and finance can mark it paid by hand.
    - The Shop fix guarded both of its manual paths.
    - **Fix:** check `hasLineInUnallocatedDispute` in `markPaid`, and show the held state on the page.
12. **P2-9 (plausible): a dispute recorded during a transfer can miss the hold.**
    - `dispute-case-recorder.ts:172-173` does not take the payout row lock that `connect-transfer-initiation.service.ts:265` checks under.
    - **Fix:** lock the candidate sellers' open payouts (`lockOpenPayoutsForSellers`) when recording a dispute that needs allocation.
13. **P2-7 (LAX Shop): a Stripe inquiry that closes without loss holds the artist payout for good.**
    - `stripe-dispute.handler.ts:76-77` writes `opened` when a close event has no won or lost outcome (for example `warning_closed`), and the new guard treats `opened` as live.
    - An `updated` event that arrives after `closed` can also reopen a won dispute. There is no staff release action.
    - **Fix:** write `closed` when there is no outcome, have the guard ignore rows with `closedAt` set, and never move a closed dispute back to `opened`.
14. **P2-14 (plausible): one check-in race mislabels the audit.**
    - Two concurrent check-ins that both create the registration publish a second `decided` event, and a `bid_limit_changed` event that credits this check-in with the other one's limit.
    - **Fix:** derive `previousStatus` from the conflict row that the upsert returns.

**Note (not a bug):** only a Bid administrator can reset 2FA or change the email of a LAX-Admin-only staffer (`staff-target.ts:38`). This is intended; confirm the support runbook covers LAX `shop_admin` users.

## Flows run and result

| ID | Flow | How | Result |
|---|---|---|---|
| R-BJ1/2/3 | Live two-bidder journey | E2E `bid-live-two-bidders.spec.ts` on the local stack | Pass (2 passed, R-BJ5 skipped by `fixme`) |
| R-BJ5 | Maximum tie-break | Temporary copy of the spec without the `fixme` | Pass |
| R-BJ6 / B-09 / P-01 | Suspended leader, timed close, invoice | Hand-run (no spec) | Pass: hammer £1,700, invoice £1,955.00 (N1 fixed) |
| B-09 / M | Seller lot-ended notice | Hand-run (no spec) | Pass: one `lot_ended_seller` for the seller organisation's owner (N2) |
| R-PS1 | Seller organisation capture or refund | Hand-run | Pass: 403 on both |
| R-PS2 | Onboarding link by role | Hand-run | Read-only 403 (pass), finance 403 (P2-5), administrator allowed |
| N3 | AML hold or block, then succeeded webhook (Stripe mocked) | Hand-run | Pass: manual review for `hold` and `blocked`, captured with no hold |
| N3 / R3-P1-1 | Reinstate a blocked capture for a held payer | Hand-run | **Fail:** captured while the hold was set |
| N4 | Check in a rejected registration | Hand-run | Pass: 409, registration unchanged |
| A-12 | Staff suspend and restore | Hand-run | Pass (200 / 200) |
| N5, N6, N16-N18, N21, N25, N30, LAX P1-4/5/6, PS P1-2/3 | | Unit and integration tests only (no browser path) | Pass. N21 was also seen in the worker log. |

## Commands run

```text
git config --global user.name/user.email (as instructed)
git fetch origin main review-notes-audit-r2-bid-money-staff fix/r2-seller-notice-and-checkin fix/r2-bid-p2-bundle fix/lax-payout-dispute-refund-payee
git switch -c audit-r3-target origin/main                     # f1d19c81, local only
git merge --no-edit origin/fix/r2-seller-notice-and-checkin origin/fix/r2-bid-p2-bundle origin/fix/lax-payout-dispute-refund-payee   # clean
git diff 5f544eb2..audit-r3-target                             # 344 files; reviewed the in-scope part
service postgresql start; service redis-server start; createdb auction_ci
pnpm install --frozen-lockfile
# env: e2e-pr.yml browser-gates env, plus local-only placeholders: CRON_INTERNAL_SECRET,
#      STRIPE_SECRET_KEY (sk_test placeholder), STRIPE_PAYMENTS_WEBHOOK_SECRET (local)
pnpm --filter @auction/db... build && db:migrate && db:seed:local && db:seed:demo-full && db:seed:check-accounts && db:roles
OIDC_CLIENT_IDS=lax-bid-web,lax-shop-web,lax-shop-admin pnpm --filter @auction/db db:configure-oidc-clients
pnpm turbo run build --filter=@auction/{api,auth-app,web,worker,ws}
PORT=3001 api; PORT=3003 auth-app; PORT=3000 scripts/ci/start-e2e-web.mjs; PORT=3002 ws; worker
pnpm --filter @auction/web exec playwright test --project=setup-{staff,buyer,client,finance,readonly,org-roles} --no-deps
pnpm --filter @auction/web exec playwright test e2e/bid-live-two-bidders.spec.ts --project=public-chromium --no-deps --trace off
# temporary driver specs (suspended-leader close, notices, seller-org capture, onboarding link,
# check-in, Reinstate) and a fixme-less copy of the two-bidder spec: run, then deleted
# signed payment_intent.succeeded events posted to /webhooks/stripe/payments (local secret)
psql: read lot, bid, payment, notification_outbox, domain_events, sale_registration;
      local-only writes: copied a test lot, moved its end time, set and cleared an AML hold,
      reset the test invoice's status between webhook runs, inserted a rejected registration
# Tests re-run on the target (all pass; integration tests against Postgres, one file at a time):
(bidding)   proxy-auto-bid.resolver, bid-money, migration-0418-lock-timeout, ws redis-bridge,
            bid.proxy-rules.integration, drizzle-bid.update-proxy-settings.integration,
            bid.concurrency.integration, bid.eligibility.integration, drizzle-kyc-pending-exposure.integration
(close)     lot-close-suspended-leader.integration, sale-ending.integration, sale-status-transition,
            lot-ended-seller-notice.integration, create-lot-lifecycle.seller-notice.integration,
            worker-lot-lifecycle-notifications(.integration), create-worker-lifecycle-executor.integration,
            bid-critical-notification.stager.integration, drizzle-lot-seller-notice-recipient.reader.integration,
            drizzle-saleroom-check-in.repository.integration, saleroom-check-in.service, admin-check-in.routes,
            telephone-bid-booking.service
(money)     15 API unit files (602 tests), finance-runtime gate and held-checkout tests, 7 web files,
            payment-intent-succeeded.race.integration, payment-group.integration,
            drizzle-media-asset-processor.repository.integration
(staff)     staff-target.integration, two-factor-reset and staff-email-change routes, payout-dispute-hold.integration,
            drizzle-payout.dispute-hold.integration, drizzle-private-sale-deal-payment.repository.integration,
            dispute-fanout, connect-transfer*, shop-connect-payouts.integration, shop-refund-safety.integration,
            stripe-payment-refund.gateway, admin-artist-identity.routes, optional-auth, ws handshake/auth-expiry
# Scratch tests by helper agents (deleted): R3-P1-2 lowered maximum, P2-2 relist notice,
# P2-4 all-suspended close, P2-5 finance router mount, N11/N12 reads.
```

Launch blockers open: 0
