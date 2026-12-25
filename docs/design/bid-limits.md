# Sensible limits on bid amounts (design for approval)

lax bid. Design only; nothing here is built yet. Audited on `origin/main` at `36764513` on 21 December 2026.

Owner direction (recommended starting point): a confirm step when a bid or maximum is far above what the lot is expected to make, and a hard platform ceiling that staff can raise for a sale or a lot. This document keeps both and refines them using the code and how other auction houses handle this.

## In short

Today nothing on the server limits the size of a bid. `placeBidSchema` (`packages/validators/src/bid.ts`) checks only that the amount is positive, finite and has at most two decimals. The English strategy accepts any amount at or above the next bid (`packages/bidding-runtime/src/strategies/english.strategy.ts`). On test.lax.bid, a lot that started at £2,500 with no estimate took a bid of about £5.6bn. The bid won, an invoice of about £6.44bn was raised, and the amount inflated the Bid admin Home and Payments totals. On prod the same gap lets a slip of a few zeros, or a wrongly typed maximum, reach invoices, finance totals and Books.

The plan:

- **A confirm step on the server, not only in the browser.** When the amount a bid commits the bidder to is more than ten times the lot's reference amount, and over £1,000, the API refuses the first attempt. It returns `large_bid_confirmation_required` with a short-lived, signed confirmation token. The bid goes through only when it is sent again with that token. The token works once, for this person, this account, this lot and this exact amount. The lot page shows the confirm step. Scripts and stale clients cannot skip it.
- **The reference amount** is the high estimate or the next bid, whichever is higher. When there is no estimate, it is the next bid, and the next bid is never below the starting price. This is the rule the lot page already uses for typed maximums (`isLargeMaximum`). It moves to the server, and the copy changes when there is no estimate.
- **A hard ceiling.** Any bid, maximum or absentee bid above the lot's bid ceiling is refused with `bid_above_ceiling`, with no option to confirm. The platform default is **£100,000,000**. A sales manager or administrator can raise the ceiling for one sale or one lot, up to a fixed technical maximum of £1,000,000,000. Raising it needs a recent sign-in and a reason, and every change is audited.
- **Every channel, one guard.** Web bids, maximums (auto-bid), absentee bids, telephone and paddle bids entered by staff, and proxy answers all pass the same guard inside the bid transaction, after the lot is locked. Staff get the same confirm step in the clerk console. Staff cannot go past the ceiling. A sales manager raises the ceiling first.
- **Rollout in two steps.** The ceiling is enforced from day one. The confirm rule runs for one week in shadow mode: the server logs and counts what it would have asked. Then it is switched on.

The incident bid (about £5.6bn on a lot that started at £2,500) would have been refused by the ceiling. A bid of £25,000 or more on the same lot would have needed a confirm.

## Goals and non-goals

**Goals**

1. Stop slips in amounts (extra zeros, a mistyped maximum) from becoming binding bids without a second, explicit yes from the bidder.
2. Make it impossible for any channel to store a bid, maximum or absentee bid above a ceiling that staff control.
3. Keep invoices, hammer totals, Payments totals and Books free of amounts no real lot could reach.
4. Keep genuine high bids easy: one extra tap for the bidder, one extra click for the clerk, no change for bids near the estimate.
5. Leave a clear audit trail: who confirmed what, who changed which ceiling and why, and what was refused.

**Non-goals**

- Per-bidder spending limits or credit checks. Those already exist as organisation bidding limits, buyer agent authorisations and registration bid limits, and they stay as they are (see "What the code does today").
- Deposits or financial references for high-value lots. These are noted in the research section as a possible later step.
- Cleaning up the test data from the incident. The test invoice is credited through the normal path (`docs/design/buyer-default-and-refunds.md`), and that work is separate.
- Leaving test sales out of the Home and Payments totals. That is covered in `docs/design/staff-sales-atg-state.md` (B6).
- Currencies other than GBP. Estimates are GBP only today (`packages/validators/src/lot/marketing.test.ts`).
- Bids taken on ATG. LAX takes no bids there (see below).

## What the code does today

### Where bids are placed

| Surface | Entry point | Amount checks today |
|---|---|---|
| Lot page: next bid and typed or chosen maximum | `POST /bids` (`apps/api/src/routes/bids.ts`), then `bidding-place-bid-http-application.service.ts`, then `IBidPlacer` (`packages/bidding-runtime/src/bid.service.ts`, `bid/place-bid-pipeline.ts`) | `placeBidSchema`: positive, finite, 2 decimals, `maxAutoBidAmount >= amount`. No upper bound. |
| Set or raise a maximum (auto-bid) | `POST /lots/:id/auto-bid` (`apps/api/src/routes/lots/bidding.routes.ts`, `setAutoBidBodySchema` in `packages/validators/src/auto-bid.ts`), then `bidding-auto-bid-http-application.service.ts` | Positive and finite only. **No two-decimal check** and no upper bound. |
| Absentee bid (in-room sales; also a maximum left before a lot opens) | `POST /lots/:id/absentee-bids` (`scheduleAbsenteeBidBodySchema`, `packages/validators/src/lot/lifecycle.ts`), then `packages/bidding-runtime/src/absentee-bid.service.ts`. The worker replays it when the lot opens (`replayScheduledForLot`, `apps/worker/src/bidding/create-worker-bidding.ts`). | `max(1e12)`, which is £1 trillion. |
| Telephone bids entered by a clerk | `apps/api/src/routes/admin/saleroom.routes.ts`, then `AdminLiveBiddingApplicationService.placeTelephoneBid` (`apps/api/src/services/admin/admin-live-bidding-application.service.ts`), with `placedVia: "telephone"` | `adminTelephonePlaceBidBodySchema`: `max(1e12)`. |
| Paddle (in-room) bids entered by a clerk | Same service, `placePaddleBid` / `placeClerkPaddleBid`, with `placedVia: "saleroom"` | `max(1e12)`. |
| Telephone booking limit increase (bidder asks) | `telephoneBookingLimitIncreaseBodySchema` (`packages/validators/src/telephone-booking.ts`) | `max(1e12)`. |
| Proxy (auto-bid) answers | `ProxyAutoBidResolver` (`packages/bidding-runtime/src/bid/proxy-auto-bid.resolver.ts`) | Bounded by the bidder's stored maximum only. |
| Re-offer to the underbidder | `apps/api/src/services/reoffer/*` | Offers the underbidder's own earlier bid. No new amount is entered by the bidder. |
| ATG / white label | `atg_lot_link` (`packages/db/src/schema/atg-sync.ts`) | **Creates no LAX bids.** It only stores ATG's `current_max_bid` and `hammer_price`, as `numeric(12,2)`. ATG hammer is shown on the Home hammer card but is never written to LAX lots, invoices or payouts (`docs/design/staff-sales-atg-state.md`). |

