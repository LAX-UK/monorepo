# Saleroom clerk runbook

Operational guide for in-room paddle bidding and the clerk console.

See also [Sale delivery modes](../SALE_DELIVERY_MODES.md) (online · hybrid · onsite).

| Variable | Service | Notes |
|----------|---------|-------|
| `NEXT_PUBLIC_ENGLISH_ONLY_AUCTIONS` | **Web** | `true` (default) for English-only V1; set `false` only if non-English lot types are enabled |

## Two tracks (hybrid sales)

| Track | Who | What staff do |
|-------|-----|----------------|
| **Online** | Private collectors (and anyone bidding on web) | Sign in, verify identity (KYC), bid on lots — **no** sale registration or desk step |
| **In-room paddle** | Walk-ins who want a physical paddle | Staff **check in** on **Admin → Sale → Registrations** → assign paddle → clerk bids on their behalf |
| **Buyer agents** | Organisations bidding as agents | Self-service **Register to bid** on the sale page → staff approve in **Registration requests** (optional paddle after approve) |

Staff do **not** create accounts or complete KYC at the desk in v1.

## Before the sale

1. Confirm the sale uses **Hybrid** (preferred) or legacy **Onsite** delivery mode.
2. Ensure in-room bidders complete **KYC** before check-in — paddle assignment is blocked until `kycStatus = approved`.
3. For buyer-agent organisations, approve pending **registration requests**.

## Staff check-in (walk-ins)

1. Open **Admin → Sale → Registrations** → **In-room check-in** (`#check-in`).
2. Search by email or name (min 2 characters).
3. Select the client, confirm KYC and email verified (fix in **Admin → Clients** if not).
4. Choose buying entity (defaults to personal profile).
5. Optionally set a **bid limit** (applies to web and paddle bids on this sale).
6. Optionally set paddle # (100 to 99999). Leave it blank to keep the paddle the bidder already holds, or to give the next free one.
7. Click **Check in and assign paddle**.

Check-in is atomic: the approved registration and paddle assignment commit together. If the paddle
clashes (**409 paddle_taken**), nothing is saved — pick another number and retry. Re-check-in updates
limits/notes and keeps the existing paddle unless you type a new one. Rate limit matches paddle changes.

## Change a paddle (approved registration)

Changing a paddle never checks the bidder in or out. The number given up is not used again in this sale.

1. Find the approved registration row and choose **Change paddle** (**Assign paddle** for a bidder who has none yet).
2. Choose **Next free number**, or **Choose a number** (100 to 99999).
3. Confirm. A number already used in this sale returns **409 paddle_taken**.

## Undo a check-in

On **Expected guests**, **Undo check-in** marks a checked-in guest as not arrived. They keep their paddle, and **Check in** brings them back with it. Only checked-in bidders appear on the clerk roster, so an undone check-in removes the bidder from it.

## Place a paddle bid (clerk console)

1. Open **Admin → Saleroom → [sale] → Clerk console**.
2. **Go live** (suspends lot auto-close timers for active lots; timed close is also skipped while the session is live or paused — the sale can run past its scheduled `endTime`).
3. **Advance** the lot on the block (lot runway shows next lots; use **Advance next** for speed).
4. In **Paddle bid**, enter paddle # and amount (separate from telephone amount).
5. Use **Min bid / +1 inc / +2 inc / +5 inc** increment chips or press **Enter** in the amount field to place quickly.
6. If a **channel warning** appears (bidder also active online), confirm with the bidder they are not double-bidding — warn-only, not blocked.

### Keyboard flow

| Step | Key |
|------|-----|
| Focus paddle # | Tab to `Paddle #` field |
| Enter amount | Tab to `Amount` |
| Place bid | **Enter** (submits paddle bid) |

## Operations command center

**Admin → Sale → Operations** shows live session status, current lot, leader channel, and pending telephone work. Updates over Socket.IO without refreshing the page.

## Hybrid day-of checklist

1. Confirm sale delivery mode is **Hybrid**.
2. Check in walk-in bidders and assign paddles (**Registrations → Check in**).
3. Confirm telephone requests for opening lots.
4. Open **Saleroom console** → **Go live** → advance first lot.
5. Monitor **Activity log** (unified socket + DB events) during the session.

## Telephone bids (same console)

Use the telephone line selector when a confirmed/in-progress booking exists for the current lot.

## Hammer / no sale

- **Hammer (sold)** — settles the current lot using normal bid rules; cancels that lot's scheduled jobs.
- **No sale** — ends the lot without a winner.
- **Close session** — ends the saleroom session. It is offered only once every lot is done (or the sale has ended); while lots are open, use **Pause** for a break, or **End sale** in the sale's admin page to finish early. End sale closes every lot not hammered in the room as unsold, whatever bids it holds.

