# A paddle number for every bidder in a sale (design for approval)

LAX Bid (London Auction Xchange LTD). Design only; nothing here is built yet. Direction approved 4 Dec 2026: one paddle number per sale, assigned automatically, reusing the bidder's last number when it is free in that sale. Not a permanent per-account number.

## In short

Today a paddle exists only when staff give one at the in-room desk, so the public bid history reads "Bidder" for almost every online bid. On test.lax.bid every lot with bids returns `"paddleEnding": null` from `/lots/:id/bid-history` (the four lots with bids linked from the home and sales pages, checked 4 Dec 2026).

The plan:

- **One allocator.** All paddle numbers come from one allocator that is safe under races.
- **Three moments.** A bidder gets their sale paddle when a registration is approved, when the desk checks them in, or, for bidders who never need to register, when they first commit to bidding in the sale.
- **Check-in stays separate.** Checking in at the desk confirms the paddle the bidder already holds. It no longer creates one.
- **Numbers never move.** A number once held in a sale never passes to anyone else in that sale.
- **History fills in.** The public history then shows "Paddle ••47" for nearly every bid.

**The one thing the approved direction misses: most online bidders never register.** On sales with web bidding (online-only and hybrid), only buyer agents register. Private collectors bid as soon as their identity is verified. Anyone else is refused with `no_registration_required` (`packages/validators/src/sale-registration-policy.ts`: `memberRequiresWebSaleRegistration`, `memberMayRegisterForSale`, `saleRegistersEveryBidder`). Giving paddles only "on approval" would leave nearly every online bid reading "Bidder". Decision 1 closes that gap.

## Decisions

Each decision number matches the section of the same number below.

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| 1 | Who gets a paddle | Every bidder who takes part in a sale. Registered bidders get theirs at approval. Bidders who need no registration get theirs at their first commitment to bid, through an automatic registration row. | A: registered bidders only (most online bids keep "Bidder"). B: make everyone register for every sale (adds a step for private collectors). C: hold the paddles of unregistered bidders only in the new `sale_paddle` table, with no registration row (no approval-like rows, but every paddle reader then joins two sources). |
| 2 | One assignment path | A single `SalePaddleAllocator`, used by approval, desk check-in, staff changes and the automatic path. Assigning never sets `checked_in_at`. | Keep the two allocators that exist today and add a third. |
| 3 | Races | A per-sale transaction lock around allocation, with the unique index as a backstop. Up to 3 retries on a unique violation, then a 409 for staff paths. The automatic path logs and moves on. | Retry-only with no lock; a Postgres sequence per sale. |
| 4 | Numbering | Start at 100. Use the lowest number never held in this sale, so numbers stay compact. Use the preferred number first when it is free. Never give a number to a second account in the same sale. No reserved desk range (see Q2). | Max + 1 as today, which grows without bound after one high preferred number; a reserved desk range such as 100–199. |
| 5 | Preferred number | Reuse the bidder's last number when it is free (approved direction). The privacy trade-off is stated in section 5. | Reuse only in sales with a room; never reuse. |
| 6 | Gates and lifecycle | No KYC, organisation or authority gates on assignment itself: those already run at request, check-in, every bid and every clerk paddle bid. A number stays on its registration for the life of the sale, through rejection, withdrawal or re-request, and is never reused. | Keep today's gates and add a "paddle waits for KYC" job; clear the number when a registration stops being approved. |
| 7 | Bidder sees the paddle | Sale page hero, the lot page under the bid area, the Bids view for that sale, and the approval email. Automatic rows are left out of the Account › Sales list. | Also list automatic rows in Account › Sales. |
| 8 | Staff | The roster and clerk paddle bids cover checked-in bidders only. "Clear paddle" becomes "Change paddle" and "Undo check-in". A new "Online bidders" filter on Registrations. Every change is audited. | Keep "Clear paddle", which frees numbers for reuse. |
| 9 | Public history | Unchanged rules: last two digits only, "You" for the viewer's own bids, "Bidder" when there is no paddle, nothing on sealed lots. No change to realtime frames: the lot page re-reads history whenever the lot moves. | Put endings on realtime frames. |
| 10 | Events and metrics | A `sale_registration.paddle_assigned` domain event in the same transaction as the assignment, plus labelled counters. | Console logs only, as today. |
| 11 | Organisations, invoices, ATG | A paddle per registration, so one paddle per person per buying entity. Invoices do not change. Deliveries take the winning bidder's paddle. Sales run on ATG are out of scope: LAX takes no bids or registrations there, so no trigger fires. | One paddle per organisation; a paddle on invoices (Q4). |
| 12 | Backfill | A one-off, idempotent job (dry run first) for scheduled and active sales. It covers approved registrations in decision order, then past bidders with no registration in order of their first bid. Closed sales are left alone. | A SQL migration; including closed sales. |