There is no separate "quick bid" control on cards or lists. On the lot page, the fastest path is the dialog's "next bid" mode. In the clerk console, the fastest path is the "Quick amounts" chips (minimum bid, then two and five increments up) in `apps/web/src/features/saleroom/components/clerk-console/lot-on-block-panel.tsx`. Neither of these can produce a large jump on its own. A large jump needs a typed amount, or a call that does not come from these screens.

Every placement runs `BidPrePlacementValidator` before its transaction (`packages/bidding-runtime/src/bid/bid-pre-placement.validator.ts`). Inside the transaction it runs `validateLotForBid` with the lot row locked, `applyStrategyBidValidation`, and the organisation limit guard (`bid/bid-placement-limit.guard.ts`), which checks `committedAmount` = max(bid, maximum). This is the place to add the new guard.

### Increments

There is no increment table. Each lot has one flat `min_bid_increment` (`packages/db/src/schema/lots.ts`), plus optional auto-bid step bounds or presets (`autoBidStepMin`, `autoBidStepMax`, `autoBidStepPresets`). The pick list offers the next bid plus 19 increments (`VALID_BID_AMOUNT_COUNT`, `packages/domain/src/lot-page/next-bid.ts`). A typed maximum is snapped down onto the ladder (`snapTypedMaximum`, `packages/domain/src/lot-page/typed-maximum.ts`).

### The confirm that exists today (client only)

- **"Outbid while confirming".** `seenNextBid` is the next bid the bidder was shown. When the server refuses an amount below the minimum, it uses `seenNextBid` to tell "outbid while you confirmed" apart from "invalid amount" (`amountRefusal`, `packages/domain/src/lot-page/place-bid-refusal.ts`). It is not a size check.
- **"That's a very large maximum".** `isLargeMaximum` (`typed-maximum.ts`, `LARGE_MAXIMUM_FACTOR = 10n`) holds a *typed maximum* until the bidder presses "Yes, use £X" (`apps/web/src/components/lot-page/bid/bid-maximum-field.tsx`, state `largeConfirmed` in `apps/web/src/lib/lot-page/bid-dialog/bid-dialog-state.ts`). It has three gaps:
  1. it lives only in the browser, so the API accepts the same amount without it;
  2. it covers typed maximums only, not a next-bid amount or a sealed bid;
  3. the copy always says "more than ten times the high estimate", even when the lot has no estimate and the reference was the next bid.
- `parseTypedAmount` accepts up to 12 integer digits (just under £1 trillion).

### Per-bidder limits that already exist

These stay as they are. The new guard sits beside them and does not replace them.

- **Organisation bidding limits.** `legal_entity_bidding_limit`, checked by `BiddingLimitGate` (`bid/bidding-limit.gate.ts`).
- **Buyer agent authorisations.** Per lot and in total (`bid-authority.service.ts`).
- **Registration bid limits.** Set at check-in or later. This is already a step-up "amount_change" action (`apps/api/src/middleware/dangerous-staff-actions.ts`).
- **Telephone booking limits.** Including the bidder's limit-increase request.
- **Refusal plumbing we reuse:**
  - `BidLimitRefusalNotifier`, which tells the bidder why a limit refused them (`apps/api/src/services/bidding/bid-limit-refusal.notifier.ts`);
  - `StaffBidLimitRefusalRecorder`, which writes the `bid.staff_bid_refused_at_limit` audit event (`apps/api/src/services/admin/staff-bid-limit-refusal.recorder.ts`);
  - the typed refusal mapping `typedPlaceBidRefusal` (`place-bid-refusal.ts`).

There are no deposits.

### Estimates, starting price and settings