## Error codes

| Code | Meaning | Action |
|------|---------|--------|
| `sale_not_saleroom` | Sale is online-only | Check-in not available |
| `sale_not_registerable` | Sale not scheduled/active | Wait for sale to open |
| `user_suspended` | Account suspended | Escalate to user moderation |
| `kyc_required` | Bidder not verified | Complete KYC before assign/bid |
| `email_not_verified` | Email not verified | Client must verify email |
| `membership_required` | Not member of entity | Fix entity membership |
| `entity_not_authorised` | Entity not bid-eligible (still in early onboarding/review, rejected, or archived). `connect_pending` is bid-eligible — payout setup is not required to bid. | Complete KYC/onboarding to reach `connect_pending`+ |
| `not_eligible_for_check_in` | Wrong role/entity kind | Use personal owner or org buyer agent |
| `paddle_not_found` | No approved registration with that paddle | Re-check paddle # or check in at desk |
| `paddle_not_checked_in` | The paddle belongs to a registered bidder who has not been checked in | Check them in at the desk, then place the bid |
| `paddle_taken` | Paddle # already used in this sale, now or earlier | Pick another number |
| `paddle_numbers_exhausted` | Every paddle number in the range has been used in this sale | Escalate to engineering |
| `bid_limit_exceeded` | Over registration/booking cap | Get limit raised or lower bid |
| `paddle_not_registered` | Registration not approved | Approve registration first |
| `rate_limited` | Too many assign/check-in attempts | Wait and retry |

## Room session left open

**Symptom.** An email "This room session is still open" (to staff who hold `auction.manage` and the ops inbox), and a banner "This room session is still open" on the clerk console and on the sale page in Bid admin.

**Who sees it.** The banner shows to everyone who can run the saleroom (`auction.manage`, `saleroom.operate` or `platform.admin.full`) because they can close the session, while the email goes only to staff with `auction.manage` and the ops inbox.

**What it means.** The sale's room session is **live** or **paused**, the sale's planned end time has passed, and nothing has happened in the room (no opened, advanced, hammer, no-sale, pause, resume or close event) for 2 hours or more. While a session is live or paused the timed close skips the sale's lots, so any lot still open stays open until the sale is ended. Nothing closes the session for you.

**What to do.**

1. Open the clerk console (**Admin → Saleroom → [sale]**) or the sale page and check whether the room really is finished.
2. If it is, and lots are still open, use **End sale** on the sale page: every lot not hammered closes unsold and the room closes with the sale. If every lot is done, use **Close session** in the banner (the same button and confirmation as in the console's session controls).
3. If the room is still running, carry on: the banner goes away on the console as soon as the live feed shows anything happening in the room (and on the sale page at the next refresh), and nothing is closed.
4. If the lots should not end (the sale was extended), move the sale's end time first in **Edit sale**, then leave the session open.

**How often.** The worker's `saleroom-session-open-sweep` looks every 15 minutes and sends at most one alert per session per UTC day while the session stays open. The alert is a domain event `saleroom.session_left_open`, visible in the audit log. A sweep that fails shows in **Failed jobs** (`saleroom-session-open-sweep`) and its heartbeat goes stale; the next run tries again.

**Not alerted.** Pending and ended sessions, sessions whose sale has not reached its planned end, and sessions with an event in the last 2 hours.

## Room sale past its planned end

**Symptom.** An email "<Sale> is past its planned end with lots still open" (to staff who hold `auction.manage` and the ops inbox).

**What it means.** Onsite and hybrid sales never close lots by the clock; only the room does (hammer, no sale, End sale, or Close session once every lot is done). Lots are still activated at the sale start so absentee and online bids can be placed before the room opens. Open lots are active lots, and scheduled lots already due to start. When the planned end passes with lots still open and no live or paused session, nothing closes them, so staff are told.

**What to do.** Open the clerk console (**Admin → Saleroom → [sale]**) and run the room, or use **End sale** if the room is finished. If the sale was only running late, move the end time in **Edit sale**.

**How often.** The same 15-minute `saleroom-session-open-sweep` raises it once per planned end time (moving the end time makes it a new overrun), as the domain event `saleroom.sale_past_planned_end`. A live or paused session is covered by the left-open alert above instead.

## Bid feed lag

1. Check Redis/WebSocket bridge health.
2. Refresh the clerk console; bids still land in DB if API succeeded.
3. Review the unified **Activity log** panel (socket events merged with recent DB events).
4. Watch the **Connection** chip — `Reconnecting` or `Stale` means hydration may be needed.

## Rollback

Check-in is additive API + UI. Revert deploy restores buyer-agent request flow only; approved check-in rows remain in DB.

Migration `0118` is additive (nullable columns). Existing bids retain attribution on `bidderId`.