## What the code does today

- **Storage.** `sale_registration.paddle_number`, unique on `(sale_id, paddle_number)`. Its comment reads "assigned at check-in" (`packages/db/src/schema/sale-registration.ts`). The preferred number lives on `bid_user_profile.preferred_paddle_number`.
- **Two allocators that disagree.**
  - `PaddleService.assignPaddle` (`apps/api/src/services/paddle.service.ts`):
    - checks approval, KYC, the organisation's status and bid authority;
    - uses the preferred number if it is free, otherwise `nextPaddleNumber` (max + 1, `packages/persistence/src/repositories/drizzle-paddle.repository.ts`);
    - sets `checked_in_at`, and maps a unique violation to 409.
  - `DrizzleSaleroomCheckInRepository.checkInWithPaddle` (`packages/persistence/src/repositories/drizzle-saleroom-check-in.repository.ts`):
    - has its own max + 1 and ignores the preferred number;
    - its advisory lock is per (sale, user, entity), so two different bidders can still race for the same number.
  - The minimum of 100 is defined three times: `PADDLE_START`, the literal `100` in the repository, and `PADDLE_NUMBER_MIN` in `packages/validators/src/paddle.ts`.
- **How a registration becomes approved.** There are exactly two ways:
  - staff approve a pending request (`SaleRegistrationAdminService.approve`, `apps/api/src/services/sale-registration/sale-registration-admin.service.ts`). This is not transactional with its event.
  - desk check-in upserts an approved row (`checkInWithPaddle`).

  There is no automatic approval, no bidder withdrawal route and no "suspended" registration state. A bidder's suspension sits on `bid_user_profile.suspended_at` and is enforced at bid time.
- **How a registration stops being approved.** Again two ways:
  - staff reject a *pending* request (`setRejected`);
  - deleting a sale withdraws all its registrations (`drizzle-sale-soft-delete.side-effects.ts`).

  A rejected or withdrawn row goes back to pending when the bidder asks again (`reactivateToPending`).
- **Self-service registration needs a verified identity.** It requires a verified email and approved KYC (`evaluateSelfServiceActorIdentityEligibility`), and it is only open to scheduled or active sales.
- **The public history.**
  - `resolvePaddleEndings` (`packages/bidding-runtime/src/bid/bidder-paddle-endings.ts`) reads the paddle by (sale, user, entity) whatever the registration status, and `paddleSaleId` returns nothing for sealed lots (`apps/api/src/services/lot/lot-public-api.ts`).
  - The labels come from `packages/domain/src/lot-page/public-bid-history.ts` and `apps/web/src/lib/lot-page/lot-history-rows.ts`.
  - The lot page's history refetches whenever the price, state or bid count changes (`use-lot-page-view.ts`, `revision`), so rows that arrive live are server-read and already carry endings.
- **Places that read "has a paddle" as "is in the room".** Each changes in this design:
  - the expected-guests status and its `paddled` count (`guest-helpers.ts`, `drizzle-sale-expected-guests.reader.ts`);
  - the `awaiting_paddle` attention item (`registrations.contributor.ts`);
  - the clerk roster (`listRosterForSale`) and `assertPaddleAllowsBid`;
  - the web copy "Your in-room paddle: " (`apps/web/src/lib/saleroom/registration-copy.ts`);
  - the hero row's `inRoomPaddle`.

## 1. Who gets a paddle and when