- `lot.starting_price`, `reserve_price`, `buy_now_price`, `current_price` and `min_bid_increment` are all `numeric(18,2)`.
- The estimate is in `lot.marketing_details.estimate = { low, high, currency }`. It is optional, GBP only, and edited through `updateLotMarketingDetailsSchema`. A change emits `lot.estimate_changed`.
- `sales` has no bidding-limit field. Sale-level money settings today are the buyer's premium (`buyer_premium_rate`, `buyer_premium_tiers`).
- Platform settings live in key/value tables: `bid_finance_setting` (text values, `updated_by`) and `bid_catalogue_setting` (booleans).
- Lots are edited in the lot form (`apps/web/src/components/admin/lot-form/steps/catalogue/catalogue-bidding-section.tsx`, built from `@auction/staff-ui` fields such as `StaffMoneyField`). Sales are edited in the sale setup wizard and sale detail tabs (`apps/web/src/components/admin/sale-form/*`, `sale-detail/tabs/*`). Platform settings pages are under `apps/web/src/app/admin/(platform)/settings/`.

### Roles and audit

- **Roles.** From `packages/types/src/role-policy/staff-capability-matrix.ts`:
  - `administrator` holds everything;
  - `sales_manager` holds `auction.manage`;
  - `saleroom_clerk` holds `saleroom.operate`, so a clerk can run the saleroom but cannot edit sales;
  - `cataloguer` holds `catalogue.write`.
- **Access requirements.** `SALES_ACCESS` is `auction.manage` or `platform.admin.full`. `LOTS_ACCESS` adds `catalogue.write` (`packages/types/src/admin-access.ts`).
- **Step-up.** Sensitive staff writes are listed once in `dangerous-staff-actions.ts`, which has an `amount_change` category.
- **Audit.** The audit log is the domain event stream (catalogue in `packages/types/src/domain-event-catalog/registry.ts`, labels in `apps/web/src/lib/admin/domain-event-labels.ts`).

### Where a bad amount lands

- **Hammer totals.** `sumEndedLotHammer` (`packages/persistence/src/repositories/lot/lot-analytics-queries.ts`) feeds the Home hammer card.
- **Invoices.** The invoice is raised from the winning bid.
- **Books.** Books syncs the invoice.
- **No check anywhere.** No step on this path checks whether the amount is plausible.

## Research: how others handle very large or jump bids

These are summaries of published behaviour. Exact rules vary by sale and region.

- **Christie's, Sotheby's, Phillips, Bonhams.** The control is *who may bid*, not a per-bid confirm. Bidders register per sale. For high-value ("premium") lots, the house may require pre-registration, financial references or a deposit before it accepts bids. Sotheby's publishes deposit and pre-registration rules for premium lots. Christie's says it may ask for a reference or deposit for live and online bidding. Phillips and Bonhams publish similar registration terms. The online bid buttons offer the next increment, and typed maximums are checked against the increment table.
- **the-saleroom (ATG).** The auctioneer approves registration per auction, and can set a bidding cap for the auction (sometimes tied to a deposit). Max bids are secret, and the system bids only as needed.
- **LiveAuctioneers.** Auction houses can set a per-sale bid limit for each bidder, often for new bidders, manually or through auto-approval rules. The bidder sees the limit when registering and bidding, and can ask the house to raise it. Lowering a limit does not cancel bids already placed.
- **eBay.** Bids are binding. A typo in the amount (for example $99.50 instead of $9.95) is one of the few accepted reasons to retract a bid, and the bidder must re-bid the right amount at once. Near the end of a listing, retraction is limited by time.

What this tells us:

1. **Per-bidder caps and approval are standard.** lax bid already has them (organisation limits, registration bid limits, buyer agent authorisations).
2. **Nobody lets a typo stand.** eBay deals with it after the fact (retraction). An up-front confirm is kinder and fits an art platform better: a retracted bid at the close of a lot is unfair to other bidders.
3. **Ceilings exist in practice.** Houses gate premium lots behind extra checks. A platform ceiling that staff raise per sale or per lot is the light-weight version of that gate.

## Rules

All comparisons are in pence (integer minor units, using `money-compare`). They are never floating point. GBP only.

### R1. Committed amount

The amount checked is what the action commits the bidder to: max(bid, maximum). This is the existing `committedAmount`. For an absentee bid, it is the maximum. For a sealed bid, it is the bid. For a Dutch lot, it is the current price, which is never above the starting price.

### R2. Effective ceiling

```
effectiveCeiling(lot) = min(max(platform default, sale.bid_ceiling, lot.bid_ceiling), £1,000,000,000)
```

A missing override is left out of the max. The largest of the platform default (£100,000,000), the sale's ceiling and the lot's ceiling applies, so an override can only raise the ceiling and a lower one is ignored (D6). It is capped at the technical maximum.

- An override may only raise the ceiling: it must be at least the value it replaces.
- An override can never go above the technical maximum of £1,000,000,000.
- A lot not in a sale uses its own override or the platform default.
- A committed amount **equal to** the ceiling is allowed. Above the ceiling is refused (`bid_above_ceiling`, HTTP 400), with no confirm option.

### R3. Large-bid threshold (confirm)

```
reference = max(highEstimate ?? 0, nextBid)        // nextBid >= starting price
large     = committed > 10 × reference  AND  committed > £1,000
```

- **Next bid** is the lowest amount the server accepts now (`nextBidAmount`). It is the starting price before any bid. For a sealed lot it is the starting price.
- **No estimate.** The reference is the next bid. Example: a lot starting at £2,500 with no estimate asks above £25,000.
- **Estimate below the current price.** When the bidding has passed the estimate, the next bid takes over as the reference, so a lot running hot does not keep asking.
- **Exactly 10× is not large.** The comparison is strictly greater, matching `isLargeMaximum` today.
- **The £1,000 floor.** It stops the confirm step from firing on low-value lots (for example a £10 lot and a £150 maximum), where a slip costs little. The floor is a code constant, not a setting.
- **Raising a maximum.** A leader raising their own maximum is checked on the new maximum, against the same reference.
- **Server first, client mirror.** The server's answer decides. The client runs the same pure function (from `@auction/domain`) only to show the confirm before the first request, and the server confirms it.
- **Order seen by the bidder.** The lot page does not know the ceiling, so it asks for the confirm first. An amount that is both large and above the ceiling is confirmed, and then refused with `bid_above_ceiling`. The client is not given the ceiling in this change.

### R4. Order of checks

Inside the bid transaction, after the lot is locked, the checks run in this order:

1. lot and status checks (existing);
2. strategy validation (existing);
3. **ceiling (R2)**;
4. organisation and authority limits (existing);
5. **large-bid confirmation (R3)**.

The ceiling comes first, because it is cheapest and its message is clearest. The confirm comes last, so a bidder is never asked to confirm a bid that a limit would refuse anyway. The pre-transaction check in `BidPrePlacementValidator` runs R2 and R3 early on the unlocked lot, so most refusals come back fast. The check inside the transaction is the one that decides.

## Server-side enforcement

The browser's confirm is UX only. Without the server, the incident repeats for any caller that does not use the lot page.

### Confirmation token

When R3 says "large" and the request carries no valid token, the server refuses:

```json
{
  "error": {
    "code": "large_bid_confirmation_required",
    "status": 409,
    "details": {
      "amount": "56000.00",
      "reference": "5000.00",
      "referenceKind": "estimate_high",
      "factor": "10",
      "confirmationToken": "<opaque>",
      "expiresAt": "2026-12-21T12:05:00Z"
    }
  }
}
```

`referenceKind` is `estimate_high` or `next_bid`. The client sends the same request again with `largeBidConfirmation: "<token>"`. The new field is added to `placeBidSchema`, `setAutoBidBodySchema`, `scheduleAbsenteeBidBodySchema` and the two clerk schemas.

**What the token is.** An HMAC-SHA256 token in the same style as `enquiry-draft-token.ts`, signed with a new server secret. Its payload:

- token id (random);
- `userId` and `buyerLegalEntityId`;
- `lotId`;
- channel (`web`, `auto_bid`, `absentee`, `telephone`, `saleroom`);
- committed amount in pence;
- expiry: issued plus **10 minutes**.

**What the server checks.** Under the lot lock, when R3 still says "large", the token must meet all of these:

- **Genuine.** The signature verifies.
- **Not expired.** The token is within its 10 minutes.
- **Same person and account.** The user and account match the request. For staff channels, the clerk is the user.
- **Same lot and channel.** Both match the request.
- **Same amount.** The committed amount is *exactly* the amount in the token. A different amount needs its own confirm.
- **Unused.** The token id is not in `bid_large_confirmation_use`. The server inserts it in the same transaction as the bid. The table's primary key enforces single use atomically, so two racing requests cannot both use one token, and a token can never be used again.

A token that fails any of these gets `large_bid_confirmation_invalid` (409), with a fresh token in the details so the client can ask again.

**Why not a boolean flag.** A boolean `confirmed: true` is trivial to send from a script, and an old client can keep sending it forever. The token proves that this person was shown this amount for this lot in the last ten minutes, and it cannot be replayed. The existing idempotency key (`Idempotency-Key`, `place-bid-idempotency.ts`) still collapses transport retries of the same request. A retry of a committed bid returns the stored result and does not touch the token again.

**After a lost answer.** The promise that the bidder is not asked a second time covers the open-lot place-bid path: the dialog keeps the yes, the token and the idempotency key, so "Try again" resends the same request and the server replays what it did. The scheduled-maximum path (absentee schedule) may ask again after a lost answer. That has no money effect: the maximum is replaced by the new one and never doubled. Tracked as a follow-up.

**Stale threshold.** The token is about the amount, not the threshold. When the reference rises between the refusal and the retry (a new bid, or a raised estimate) and the amount is no longer "large", no token is needed and any token is ignored. When the amount is still large, the token is valid only if it is for the same amount.

### Shadow mode

For the first week, `BID_LARGE_CONFIRM_MODE=shadow` makes the server compute R3 and log and count it, but not require the token. The lot page shows the confirm step from the first deploy anyway. The ceiling (R2) is enforced from the first deploy, with no shadow mode. After a week the mode becomes `enforce`. It is set per environment: test goes to `enforce` first.

## Auto-bid maximums and absentee bids

- **Setting or raising a maximum.** Through `/bids` with `maxAutoBidAmount`, or through `/lots/:id/auto-bid`. R1 to R3 apply to the maximum. The step amount gets the same two-decimal rule as the bid (this closes the gap in `setAutoBidBodySchema`).
- **Proxy answers.** The resolver works within a maximum the bidder has already confirmed, so it never asks again. It never places a bid above the effective ceiling. When the answer needed would be above the ceiling, the proxy stops as if its maximum were reached, and the rival keeps the lead. The stored maximum is left as the bidder set it, so a ceiling that is raised later gives them the full maximum back. This can only happen for a maximum stored before this change or before a ceiling was lowered. Only the platform default can go down (see D6).
- **Absentee bids.** R1 to R3 run when the bid is booked. The token is checked then, and the confirmation is stored on the absentee row (`large_confirmed_at`). It is never needed again at replay. At replay, the worker re-checks only the ceiling. When the maximum is now above the ceiling, the replay caps it at the ceiling, records `bid.amount_capped_at_ceiling`, and the bidder is told by the existing notification dispatcher.
- **Telephone booking limit increases.** These are checked against the ceiling only. A booking limit commits no bid, so no confirm is needed. The same check applies when a booking is created with a maximum and when staff approve a pending increase. A booking covers its lots of interest, or every lot of the sale when it names none, so the limit is refused only when no lot among them could take it: the highest ceiling decides.