A paddle belongs to a sale registration: one person, buying for one entity (their own or an organisation), in one sale.

| Moment | Who | What happens |
|---|---|---|
| Staff approve a request | Buyer agents in web sales; everyone in in-room-only sales (online, absentee, telephone) | Approval and paddle in one transaction. The approval email carries the number. |
| Desk check-in | Walk-ins and arriving registered bidders | The desk upserts the approved registration and allocates a paddle only if the bidder has none, then sets `checked_in_at`. A bidder who already has a paddle keeps it, unless the desk types another free number. |
| First commitment to bid | Private collectors and organisation owners or admins in web and hybrid sales, who need no registration | Once eligibility passes and before the bid runs: `ensureSalePaddle` upserts an approved registration with `origin = 'automatic'` and allocates a paddle. "Commitment" means placing a bid or a maximum, booking an absentee bid, requesting a telephone booking, or a staff bid placed on the bidder's behalf. |

Rules for the automatic row:

- **Status.** Approved, with `decided_by_user_id` null, `origin = 'automatic'` (a new column), and no bid limit. Account and organisation limits still apply through the existing gates.
- **Only where no registration is needed.** `ensureSalePaddle` checks `memberMayRegisterForSale(role, deliveryMode)` itself and does nothing when it is true. It never relies on the bid gate having run first. In an in-room-only sale every bidder must register, so no automatic row is ever created there. The backfill applies the same check.
- **Only for open LAX sales.** The sale must be scheduled or active, with bidding taken by LAX.
- **No approval email.** No `sale_registration.decided` event is published, because nobody decided anything.
- **It never overrides a decision.** If a pending, rejected or withdrawn row exists for the same key, `ensureSalePaddle` does nothing. The bid gate has already refused the bid in those cases.
- **Where it hooks in.** `BidPrePlacementValidator` (`packages/bidding-runtime/src/bid/bid-pre-placement.validator.ts`) is "the checks every placement passes before its transaction". Every path that commits a bidder to a bid or a maximum runs it: web bids (`bid.service.ts`), auto-bids (`auto-bid.service.ts`) and the saleroom placements wired in `create-bidding-saleroom.ts`. PR 4 confirms each caller in a test. A decorator, `PaddleEnsuringPrePlacementCheck`, wraps `IBidPrePlacementCheck` and calls `ensureSalePaddle` after `validate` succeeds. The bid runtime itself does not change. Absentee booking (`absentee-bid.service.ts`) and the telephone request add one explicit call each after their own validation.
- **It never fails a bid.** It runs in its own short transaction, outside the bid transaction. If allocation still fails after retries, the bid goes ahead, the bid reads "Bidder", and an error metric fires.
- **Why before the bid and not after.** Assigning before the bid means other viewers' history refetch, triggered by the new bid, already finds the paddle. A bid refused later (for example, too low) leaves a paddle held by someone with no bid. That is harmless.
- **Cost.** On every later bid, one indexed read on the registration's unique key `(sale_id, user_id, buyer_legal_entity_id)`.

Side effects of the automatic row, checked against the code:

| Reader | Effect | Action |
|---|---|---|
| `SaleRegistrationBidGate` | Enforces a registration limit only when one is set; automatic rows have none | None |
| Lot viewer facts (`registration: "approved"`) | `registrationRequired` stays false for these roles | Verify in PR 4 that no "Registered" wording appears on web lots |
| Admin Registrations tab | Rows appear | New "Online bidders" filter; the default view hides them (section 8) |
| Account › Sales (`registrations.vm.ts`) | Would list sales the bidder never asked to join | Exclude `origin = 'automatic'` rows (section 7) |
| Pending counts and work items | Pending only | None |
| Data export (`bidder-profile`, `registrations` categories) | Paddles per sale are already exported | Add `origin` to the registrations category |
| Staff CSV export (`export-sale-registrations-csv.ts`) | Rows appear | Add a "Source" column |
| Operations snapshot (`admin-sale-operations-snapshot.service.ts`) | "Approved" count would include online bidders | Split into "Approved" and "Online bidders" |
| Sale and lot delete guards (`drizzle-sale-soft-delete-guard.reader.ts`, `drizzle-lot-soft-delete-guard.reader.ts`, attention signals) | Count approved registrations | No change in effect: an automatic row exists only where a bid or booking already blocks deletion |
| Desk check-in bid limit (`checkInWithPaddle`, `CheckInBidLimitLockedError`) | An online bidder arriving at a hybrid sale holds a row, so a limit typed at the desk would be refused | An automatic row with no limit accepts the desk's limit at check-in, recorded as `bid_limit_changed`; a row with a limit keeps today's rule |