## Staff and clerk entry

- **The same rules apply.** Telephone and paddle bids entered by a clerk, and absentee bids staff enter for a client, follow R1 to R3. The clerk is the token's user, and the audit records both the clerk and the bidder.
- **Confirm in the console.** The clerk console shows the confirm inline in the bid panel, as one extra click. The round trip is fast enough for a live sale, and the rule only fires at more than ten times the reference.
- **No staff override of the ceiling at bid time.** Not even an administrator can place a bid above the ceiling. The way past it is to raise the lot's or sale's ceiling (see "Configuration"), which is audited and needs a recent sign-in. A saleroom clerk cannot change ceilings, so they ask a sales manager.
- **Readiness check.** To keep sales moving, the sale readiness check (`drizzle-admin-sale-readiness.reader.ts`) flags any lot whose high estimate × 10 is above its effective ceiling, so ceilings are raised before the sale starts.
- **Audit.** These events are written:
  - Every confirmed large bid writes `bid.large_bid_confirmed` (all channels). It records:
    - the channel;
    - the amount and the reference;
    - the reference kind;
    - the clerk, when there is one.
  - A staff-placed bid refused at the ceiling is recorded through `StaffBidLimitRefusalRecorder`, with a new limit kind `ceiling`, as `bid.staff_bid_refused_at_limit`. The best-effort write and the failure counter behave as they do today.

## Configuration: where the ceiling lives and who may change it

| Level | Storage | Who may change it | Where in Bid admin |
|---|---|---|---|
| Platform default | New key/value table `bid_bidding_setting` (`key`, `value`, `updated_at`, `updated_by`), key `bid_ceiling_default`, seeded at `100000000.00` | `administrator` only (`platform.admin.full`) | Settings › Bidding (new page, `apps/web/src/app/admin/(platform)/settings/bidding/page.tsx`) |
| Sale | `sales.bid_ceiling numeric(18,2) NULL` | `sales_manager`, `administrator` (`SALES_ACCESS`) | Sale detail › Overview, "Bidding" panel, with a "Change ceiling" sheet |
| Lot | `lot.bid_ceiling numeric(18,2) NULL` | `sales_manager`, `administrator`. **Not** cataloguers: `LOTS_ACCESS` lets `catalogue.write` edit lots, so this field needs `SALES_ACCESS` on top. | Lot form › Catalogue › Bidding section |

The platform default ceiling is cached for 30 seconds per process, so a change takes up to 30 seconds to apply.

Every change to a ceiling:

- **Step-up.** The change is listed as a step-up `amount_change` action in `dangerous-staff-actions.ts`.
- **Reason.** It needs a reason of 3 to 500 characters, the same bounds as staff role changes.
- **Audit.** It writes one domain event: `lot.bid_ceiling_changed`, `sale.bid_ceiling_changed` or `bidding_setting.changed`. The event carries the old and new values, the reason and the staff member, and it shows in the audit log with a label.
- **Checks.** It is refused when:
  - the new value is below the value it replaces (`ceiling_below_current`);
  - it is above £1,000,000,000 (`ceiling_above_maximum`);
  - for a lot, it is below the lot's starting price, reserve, buy-now price or high estimate (`ceiling_below_lot_prices`).
- **Clearing an override.** Setting an override back to empty is allowed. It is refused if the lot's current price or any standing maximum is above the value that would then apply.

The lot form and sale form also refuse a starting price, reserve, buy-now price or estimate above the effective ceiling. The refusal names the ceiling and who can raise it.

## UX copy

All copy is in sentence case. Amounts use `formatMoneyMajor` and never show pence when there are none. Product names are lowercase.

### Bidder: confirm step (lot page dialog)

The step replaces the dialog's summary step. It is used for the next bid, a typed or chosen maximum, a sealed bid and an absentee maximum. The existing inline notice in `bid-maximum-field.tsx` is removed, so there is one confirm step, not two.

| Element | Copy |
|---|---|
| Title | Check this amount |
| Body, with estimate | £56,000 is more than ten times the high estimate of £5,000. |
| Body, no estimate (or bidding above the estimate) | £56,000 is more than ten times the next bid of £2,600. |
| Second line, bid | If you win, you pay £56,000 plus the buyer's premium. |
| Second line, maximum | We bid for you up to £56,000, only as much as needed to keep you in the lead. |
| Primary button, bid | Yes, bid £56,000 |
| Primary button, maximum | Yes, set £56,000 as my maximum |
| Primary button, absentee | Yes, leave £56,000 as my maximum |
| Secondary button | Change amount |
| Expired or mismatched token | This check timed out. Look at the amount again and confirm it. |

**Layout.**

- **Desktop.** The step uses the existing dialog width. The amount is in the title row's tabular figures, and the two buttons sit side by side, primary on the right.
- **375px.** The dialog is the existing bottom sheet. The buttons stack full width, primary first, each at least 44px tall. The body wraps, and the amount never breaks across lines.
- **Light and dark.** The step uses the kit's warning `Notice` tone tokens only, with no new colours. The warning icon and the word "Check" carry the meaning, so it does not depend on colour.

### Bidder: refusals