## 2. One assignment path

The following goes into `@auction/persistence`:

```
ISalePaddleAllocator.allocate(tx, {
  saleId, registrationId,
  requested?: number,          // a number typed by staff
  preferred?: number | null,   // bid_user_profile.preferred_paddle_number
}) -> { paddleNumber, outcome: "kept" | "assigned" | "changed" }
```

- **Callers.** All of them call `allocate` inside their own transaction:
  - `SaleRegistrationAdminService.approve`;
  - `checkInWithPaddle`;
  - `PaddleService.assignPaddle`, which becomes "change paddle";
  - `SalePaddleService.ensureSalePaddle`;
  - the backfill job.
- **Steps inside `allocate`.**
  - Take the per-sale lock.
  - Keep the current number unless a different one was requested.
  - Otherwise try `requested`, then `preferred`, then the lowest number never held.
  - Write `sale_registration.paddle_number` and the ledger row.
  - Update `preferred_paddle_number`.
  - Publish the event.
- **Checking in is not part of allocation.** `checked_in_at` is written only by `checkInWithPaddle` and cleared only by "Undo check-in".
- **One constant.** `PADDLE_NUMBER_MIN` from `@auction/validators` replaces `PADDLE_START` and the literal 100.

**Ledger.** A new table, `sale_paddle (sale_id, paddle_number, registration_id, assigned_at, released_at, released_reason)`, primary key `(sale_id, paddle_number)`.

- It records every number ever held in a sale.
- The primary key is what makes "never reused in a sale" a database guarantee.
- The migration seeds it from existing `sale_registration.paddle_number` values.
- `sale_registration.paddle_number` stays the current number, so every reader (history, roster, deliveries, export) is unchanged.
- It needs grants for `api_app`, and for `worker_app` if the backfill runs in the worker, with role probes and a rollback file.

## 3. Races

- **Lock.** `pg_advisory_xact_lock(hashtext('sale_paddle:' || sale_id))` serialises allocation within one sale. Other sales are unaffected, and the lock is held for a few milliseconds.
- **Backstop.** The ledger primary key and `sale_registration_sale_paddle_uid` catch any writer that bypasses the lock. A unique violation is retried with a fresh pick, up to 3 attempts in total.
- **When retries run out.**
  - Staff paths return 409 `paddle_taken`.
  - A typed number that is already taken returns 409 immediately, without retrying: "Paddle 152 is already used in this sale. Choose another number."
  - The automatic path records `paddle_assignment_total{outcome="failed"}` and lets the bid go ahead.
- **Two first bids from one bidder.** The registration upsert uses `on conflict do nothing` on the natural key, followed by a re-read under the lock, so only one row and one paddle result.

## 4. Numbering

- Numbers start at 100 (`PADDLE_NUMBER_MIN`).
- The next number is the lowest one ≥ 100 that has never appeared in the sale's ledger. One high preferred number (for example 1042) no longer pushes every later bidder past 1042.
- No number is reserved for the desk. Walk-ins get the next number from the same allocator. If physical paddles come pre-printed, see Q2.
- A number never passes to another account in the same sale, even after withdrawal or a change. A paper clerk sheet or a room call of "147" then always means one bidder.

## 5. Preferred number and privacy

The approved direction reuses the bidder's last number when it is free. This trade-off has to be on record:

- A regular who keeps 147 shows as "Paddle ••47" in every sale where 147 was free. Two digits match by chance 1 time in 100, so this is a weak cross-sale signal. A fresh number each sale gives none.