| Code | Title | Body | Actions |
|---|---|---|---|
| `bid_above_ceiling` | This amount is too high to bid online | lax bid accepts bids up to £100,000,000 on this lot. The highest you can bid is £99,999,000. To bid more, contact client services. | Change amount · Contact client services |
| `lot_at_ceiling` | This lot is at its online bidding limit | The next bid would be above £100,000,000, the most lax bid accepts on this lot. Contact client services to bid. | Contact client services |
| `amount_capped_at_ceiling` (notification) | Your maximum on lot 12 was lowered | Your maximum was above £100,000,000, the most lax bid accepts on this lot, so we bid up to £100,000,000 for you. | View lot |

**Telephone booking variant.** A booking limit uses the `bid_above_ceiling` copy with "set" for "bid" ("The highest you can set is …"), and it names the booking's scope: "on this lot" for one lot, "on these lots" for several, and "in this sale" for a whole-sale booking. The staff approval path uses the clerk copy instead, with the same scope wording: "£X is over this lot's bid ceiling of £Y. A sales manager can raise it in the lot's bidding settings."

For several lots the clerk copy is "£X is over the highest bid ceiling of these lots, £Y. A sales manager can raise it in the lots' bidding settings." For a whole-sale booking it is "£X is over the highest bid ceiling in this sale, £Y. A sales manager can raise it in the sale's or a lot's bidding settings."

### Clerk console (Bid admin)

| Moment | Copy |
|---|---|
| Large amount, inline warning in the bid panel | £56,000 is more than ten times the high estimate (£5,000). |
| Buttons | Yes, enter £56,000 · Change amount |
| Above ceiling | £150,000,000 is over this lot's bid ceiling of £100,000,000. A sales manager can raise it in the lot's bidding settings. |
| Large amount, no estimate (or bidding above it) | £56,000 is more than ten times the next bid (£2,600). |
| Check timed out | This check timed out. Look at the amount again and confirm it. |
| Lot at ceiling | The next bid would be over this lot's bid ceiling of £100,000,000. A sales manager can raise it in the lot's bidding settings. |

The last three rows are not in the original table; they follow the bidder's copy. In the console the check replaces the Place button until the clerk answers, the refusals sit above the form like the other limit refusals, and money in this copy drops pence when there are none. The console does not know the ceiling, so an amount that is both large and above it is confirmed first, then refused, as in the bidder's dialog.

### Staff settings

| Place | Label | Hint |
|---|---|---|
| Lot form, Bidding section (`StaffMoneyField`) | Bid ceiling | Leave empty to use the sale's ceiling (£100,000,000). Bids above the ceiling are refused. |
| Sale Overview, Bidding panel | Bid ceiling | Applies to every lot in this sale unless a lot sets its own. Platform default: £100,000,000. |
| Settings › Bidding | Default bid ceiling | The most any bid can be unless a sale or lot raises it. Up to £1,000,000,000. |
| Reason field (every change) | Reason for change | Shown in the audit log. |
| Sheet button | Save ceiling |
| Error: below current | The ceiling can only go up. It is £100,000,000 now. |
| Error: above maximum | The ceiling can be at most £1,000,000,000. |
| Error: below lot prices | The ceiling must be at least the lot's high estimate (£120,000,000). |
| Readiness item | 2 lots have a high estimate above a tenth of their bid ceiling. Raise their ceiling before the sale. |

All three use the shared kit (`@auction/staff-ui`): `FormSection`, `StaffMoneyField` with its `MoneyInput`, the sheet from `sheet-dialogs`, and the existing `form-error-summary` pattern. The design follows `docs/design/staff-design-standard.md`.

## Accessibility