Recommended: keep reuse as approved. Only two digits ever leave the server, and full numbers stay with staff and the room. If a privacy or legal review objects, the fallback is to reuse the preferred number only in sales with a room (Q1).

The preferred number updates on every assignment, so it always means "the last number used".

## 6. Gates and lifecycle

| Event | Paddle |
|---|---|
| Staff approve | Assigned in the same transaction |
| Desk check-in | Kept, or assigned if the bidder has none; `checked_in_at` set |
| First bid, maximum, absentee or telephone request (no registration needed) | Automatic row and paddle |
| Bid limit changed | Unchanged |
| Pending → rejected | No paddle existed; nothing to do |
| Rejected or withdrawn → pending (asks again) → approved | Keeps the number from before, if it had one |
| Sale deleted (all rows withdrawn) | Numbers stay, and the history stays consistent |
| Bidder suspended, or KYC lapses | Number stays; the bid gates refuse bids |
| Staff change the paddle | New number; the old one is released in the ledger and never reused; event recorded |
| Account erased | Registrations follow today's erasure handling, which does not change. The ledger row holds no personal data, and its `registration_id` is set to null if the registration is deleted, so the number still counts as used |

Why there are no KYC gates on assignment: a number is an identifier, not a permission. Every path that lets someone bid already checks identity:

- the request (`assertSelfServiceEligible`);
- check-in (`saleroom-check-in-eligibility.validator.ts`);
- every bid (`selfServiceIdentityRule`);
- clerk paddle bids (`assertPaddleAllowsBid`).

Dropping the gate removes the need for a "give the paddle when KYC completes" job.

## 7. Bidder experience

These use the existing pieces: `PaddleLine`, the sale hero row, the lot page bid area, the Bids view and the email `FactCard`. There are no new tokens and no new components. Light and dark themes and 375 px follow from the existing components. PR 5 is screenshot-checked in light, dark, 1440 and 375.

| Place | State | Copy |
|---|---|---|
| Sale page hero (any sale with LAX bidding) | Holds a paddle | "Your paddle for this sale: **147**" (web and hybrid). In-room-only sales keep "Your paddle: **147**. Use it in the room, or for telephone and absentee bids." |
| Sale page, register block | Buyer agent, pending | Unchanged ("Pending review") |
| Lot page, under the bid area (web and hybrid) | Holds a paddle | "Your paddle for this sale: **147**" |
| Lot page, under the bid area | No paddle yet | Nothing; the line appears after the first bid |
| Lot page, in-room entry | Holds a paddle | Unchanged (`viewer.inRoom.paddle`) |
| Lot page bid history | Others | "Paddle ••47" (read out as "Paddle ending 47") or "Bidder"; the viewer's own bids read "You" |
| Account › Bids, filtered to one sale | Holds a paddle | Meta line "Paddle 147" beside the sale title |
| Account › Sales (registrations) | Requested or desk rows | Unchanged ("paddle 147" in meta); automatic rows are not listed |
| Approval email (`sale-registration-decision-notice`) | Approved | New `FactCard` row "Paddle" with the value "147", above "Bidding limit" |

In `registration-copy.ts`, `WEB_COPY.paddleParts.before` changes from "Your in-room paddle: " to "Your paddle for this sale: ". `inRoomPaddle` in the hero row becomes `salePaddle` for every LAX-bidding sale.

## 8. Staff experience

Built with the staff-ui kit and `docs/design/staff-design-standard.md`.

| Screen | Change | Copy |
|---|---|---|
| Registrations tab | Filter chip row: All · Requests · Desk · Online bidders. The default hides automatic rows. New "Source" column. | Source values: "Requested", "Desk", "Online". Empty state for Online bidders: "No online bidders yet. Bidders who don't need to register get a paddle when they first bid." Description (every sale): "Approve requests. Every approved bidder gets a paddle for this sale." |
| Registrations row actions | "Assign paddle" becomes "Change paddle"; it shows only for approved rows, and every approved row now has a number | Dialog title "Change paddle". Body: "Paddle {old} will not be used again in this sale." Choices: "Next free number" / "Choose a number". Error: "Paddle {n} is already used in this sale. Choose another number." Toast: "Paddle {n} assigned". |
| Expected guests | Status reads arrival first | "Not arrived · paddle 147", "Present · paddle 147". Count "Checked in" = rows with `checked_in_at` set. "Clear paddle" becomes "Undo check-in" (confirm: "Undo check-in for {name}? They keep paddle 147."). |
| Check-in panel | The success line names the kept paddle | "{name} checked in with paddle 147" |
| Clerk roster and paddle bid entry | Only checked-in bidders | Refusal: "Paddle 152 isn't checked in to the room. Check them in at the desk first." Code `paddle_not_checked_in`. |
| Attention panel | `awaiting_paddle` becomes a data-health item (approved without a paddle should be zero) | "{n} approved bidders have no paddle" |
| Room display | Unchanged: full paddles only for bids made in the room | — |

## 9. Public history, realtime and privacy

- **The rules stay.** Two digits only (`paddleEnding`), "You", "Bidder", nothing on sealed lots (`paddleSaleId`).
- **Endings can repeat.** Once a sale passes 100 paddles, endings repeat (147 and 247 both read ••47). That is part of the masking.
- **Realtime frames are unchanged.** `realtimeBidRecord` sends no paddle. The lot page re-reads `/bid-history` on every change, so live rows show endings. The unused `BidHistory`/`BidHistoryInAccordion`/`LotMarketingAccordion` path (its own "•••ABCD" mask, no callers) is deleted in PR 7.
- **A changed paddle relabels earlier bids.** The history resolves paddles at read time, so a staff change makes the bidder's earlier bids show the new ending. Changes are rare corrections. Stamping the paddle on each bid is possible later, but not proposed.
- **Data export.** `bidder-profile` already lists paddles per sale. `registrations` gains `origin`.

## 10. Events, audit and metrics

**Event.** `sale_registration.paddle_assigned`, published through `IDomainEventSink` in the allocation transaction. Its payload:

- `saleId`, `registrationId`, `userId`, `buyerLegalEntityId`, `paddleNumber`;
- `previousPaddleNumber` (null unless this is a change);
- `trigger`: one of `approval`, `check_in`, `automatic`, `staff_change`, `backfill`;
- the actor (staff user, or null).

It is not fanned out to notifications. The approval email reads the number from the `decided` event payload, which now includes `paddleNumber`.

**Audit.** Undo check-in publishes `sale_registration.check_in_undone`.

**Metrics.**

- `paddle_assignment_total{trigger, outcome}`, where `outcome` is `assigned`, `kept`, `conflict_retry` or `failed`;
- `paddle_allocation_duration_ms`;
- the existing `paddle_assignment_conflict_total`.

An alert fires on any `failed`.

## 11. Edge cases

- **Organisations.** Each member who bids for an organisation holds their own paddle in the sale, because the registration key is (sale, user, entity). A person bidding for themselves and for a firm holds two. The preferred number goes to whichever is assigned first.
- **Deliveries.** `paddleSql` (`drizzle-admin-deliveries.reader.ts`) takes `min(paddle)` per entity. It changes to the registration of the winning bid's bidder.
- **Invoices and documents.** No paddle today, and none added (Q4).
- **Staff bids on a bidder's behalf.** The bid carries the bidder's account, so `ensureSalePaddle` runs for the bidder, never for the staff member.
- **Sales run on ATG.** No LAX bids or registrations. ATG's own paddle (`gap-http-adapter.ts`) stays in the ATG data, and the lot page shows no LAX history for these lots.
- **Draft, closed and cancelled sales.** No automatic assignment. Bids and registrations happen only in scheduled or active sales.

## 12. Backfill

- **Form.** A one-off job, `backfill:sale-paddles [--sale <id>] [--apply]` (a dry run unless `--apply` is given), in the API scripts. It uses the allocator, so it gets the same locks, ledger and events (`trigger = backfill`).
- **Order within a sale.**
  1. Approved registrations without a paddle, ordered by `decided_at`, then `requested_at`, then `id`.
  2. Distinct (bidder, entity) pairs with bids in the sale and no registration, ordered by first bid time. Each gets an automatic row.