- **Focus.** When the confirm step opens, focus moves to its title. The step change is announced through the dialog's existing `aria-live` region. "Change amount" returns focus to the amount field.
- **Button names.** The primary button's accessible name includes the amount ("Yes, bid £56,000"), so a screen reader user hears what they are confirming.
- **Default button.** Enter does not confirm by default: the focus starts on the title, not the primary button. This avoids a double Enter going straight through.
- **Refusals.** Refusal notices use `role="alert"` (the kit's `Notice alert`). In the clerk console, the warning is announced politely, so it does not interrupt the live call-out.
- **Size, motion and contrast.** Touch targets are at least 44px at 375px. There are no motion-only cues, and `prefers-reduced-motion` keeps the step change instant. Contrast follows the kit tokens in both themes.

## Error codes

| Code | HTTP | Raised by | Details |
|---|---|---|---|
| `large_bid_confirmation_required` | 409 | All bid channels | `amount`, `reference`, `referenceKind`, `factor`, `confirmationToken`, `expiresAt` |
| `large_bid_confirmation_invalid` | 409 | All bid channels | The same as above, with a fresh token |
| `bid_above_ceiling` | 400 | All bid channels and booking limit increases | `ceiling`, `maxAllowed` (largest valid step at or below the ceiling) |
| `lot_at_ceiling` | 400 | All bid channels | `ceiling` |
| `ceiling_below_current`, `ceiling_above_maximum`, `ceiling_below_lot_prices` | 400 | Ceiling settings routes | `current`, `maximum`, `required` |
| `large_bid_confirmation_unavailable` | 503 | All bid channels | None. Raised only when `enforce` is on and the process has no token service, so a large amount fails closed instead of going through. |
| `lot_estimate_currency_unsupported` | 400 | All bid channels | None. The lot's estimate is not in pounds, and the rules do not guess (see "Edge cases"). |

**Clerk console.** The two clerk routes answer a refusal of the amount rules with the same `details` (the confirmation token, or the ceiling and `maxAllowed`), next to `error`, `code` and `refusal`, so the console can offer the confirm step. A bid refused at the ceiling is recorded as `bid.staff_bid_refused_at_limit` with `limit_kind: "ceiling"`, the ceiling as `limit` and `maxAllowed` as `available`.

`PLACE_BID_ERROR_CODES` gains `large_bid_confirm` and `above_ceiling` as typed codes. The two `large_bid_confirmation_*` codes map to the first, and `bid_above_ceiling` and `lot_at_ceiling` map to the second (`place-bid-refusal.ts`), so older clients keep the plain `message`. Schema bounds also change: every money field in a bid schema gets `.max(1_000_000_000)` (the technical maximum) as a cheap first line, in place of the mixed `1e12` and missing bounds used today.

## Analytics and logging

- **Metrics.** A Prometheus counter `auction_api_bid_amount_guard_total{outcome, channel}`, where `outcome` is `confirm_required`, `confirmed`, `confirm_invalid`, `refused_ceiling`, `capped_ceiling` or `shadow_would_confirm`. This shadow count is the evidence for switching to enforce. Add an alert when `refused_ceiling` on web is more than 5 an hour, which could mean scripted probing or a broken client.
- **Logs.** Structured log lines carry the lot id, the channel, the outcome and the multiple (amount ÷ reference, rounded). No names, no emails. Amounts are logged only in the audit events, which are under the existing PII allowlists (`packages/types/src/domain-event-pii/allowlists.ts`).
- **Domain events.** `bid.large_bid_confirmed`, `bid.amount_capped_at_ceiling`, `lot.bid_ceiling_changed`, `sale.bid_ceiling_changed`, `bidding_setting.changed`, and the extended `bid.staff_bid_refused_at_limit`.
- **No third-party analytics.** No new marketing events, and bid amounts are never sent to GA4 or Meta.

## Edge cases

- **Currency.** GBP only. When another currency is added, the ceiling and the £1,000 floor need a currency of their own. The check refuses any lot whose estimate currency is not GBP, rather than guess.
- **Exactly at a limit.** 10 × reference is not large; the ceiling itself is allowed.
- **An increment that jumps past the ceiling.** For a maximum, `maxAllowed` is the largest ladder step at or below the ceiling. When the next bid itself is above the ceiling, the lot answers `lot_at_ceiling` and Bid admin raises an attention item on the lot. In practice this only happens near £100m.
- **The bidding moves while the bidder confirms.** The existing `seenNextBid` handling still applies. When the bidder was outbid, they get `outbid_during_confirm` before any size check.
- **Live and in-room sales.** The confirm adds one round trip. Anti-snipe is skipped for saleroom lots as today. Online bidders in a hybrid live sale see the same dialog step, and the clerk sees the inline confirm.
- **Sealed bids.** These are the most exposed: the bidder sees no other bids, and the bid is the price. R3 applies with the reference being the high estimate or the starting price.
- **Dutch lots.** The amount is the current price, so no confirm is needed. The ceiling is enforced on the starting price when the lot is saved.
- **Buy it now.** The amount is the buy-now price, which was checked against the ceiling when the lot was saved. No confirm.
- **Re-offers to the underbidder.** The underbidder accepts their own earlier bid, which already passed these rules, so no new check is needed. When staff type an amount in a re-offer, it is checked against the ceiling only.
- **Estimates changed mid-sale.** The rule reads the estimate under the lot lock. A change emits `lot.estimate_changed` as today.
- **Organisation and agent limits.** These are unchanged. A bid can pass the ceiling and still be refused by an organisation limit, with the existing message.
- **A lot moved between sales.** The lot inherits the new sale's ceiling unless it has its own.
- **Stored data above the ceiling.** See "Migration and defaults".

## Defence in depth for finance

- **Invoices.** Invoice creation refuses to raise an invoice whose hammer is above the lot's effective ceiling. It puts the lot on the existing purchase-problem list for staff, rather than raising and syncing it.
- **Books.** This keeps impossible amounts out of Books, even if some future path skipped the guard.

## Migration and defaults

- **One migration.** It adds:
  - `lot.bid_ceiling` and `sales.bid_ceiling` (nullable);
  - `bid_bidding_setting`, seeded with `bid_ceiling_default = 100000000.00`;
  - `bid_large_confirmation_use (token_id text primary key, used_at timestamptz)`, purged after 30 days by the existing cron;
  - `absentee_bid.large_confirmed_at`.

  These are new columns and tables only, with no rewrites.
- **Defaults.** Nothing is set per sale or per lot, so every lot uses £100,000,000.
- **Before deploy.** A read-only query lists, on each environment, every lot whose current price, starting price, reserve, buy-now price or estimate is above £100m, and every open maximum or absentee maximum above it. The same query also lists lots whose estimate has a currency other than GBP (such lots take no bids online until the estimate is fixed). An estimate with no currency recorded is read as GBP, the platform currency, and is not listed. We expect none on prod. Test has the incident lot, which is ended, so the guard does not touch it.
- **Existing maximums.** Any maximum above the ceiling is capped when it is next used (see "Auto-bid maximums and absentee bids"). Nothing is rewritten.
- **New secret.** `BID_LARGE_CONFIRM_SECRET` is set per environment. Without it, the API refuses to start in `enforce` mode.

## Tests

- **Domain (pure).**
  - `decideBidAmount`: with and without an estimate; estimate below the next bid; exactly 10×; just above 10×; the £1,000 floor; exactly at the ceiling; one penny over.
  - `effectiveCeiling`: precedence, and raise-only.
  - `maxAllowed` on the ladder.
- **Token.**
  - Issue and verify.
  - A token is refused when it is:
    - tampered with;
    - expired;
    - for another user or account;
    - for another lot, channel or amount;
    - already used.
  - Two parallel uses: one wins (an integration test against Postgres).
- **Pipeline integration.**
  - Each channel (web bid, maximum, auto-bid route, absentee schedule and replay, telephone, paddle): refuses above the ceiling, asks for a confirm when large, accepts with a token.
  - The proxy stops at the ceiling.
  - Shadow mode counts without refusing.
- **Routes.**
  - The schema `.max` bounds.
  - Ceiling settings: permissions (a cataloguer and a saleroom clerk are refused), step-up, reason, raise-only, audit event written.
  - `admin-action-rules.drift.test.ts` covers the new step-up routes.
- **Web.**
  - `bid-dialog-view` states for the confirm step and refusals.
  - The copy with and without an estimate.
  - Component tests for focus and announcements.
  - The clerk console inline confirm.
- **e2e (Playwright).**
  - A bidder types an extra zero: they see the confirm, change the amount, and bid.
  - A bidder confirms a large maximum: they are leading.
  - An amount above the ceiling is refused.
  - A sales manager raises a lot ceiling with step-up, and the bid then succeeds.
  - Each flow runs at 375px and desktop, in light and dark.

## Decisions

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| D1 | Confirm threshold | More than 10 × reference, and over £1,000 | 5× (more prompts); 20× (misses one-zero slips on low estimates); no floor |
| D2 | Reference with no estimate | The next bid (never below the starting price); with an estimate, max(high estimate, next bid) | The starting price only (asks forever once bidding passes 10× the start); no confirm without an estimate |
| D3 | Where the confirm is enforced | On the server, with a signed, single-use, 10-minute token bound to the user, account, lot, channel and amount | A client-only confirm (today); a boolean flag (replayable); a server-stored pending bid |
| D4 | Platform ceiling | £100,000,000 default, with a technical maximum of £1,000,000,000 that no override can pass | £10m (closer to lax bid's real lots, but more staff work for the rare big lot); no technical maximum |
| D5 | Override levels | Per sale and per lot, lot over sale over platform | Per lot only; per sale only |
| D6 | Can overrides lower the ceiling? | No. Sale and lot overrides only raise. Only the platform default can go down, and existing maximums above it are capped when used. | Allow lowering, with checks on standing maximums |
| D7 | Who may change ceilings | Platform: administrator. Sale and lot: sales manager or administrator. Step-up, a reason, and an audit event. | Cataloguers too; no step-up |
| D8 | Staff override at bid time | None. Staff confirm large bids like bidders, and raise the ceiling to go past it. | Let administrators bid above the ceiling with a reason |
| D9 | Absentee bids | Confirm at booking, store it, and re-check only the ceiling at replay, capping if needed | Re-confirm at replay (impossible: the bidder is not there) |
| D10 | Rollout | Ceiling enforced at once; confirm in shadow for one week, then enforced | Both at once; both in shadow |
| D11 | HTTP status | 409 for confirmation required or invalid; 400 for the ceiling | 428 Precondition Required (not used anywhere in the API today) |
| D12 | One confirm, not two | Remove today's inline "very large maximum" notice and use the dialog step for all modes | Keep both |
| D13 | Finance backstop | No invoice above the effective ceiling; the lot goes to purchase problems | None (rely on the bid guard only) |
| D14 | Deposits for high-value lots | Out of scope now; revisit after a quarter of ceiling-raise data | Build with this work |

## PR plan

Each step is a small PR, in this order. A PR depends only on the ones before it.

1. **Validators and domain.**
   - `decideBidAmount`, `effectiveCeiling` and the constants in `packages/domain`.
   - The `.max` bounds and two-decimal step in every bid schema.
   - Optional `largeBidConfirmation` fields.
   - The new typed refusal codes.
   - Fix the "high estimate" copy when there is no estimate.
   - No behaviour change on the server yet.
2. **Migration and persistence.** The columns, `bid_bidding_setting`, `bid_large_confirmation_use`, `absentee_bid.large_confirmed_at`, and the readers for the effective ceiling.
3. **API guard.**
   - The token service.
   - `BidAmountGuard` in `packages/bidding-runtime/src/bid/`, wired into the pre-placement check and the bid transaction for every channel, including the proxy cap and absentee replay.
   - Metrics, domain events, the staff refusal recorder kind, and `BID_LARGE_CONFIRM_MODE` (defaults to `shadow`).
   - The ceiling is enforced in this PR.
4. **Bidder UI.**
   - The confirm step in the bid dialog, for bid, maximum, sealed and absentee.
   - Refusal notices and the capped-maximum notification.
   - Remove the inline notice.
5. **Clerk console.** The inline confirm and the ceiling refusal for paddle and telephone bids.
6. **Staff settings.**
   - The lot form field, the sale Overview panel and Settings › Bidding.
   - Step-up entries, audit labels and the readiness item.
7. **Finance backstop.** Invoice creation refuses amounts above the ceiling and routes the lot to purchase problems.
8. **e2e.** The Playwright flows above.
9. **Switch to enforce.** After a week of shadow data on prod, set `BID_LARGE_CONFIRM_MODE=enforce`. Include the shadow counts in that PR.