- **Safe to run again.** Rows that already have a paddle are skipped.
- **Scope.** Scheduled and active sales only. The dry run prints counts per sale. Run on test first, check the lot history, then prod at cutover with go-ahead.

## 13. Test plan

- **Unit.**
  - Allocator picks: requested, preferred, lowest never held, a released number is never reused, the minimum of 100.
  - The automatic row never overrides pending, rejected or withdrawn rows.
  - History labels are unchanged; sealed lots are unchanged.
- **Integration (real Postgres in CI).**
  - 50 concurrent approvals and first bids in one sale produce 50 distinct numbers with no 500s.
  - Approval and paddle are atomic (inject a failure: neither is written).
  - Check-in keeps an existing paddle and sets `checked_in_at`.
  - Change paddle releases the old number, and the released number is refused for another registration.
  - Role probes for `sale_paddle` as `api_app` and `worker_app`.
- **Bid path.**
  - A first online bid by a private collector creates one automatic row and paddle.
  - A forced allocation failure still places the bid.
  - Bid latency for p50 and p95 is unchanged within noise.
- **Staff.**
  - The roster excludes online-only bidders.
  - A clerk paddle bid for an unchecked-in paddle is refused with `paddle_not_checked_in`.
  - Expected-guests labels are correct.
- **E2E on test.**
  - A buyer agent registers, staff approve, the email shows the paddle, and the sale page shows it.
  - A private collector bids, and a second browser sees "Paddle ••NN" without a reload.
  - A hybrid walk-in who bid online is checked in with the same number.
- **Screens.** Light, dark, 1440 and 375 for every changed surface and state.

## 14. PR plan

| PR | Content | Depends on | Parallel with |
|---|---|---|---|
| 1 | `sale_paddle` ledger, the `origin` column, grants, rollback, the seed from existing paddles; `SalePaddleAllocator` with the per-sale lock; `PaddleService` and `checkInWithPaddle` moved onto it; one constant. Behaviour-neutral: staff "Assign paddle" still checks in as today; check-in now honours the preferred number | — | 7 |
| 2 | Staff: roster and clerk paddle bids for checked-in bidders only; Change paddle (no check-in); Undo check-in; expected-guests labels; attention item; audit events; desk limit on automatic rows | 1 | 7 |
| 3 | Assign on approval in one transaction; `paddleNumber` in the `decided` payload; the "Paddle" row in the approval email | 2 (approved bidders must not reach the roster before they arrive) | 4 |
| 4 | `ensureSalePaddle` with its own registration-policy check: the pre-placement decorator, absentee booking, telephone request; the Registrations "Online bidders" filter and Source column; CSV and snapshot split; Account › Sales excludes automatic rows; export `origin` | 2 | 3, 5 |
| 5 | Bidder surfaces: hero and lot page "Your paddle for this sale", Bids view meta, the web copy change | 3 | 4 |
| 6 | Backfill job, run on test | 3, 4 | — |
| 7 | Remove the unused legacy history (`BidHistory`, `BidHistoryInAccordion`, `LotMarketingAccordion`, which has no callers); deliveries winning-bidder paddle | — | any |

PRs 1, 2 and 4 change paddle numbering, the clerk path and the bid path, so they get an independent review before merge.

## Open questions (recommended defaults)

1. **Preferred number and privacy.** Reuse the last number everywhere, as approved (default)? Or only in sales with a room, which removes the cross-sale ••NN signal online?
2. **Physical paddles.** Are room paddles pre-printed cards with fixed numbers? Default: no. The desk writes or prints the allocated number, so no reserved range is needed. If they are pre-printed, reserve a desk range (for example 100–199) and start automatic numbers at 200.
3. **Closed sales.** Leave their history as "Bidder"? Default: yes. Paddles given after the fact never existed in the room or on any paper record.
4. **Invoices.** Show the paddle on Bid invoices? Default: no. The invoice names the buyer, and the paddle is a working number for the sale.
5. **Clerk bids from a registered bidder who skipped the desk.** Refuse until checked in (default), or offer "Check in and take bid" on the clerk console?
