# Staff see the real state of sales that run on ATG; Sales list improvements (design for approval)

LAX Bid (London Auction Xchange LTD), Bid admin. Design only: nothing here is built yet. Mockups:
`docs/design/mockups/staff-sales-atg/` (`index.html`, with captures at 1440 and 375 px, light and
dark).

## In short

A sale that runs on ATG is stored in LAX as `draft` on purpose. LAX never opens bidding on it, and
the one-platform rule (`resolveSaleSellingPlatform` in `packages/types/src/atg.ts`) treats an ATG
sale as ATG-owned only while its LAX row is a draft. The public site already reads such a sale's
real state from ATG's data: upcoming, live, closing, bidding closed, or ended with results.

Bid admin does not. It prints LAX's stored status. A sale that is open for bidding on ATG,
with 265 lots closing on Sun 13 Dec, 19:00 GMT, therefore shows in staff screens as follows:

- The row reads **Draft**, with an **ATG** chip stacked under it.
- The cards read **Live 0, Upcoming 0, Drafts 4**.
- The **Live** tab is empty.
- The sale counts as a draft everywhere that counts drafts.
- The row menu offers **Continue setup**, plus **Publish**, **Cancel** and **Delete**, shown disabled.
- Read-only staff do not even see the ATG chip, because the ATG lookup runs only for people who
  can manage sales.

Part A fixes this with one rule, written once and used everywhere. **For a sale ATG owns, the
state staff see comes from ATG, never from LAX's internal draft.**

- **The rule.** It is a pure function in `@auction/domain` with an SQL twin for counts and tabs.
  It is the same phase logic the public site uses today, moved out of `apps/web` so both sides
  share it.
- **Status and platform are separate.** The status badge says the state ("Live"). Where the sale
  runs ("On ATG · 265 lots") moves to the line under the title.
- **Every count follows the rule.** Cards, tabs, "needs setup", nav counts, dashboard and
  exports all use it.
- **Stale data says so.** When ATG data is late, staff see "Not confirmed" with the last check
  time, and can ask for a fresh check.

Part B reviews the whole Sales list screen. It proposes 20 items: 12 quick wins (one of them a
check that needs no change) and 8 that need design. The headline is one status vocabulary for badges and tabs, and a default order that
reads newest first.

The lot-count bug (the Lots column showed 4 for a 265-lot sale) is being fixed in #1896. This
design assumes correct counts.

## Decisions (Part A)

Each number matches the section of the same number below.

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| A1 | One rule for the state staff see | `saleStaffState(facts, now)` in `@auction/domain`. ATG-owned sales take their state from ATG (upcoming, live, closing, bidding closed, ended, not confirmed). Other sales take it from LAX. The public `atgSalePhase` moves into the same module and the public side keeps only its visibility gate. An SQL twin in `packages/persistence` buckets sales the same way for counts and tabs, and a parity test keeps the two in step. | A: map the state in each web view model (the rule is then written five times and counts stay wrong). B: change ATG sales' stored LAX status (breaks the ownership rule and every guard built on it). |
| A2 | Staff gate | Staff key on ownership only (`sellingPlatform === "atg"`), so private-test and test ATG auctions show their real state too. The public gate (`isAtgOwnedCatalogSale`: not test, `public_marketplace`) stays public-only. | Reuse the public gate (a private-test auction would read "Draft" to staff). |
| A3 | Surfaces | Every staff surface that shows, counts or acts on a sale's state uses A1 (table in section 3). | Fix the Sales list only (cards, nav counts, dashboard and the Lots list stay wrong). |
| A4 | Showing "runs on ATG" | One status badge says the state. The muted line under the title says where it runs: "On ATG · 265 lots". The stacked ATG chip goes. Staff copy says "ATG". Public copy keeps "LAX Auctions". | A: keep a compact "ATG" chip on the same line as the badge (two badges per row, which leaves no room for "Test"). B: a separate "Sells on" column (an 8th column at 1280 px). |
| A5 | Labels and tones | The state table in section 5: Upcoming (info), Live (live pulse), Closing (live pulse), Bidding closed (warning), Ended (neutral), Not confirmed (warning). Linked sales that ATG does not own keep their real LAX state, Draft, with the ATG step on the meta line. | Use the ATG remote statuses as labels ("Published", "Closed"), which name ATG's workflow, not where the sale stands. |
| A6 | Unknown or stale ATG state | Use `atg_auction_link.last_polled_at`. Up to 10 minutes old is fresh. From 10 to 60 minutes the badge stays and the meta line adds "Last checked 25 min ago" in the warning colour. Over 60 minutes (measured from the later of publish and last poll), the badge reads **Not confirmed**. Where ATG sync is off, freshness is not judged. This applies only while ATG is polled: published auctions, and auctions closed in the last 7 days. "Check ATG now" queues a new poll-only job. | A: always show the derived state (a sync outage would show "Live" after the sale closed). B: hide the state when stale (staff lose the last known state). |
| A7 | Actions | Hide **Continue setup**. Keep **Publish**, **Cancel** and **Delete** disabled, each with a state-specific reason taken from the same text the server returns. Add **Check ATG now**, **Open ATG sync** and **Open on LAX Auctions** (when staff have entered its link). Add **Close on ATG** when every lot has ended. Bulk actions tell staff that ATG sales are skipped. The server already refuses every LAX lifecycle action. Add one guard test file that proves it. | Hide the disabled actions too (staff would not learn why a sale cannot be published). |
| A8 | Cards | **Live** and **Upcoming** include ATG sales, with a hint ("1 on ATG"). **Drafts** excludes them. **Hammer** adds ATG hammer prices once the ATG auction is closed, with the hint "incl. £X on ATG". Test sales and private-test auctions are left out of every card. | A: a separate "On ATG" card (five cards; the ATG sale is still missing from Live). B: leave ATG hammer out and label the card "LAX only". |
| A9 | Tabs, counts and attention | Tabs and counts use the SQL twin. "Needs setup" leaves out sales ATG owns or still holds. Two new attention items: "ready to close on ATG" and "ATG state not confirmed". These also go to the dashboard and the inbox. | Leave tabs on stored status (Live stays empty during an ATG sale). |
| A10 | Sorting and filtering | ATG sales sort by their own start and end, which are the times sent to ATG. A **Sells on** filter (Any, lax.bid, ATG) goes in the Filter sheet. | A "Runs on" tab (tabs are for lifecycle, not platform). |
| A11 | Sale page | The header badge uses A1, and the selling badge becomes "On ATG" (a link to the ATG tab). The Overview opens with a "This sale runs on ATG" card showing state, lots on ATG, ended or sold counts, last check and links. LAX-bidding tabs (Registrations, Telephone bids) show a kit empty state explaining why they are empty. | Hide those tabs (staff would think the data was lost). |
| A12 | Data and delivery | No schema change. The staff read model carries the ATG facts the API already loads, plus `last_polled_at`. Seven small PRs follow, domain first. | One large PR. |

## 1. One rule (A1, A2)

### What exists today

- **Ownership.** `resolveSaleSellingPlatform` (`packages/types/src/atg.ts`) returns `"atg"` when
  all of these hold:
  - the LAX sale is a draft;
  - it is linked to ATG;
  - the ATG auction is either `published`, or `closed` with at least one lot sold.

  Every server guard reads this one function.
- **Public read model.** `withSellingPlatforms` (`apps/api/src/services/sale-selling-platform.ts`)
  sets these fields on each draft sale ATG owns:
  - `sellingPlatform: "atg"`;
  - `atgAuctionState` (`live` while published, `ended` after close);
  - `atgBiddingClosed` (ATG has reported every lot ended);
  - `atgLotCount`, plus `atgSoldLotCount` once ended;
  - `atgDistribution`, `atgWhiteLabelUrl` and `atgSaleroomUrl`.

  `withAtgLotsOfSales` tags lots with `atgSaleState`, `atgClosed`, `atgSold` and `atgHammerPrice`.
- **Public phase.** `atgSalePhase` (`apps/web/src/lib/catalog/atg-catalog-display.ts`) returns:
  - `before` when the start is in the future;
  - `live`;
  - `closing` once the end time has passed while lots are still open;
  - `finished` when every lot has ended but staff have not closed the auction;
  - `ended` once staff close the auction.

  It returns null for LAX sales and for sales ATG does not own. It sits behind
  `isAtgOwnedCatalogSale` (`packages/validators/src/catalog-public-visibility.ts`), which also
  requires `public_marketplace` and a non-test sale.
- **What the staff list receives.** The staff list already gets every one of these fields. The
  admin list calls the same `listForPublicApi`, which calls `withSellingPlatforms` for staff
  too. The web reads `GET /sales` through `getAdminSalesList`, and `saleSchema`
  (`apps/web/src/lib/data/http/sale.schema.ts`) keeps them. The web then drops them in
  `toAdminSaleBoardRow`
  (`apps/web/src/lib/data/view-models/admin-sales.vm.ts`). The page then makes a second call,
  `getAtgSaleSellingSummaries`, only when the viewer can manage sales.
- **Counts.** Counts are separate queries: `AdminSalesListSummaryService` calls `countMatching`
  with stored statuses. They never see ATG.

### The rule

```
saleStaffState(facts, now) -> StaffSaleState

facts:  status, startTime, endTime,
        sellingPlatform, atgRemoteStatus, atgLinked, atgApprovedAt,
        atgBiddingClosed, atgLotCount, atgEndedLotCount, atgSoldLotCount,
        atgLastPolledAt, atgHasSyncError
result: { runsOn: "lax" | "atg",
          state: "draft" | "upcoming" | "live" | "closing" | "bidding_closed"
               | "ended" | "cancelled" | "not_confirmed",
          atgStep?: "awaiting_approval" | "approved" | "closed_unsold",   // linked, not owned
          freshness?: "fresh" | "late" | "stale" }
```

- **ATG-owned** (`sellingPlatform === "atg"`). The state comes from
  `atgSalePhaseOf(facts, now)`, the public phase logic moved into `@auction/domain`:
  - `before` maps to `upcoming`;
  - `live` maps to `live`;
  - `closing` maps to `closing`;
  - `finished` maps to `bidding_closed`;
  - `ended` maps to `ended`.

  Freshness then applies (section 6).
- **LAX sales.**
  - `draft` maps to `draft`.
  - `scheduled` maps to `upcoming`.
  - `active` maps to `live`.
  - `ended` and `cancelled` keep their names.
- **Linked to ATG but not owned.** These sales are drafts on ATG, approved but not published, or
  closed with nothing sold. The state is `draft`, which is true: nobody can bid. `atgStep` names
  where the sale stands on ATG.
- **The public side.** `atgSalePhase` in `apps/web` becomes "public gate, then
  `atgSalePhaseOf`". Public behaviour does not change, and the existing public tests stay as they
  are.
- **The SQL twin.** `saleStaffStateSql(now)` in `packages/persistence` gives each bucket used by
  tabs and counts (Draft, Upcoming, Live, Ended, Cancelled) as a predicate. "Live" includes
  closing and bidding closed. It reuses the existing ownership SQL in `atg-public-catalog.sql.ts`,
  without its public-only conditions, and adds the start-time split (published with a future
  start is Upcoming). A parity integration test seeds one sale per state and checks that the SQL
  bucket and the domain function agree.
- **One copy of "needs setup".** `saleNeedsSetup` exists twice today:
  `apps/web/src/lib/admin/catalog/sales-lenses.ts` and a private copy in
  `apps/api/src/services/admin/admin-nav-counts.deps.ts`. It moves into the same domain module
  and leaves out sales that ATG owns or still holds. A sale whose ATG auction closed with
  nothing sold is free to publish on lax.bid again, so it can still need setup.

## 2. Why one rule and not per-screen fixes

The state is used for three different things:

- **Display:** a badge.
- **Counting:** cards, tabs and nav badges.
- **Permission:** which actions are offered.

If each screen maps it, the cards keep saying "Live 0" while the row says "Live". The public site
already learned this lesson, and `atgSalePhase` is documented as "the single place that decides
the phase". Staff get the same single place.

## 3. Surfaces (A3)

| Surface | Today | After |
|---|---|---|
| Sales list rows (`sales-staff-list.tsx`, `sales-staff-list.vm.ts`) | "Draft" with a stacked "ATG" chip, and the chip only for managers | One badge from A1. Meta line "On ATG · 265 lots". The same for every role. |
| Sales cards (`admin-sales-list-summary.service.ts`) | `countMatching` on stored status: Live 0, Upcoming 0, Drafts 4 | Bucket counts from the SQL twin (A8) |
| Lifecycle tabs and counts (`sales-list-controller.ts`, `sales-lenses.ts`) | Stored status: an ATG sale appears only in All and Needs setup | Bucket predicates. An ATG sale appears in Upcoming, Live or Ended. |
| "Needs setup" banner, tab and nav count (`saleNeedsSetup`, two copies, nav count capped at 100 rows) | Any draft with no lots, or onsite without a venue | One domain function. Sales ATG owns or still holds are left out. The count comes from SQL, not a capped list. |
| Dashboard sale readiness (`drizzle-admin-sale-readiness.reader.ts`) | ATG sale reads as a draft with "265 draft lots" | State from A1. ATG lots are not counted as draft lots. |
| Dashboard work inbox and list attention | Nothing about ATG | "Ready to close on ATG" (every sent lot ended, from the ownership snapshot) and "ATG state not confirmed" |
| Lots list rows and cards (`lots-staff-list.vm.ts`, `admin-lots-list-summary.service.ts`) | 265 lots read "Draft" and count as drafts | Lot badge from the ATG lot result: Upcoming, Live, Closed, Sold, Not sold. Drafts card excludes them, Live card includes them. |
| Sale page header and tabs (`sale-detail-shell.tsx`, `build-sale-detail-nav.ts`) | "Draft" plus "ATG · Live" | "Live" plus "On ATG". ATG card on Overview (A11). |
| Saleroom hub | ATG sales never appear (they are drafts) | No change: ATG sales are online-only and never use a LAX saleroom |
| Global search (`palette/sources/sales-source.ts`) | Hint "Sale" | Hint "Sale · Live on ATG" (state words from A1) |
| Exports (`packages/exports/src/providers/sales.provider.ts`) | `status` column = stored status | Keep `status` for existing users of the file. Add `state` (A1 words) and `sells_on` (`lax.bid` or `ATG`). |
| Finance and hammer totals | `sumEndedLotHammer` counts ended LAX lots only, all time, test sales included | Cards as A8. Finance reports stay LAX-only. ATG results are settled by hand (`docs/runbooks/atg-manual-settlement.md`). |

## 4. Showing "runs on ATG" (A4)

- **Before.** The status cell holds "Draft" and, under it, an "ATG" chip. The two stacked badges
  make the row taller than the comfortable 44 px row (TBL-1). With "Test" added there are three
  badges, while CRF-7 allows two.
- **After.** The status cell holds one badge with the state, plus "Test" when it applies. The
  muted line under the title says where the sale runs:

| Sale | Meta line |
|---|---|
| LAX online sale | `Online · 42 lots` |
| LAX onsite sale | `Onsite · 42 lots` |
| ATG-owned sale | `On ATG · 265 lots` |
| ATG-owned, private test | `On ATG, private test · 3 lots` |
| Linked draft waiting for ATG | `Draft on ATG · waiting for ATG approval` |
| Linked draft approved by ATG | `Approved on ATG · not published` |
| ATG auction closed with nothing sold | `ATG auction closed, nothing sold` |

- **Tooltip.** "On ATG" carries the tooltip "Bidding happens on LAX Auctions
  (auctions.lax.bid), run by ATG. Publish, cancel and delete are done on ATG." The sentence is
  also read by screen readers.
- **Wording.**
  - Staff screens say **ATG**. That is the approved staff term and the name on every staff tool
    and runbook.
  - Public pages say **LAX Auctions**.
  - A staff link that opens the public auction says "Open on LAX Auctions", because that is what
    the person will see when it opens.

## 5. Labels and tones (A5)

| Situation | Badge | Tone and shape | Meta line extra |
|---|---|---|---|
| LAX draft | Draft | Neutral, ring | |
| LAX scheduled | Upcoming | Info, dot | |
| LAX live | Live | Live pulse | |
| LAX ended | Ended | Neutral, check | |
| LAX cancelled | Cancelled | Neutral, ring (Part B, B10) | |
| ATG published, start in the future | Upcoming | Info, dot | `On ATG · 265 lots` |
| ATG published, open | Live | Live pulse | `On ATG · 265 lots` |
| ATG published, end time passed, lots still open | Closing | Live pulse | `On ATG · 120 of 265 lots ended` |
| ATG reports every lot ended, auction not closed | Bidding closed | Warning, dot | `On ATG · close it on ATG` (links to the ATG tab) |
| ATG auction closed with sales | Ended | Neutral, check | `On ATG · 212 of 265 sold` |
| ATG published, last check over 60 min ago (from the later of publish and last poll) | Not confirmed | Warning, alert | `On ATG · last checked Sun 13 Dec, 17:02 GMT` |
| Last ATG push or poll left an error | (state unchanged) | | `ATG sync error` in danger text, linked to the ATG tab |

"Bidding closed" is a warning because staff have one thing left to do: press **Close on ATG**,
which locks the results and starts manual settlement.

## 6. Unknown or stale ATG state (A6)

### What the sync records (from `docs/integrations/atg.md` and `apps/worker/src/integrations/atg/`)

- **The tick.** `atg.tick` runs every `ATG_POLL_INTERVAL_MS`: 2 minutes by default, allowed range
  30 seconds to 4 minutes. It polls lots and results for published auctions and for auctions
  closed in the last 7 days.
- **Stored times.**
  - `atg_auction_link.last_polled_at` is when ATG was last read.
  - `last_synced_at` is when the last push started.
  - `last_error` holds the last error.
  - `published_at`, `closed_at` and `atg_approved_at` record the steps.
  - Each lot has its own `atg_lot_link.last_polled_at`.
- **No poll-only job.** The worker has `pollSale`, but the admin route only accepts `push`,
  `publish` and `close` (`apps/api/src/routes/admin/atg.routes.ts`).

### Thresholds

These are named constants in the domain module:

| Freshness | Rule | What staff see |
|---|---|---|
| Fresh | Polled within 10 minutes (five default intervals, more than twice the longest allowed) | The state badge, nothing more |
| Late | 10 to 60 minutes | The state badge. Meta line adds "Last checked 25 min ago" in warning text. |
| Stale | Over 60 minutes | Badge **Not confirmed**, with the last check time on the meta line |

- **What age is measured from.** Age runs from the later of `published_at` and
  `last_polled_at`. A just-published auction therefore reads fresh until its first poll, and
  does not show "Not confirmed" for the first two minutes.
- **When sync is off.** When the ATG integration is disabled in an environment, nothing is
  polled. The meta line then reads "ATG sync is off here" and freshness is not judged. This is
  what the test environment shows.

- **Outside the polling window.** Thresholds apply only while ATG is polled: published auctions,
  and auctions closed in the last 7 days. An auction closed more than 7 days ago is final, and an
  old `last_polled_at` is normal for it.
- **Check ATG now.** This is a new job, `atg.poll-sale`, which runs the existing `pollSale` for
  one sale. It is reached through a new `poll` action on the same route and uses the same job-id
  de-duplication.
  - The confirmation toast reads "Checking ATG. The state updates in a minute or two."
  - It appears in the row menu, on the ATG card on the Overview, and on the ATG tab.
  - It is offered only when the ATG flag is on.

## 7. Actions (A7)

### Row menu for an ATG-owned sale

| Item | Today | After |
|---|---|---|
| Open sale page | Shown | Shown |
| Open lots | Shown | Shown |
| Edit sale | Shown | Shown. The form already shows the ATG notice and the fixed time zone. Edits reach ATG on the next tick. |
| Continue setup | Shown (wrong: setup leads to publishing on lax.bid) | Hidden |
| View on site | Shown | Renamed "View on lax.bid" |
| Open on LAX Auctions | Not shown | Shown when staff have entered the auction's LAX Auctions link |
| Open ATG sync | Not shown | Shown (the sale's ATG tab) |
| Check ATG now | Not shown | Shown (A6) |
| Close on ATG | Not shown | Shown only when state is Bidding closed. Opens the ATG tab's existing confirm. |
| Publish sale | Disabled: "This sale is selling on ATG, so it is managed there" | Disabled, with the state reason below |
| Cancel sale… | Disabled, same text | Disabled, with the state reason below |
| Delete sale… | Disabled, same text | Disabled, with the state reason below |

Today the menu and the server word the same refusal differently: the menu reads "This sale is
selling on ATG, so it is managed there", and the server's `saleOnAtgError`
(`apps/api/src/services/sale-channel-guards.ts`) reads "This sale is live on ATG. Close the ATG
auction before you …". The text moves to `@auction/types` and both use it. Proposed wording:

- While published: "Bidding is open on ATG. Close the ATG auction first."
- After close with sales: "Lots in this sale sold on ATG, so it stays as it is. Settle it by hand."

### Bulk actions

ATG sales stay selectable, so the selection always matches what staff ticked. When the selection
includes ATG sales, the bulk bar names them before the run: "1 selected sale runs on ATG and is
skipped." The result toast then counts them separately: "Published 2 sales. Skipped 1 on ATG."

### Server enforcement (checked on main)

| Action | Refused for an ATG-owned sale | Where |
|---|---|---|
| Publish on lax.bid (single and bulk) | Yes | `assertCanPublishOnLax` in `sale/sale-publish.pipeline.ts` |
| Cancel (single and bulk) | Yes | `assertCanCancelSaleOnAtg` in `sale/sale-publish.service.ts` |
| Delete (single and bulk) | Yes | `assertCanSoftDeleteSaleOnAtg` in `sale-soft-delete.service.ts` (`executeSoftDelete`, used by both) |
| Revert to draft | Not reachable: needs `scheduled` | Status check |
| End onsite sale | Not reachable: needs `scheduled` or `active` and a saleroom | Status check |
| Change time zone | Yes | `assertTimeZoneChangeableOnAtg` |
| Publish a single lot | Yes: draft sale | `assertLotPublishable` (`use_sale_publish`) |
| Move or delete a lot with ATG bids, or sold on ATG | Yes | `assertLotMovableOnAtg` |

No server gap was found. PR 4 adds one test file that exercises every row above against an
ATG-owned fixture, so a later refactor cannot remove a guard unnoticed.

## 8. Cards (A8)

| Card | Today | After |
|---|---|---|
| Live | LAX `active` | LAX live, plus ATG live, closing and bidding closed. Hint "1 on ATG" when there is one. Links to the Live tab. |
| Upcoming | LAX `scheduled` | LAX scheduled, plus ATG upcoming. Hint as above. Links to the Upcoming tab. |
| Drafts | Every `draft`, ATG included | LAX drafts not owned by ATG. Links to the Drafts view. |
| Hammer total | Sum of sold LAX lots, all time, test sales included | Sold LAX lots, plus sold ATG lots of closed ATG auctions (`atg_lot_link.hammer_price` where sold). Test sales and private-test auctions are left out. Hint "incl. £18,400 on ATG". The period is a Part B question (B6). |

- **Where ATG hammer comes from.** The poll stores each ATG lot's `sold`, `hammer_price` and
  status in `atg_lot_link`, and the results in `atg_auction_link.results_snapshot`.
- **Why only after close.** These figures are final only after **Close on ATG**. The public site
  uses the same rule: no results until closed.
- **What stays outside LAX.** ATG hammer is not written to LAX lots, invoices or payouts. Finance
  settles ATG winners by hand. The card can total ATG hammer, but finance reports stay LAX-only.
- **Hints need a small kit change.** The kit's `MetricCellItem.hint` exists for record pages. The
  list `MetricStrip` will accept it too.

## 9. Tabs, counts and attention (A9)

- **Tab buckets.** Upcoming, Live and Ended use the SQL twin. With today's tab set:
  - an ATG upcoming sale goes to **Upcoming**;
  - an ATG live, closing or bidding-closed sale goes to **Live**;
  - an ATG ended sale goes to **Closed**, and never to **Settled**.
- **Why never Settled.** Settlement is LAX's own test: every sold LAX lot has a captured payment.
  An ATG sale has no LAX winners, so that test would call it "settled" at once, which is false.
  On the row, an ended ATG sale's meta line says "On ATG · 212 of 265 sold · settled by hand". Part B (B1) gives
  settlement its own filter, which takes "By hand (ATG)" as a value.
- **Needs setup.** It leaves out sales that ATG owns or still holds (draft, approved or
  published there): their catalogue is set up on ATG's side and checked by ATG's approval. A sale
  whose ATG auction closed with nothing sold counts again, because it is free to publish on
  lax.bid.
- **Where the attention counts come from.** List, dashboard and inbox counts use the lot counts
  already in the ownership snapshot: every sent lot ended, auction still published, means
  "ready to close". The fuller `atgCloseAdvice` result ("check": lots stalled or with a status
  LAX does not recognise) needs the per-lot sync view, so it stays on the sale page and the ATG
  tab.
- **New attention items.** They appear on the list, the dashboard and the inbox, and link to the
  sale's ATG tab:
  - **Ready to close.** "1 sale has finished bidding on ATG" with the action "Close on ATG".
  - **Not confirmed.** "1 ATG sale has not been checked for over an hour" with the action "Check
    ATG now".

## 10. Sorting and filtering (A10)

- **Sorting.** The sale's own `start_time` and `end_time` are the times LAX sends to ATG
  (`TimedStart`, `TimedFirstLotEnds`), so ATG sales sort with LAX sales by start or end and need
  no special case.
- **Sells on filter.** It goes in the Filter sheet with three choices: Any, lax.bid and ATG. "ATG"
  means linked to an ATG auction and not cancelled. It adds a `sellsOn` filter to `listWhere`: an
  `exists` on `atg_auction_link` by its primary key `sale_id`.

## 11. Sale page for an ATG sale (A11)

- **Header.**
  - The status badge uses A1.
  - The selling badge (`SellingPlatformBadge`) reads "On ATG", because the state is already in
    the status badge. It links to the ATG tab for staff who may open it, and it keeps its
    tooltip.
  - The page-level notice keeps today's text. "This sale sells on ATG" becomes "This sale runs on
    ATG".
- **Overview card.** A kit card at the top of Overview, "This sale runs on ATG", shows:
  - State (badge), lots on ATG, ended so far (while closing), sold (after close).
  - "Last checked Sun 13 Dec, 18:58 GMT", plus the sync error when there is one.
  - Buttons: **Open on LAX Auctions** (secondary, external), **Open ATG sync**, **Check ATG
    now**, and **Close on ATG** when every lot has ended.
- **What is read-only.**
  - Publish, cancel and delete, as in section 7.
  - The time zone.
  - Lot fields locked on ATG once a lot has bids. The worker already refuses these. The lot
    editor shows the reason.
- **What stays editable.** Other details stay editable, and the form says "Changes are sent to
  ATG within about 2 minutes."
- **LAX-bidding tabs.** Registrations and Telephone bids show the kit empty state: "Bidders
  register and bid on LAX Auctions, so this sale has nothing here." They do not show an empty
  table.
- **Setup checklist.** The setup readiness checklist ("finish setup to publish") is not shown.

## 12. Data, API, performance and tests (A12)

- **No schema change.** Every fact already exists in `atg_auction_link` and `atg_lot_link`.
- **Types.**
  - `AtgSaleOwnershipSnapshot` gains `atgLastPolledAt` and `atgPublishedAt`. It already has
    `atgEndedLotCount`.
  - The staff `Sale` fields gain `atgLastPolledAt`, `atgPublishedAt` and `atgEndedLotCount`.
  - Linked sales that ATG does not own gain `atgRemoteStatus`, `atgLinked` and `atgApprovedAt`.
  - `atgHasSyncError` already exists on the snapshot. It reaches staff reads only, never the
    public payload.
- **Persistence.**
  - `ownershipRows` (`drizzle-atg-link.reader.ts`) also selects `last_polled_at` and
    `published_at`.
  - New: `saleStaffStateSql`, a `staffState` and `sellsOn` filter on `listWhere` and
    `countMatching`, and `sumClosedAtgHammer()`.
  - New sort keys `startDesc` and `endAsc`, next to the existing `createdDesc`, `startAsc` and
    `endDesc`.
- **API.**
  - A staff variant of `withSellingPlatforms` also tags linked sales that ATG does not own.
  - The summary service counts by bucket.
  - New `poll` action on `/integrations/atg/sales/:id/:action`, and new `atg.poll-sale` job.
- **Web.**
  - `toAdminSaleBoardRow` keeps the ATG facts.
  - The separate `getAtgSaleSellingSummaries` call and its `canManageSales` gate go, so read-only
    staff see the state too.
  - Status mapping goes through `staffStatus("saleState", state)`.
- **Performance.**
  - The list already pays for one batched ownership read (two queries per page).
  - Counts add an `exists` on `atg_auction_link` keyed by its primary key, plus a grouped count
    on `atg_lot_link` by `sale_id`, only for linked sales.
  - No new query runs per row.
- **Tests.**
  - Domain table tests: every state, including the start and end boundaries and the 10 and 60
    minute marks.
  - SQL parity integration test.
  - API read-model tests.
  - Web view-model tests.
  - Guard tests (section 7).
  - Screenshot review of the list and sale page with an ATG fixture at 1440 and 375 px, light and
    dark.
- **Test environment.** The test environment has no ATG credentials by design, so PR 2 adds a
  seed fixture: one sale linked to a made-up private-test auction, with `last_polled_at` set at
  seed time. It is never public, because private-test auctions are hidden. With sync off on test,
  its meta line reads "ATG sync is off here" (section 6), so the fixture never turns "Not
  confirmed".

### PR breakdown (Part A)

| PR | Scope | Depends on |
|---|---|---|
| 1 | Domain: `atgSalePhaseOf`, `saleStaffState`, freshness constants, one `saleNeedsSetup`. Public `atgSalePhase` delegates. No visible change. | – |
| 2 | Read model and rows: staff ATG facts plus `last_polled_at`; list status cell and meta line; sale header; read-only staff included; seed fixture | 1 |
| 3 | Counts: SQL twin plus parity test; cards (hammer included); tabs; needs setup and nav count from SQL | 1 |
| 4 | Actions: row menu, shared refusal text, bulk preflight, guard test file; `atg.poll-sale` job and `poll` route action | 2 |
| 5 | Sale page ATG card, tab empty states, attention items on list, dashboard and inbox | 2, 3, 4 |
| 6 | Lots list rows and lot cards for ATG lots | 1, 3 |
| 7 | Exports `state` and `sells_on` columns; search hint; dashboard readiness | 2 |

PRs 2 and 3 can run in parallel after PR 1, and so can PRs 4 and 6.

## Part B: the Sales list screen

The review covers the production screenshot (one ATG sale and fifteen LAX sales) and the code:

- `sales-staff-list.tsx` and `sales-staff-list.vm.ts`;
- `load-sales-list-page.ts` and `sales-list-controller.ts`;
- `sales-lenses.ts` and `apply-sales-lens-badges.ts`;
- the kit `ListPage`, `CellThumbnail` and `StaffDate`.

Each item says what is wrong now, the change, and the effort: S is under a day, M is one to three
days, L is more.

### Quick wins

| # | What is wrong now | Proposed change | Effort |
|---|---|---|---|
| B2 | **Default order.** The list sorts by the hidden "Added" column (`SALES_DEFAULT_SORT`, created newest first). No header shows an arrow, which fails TBL-4, and the rows read out of date order (7 Sep, then 18 Aug, then 1 Sep). | Each tab sorts by a visible column. All: Starts, newest first (new key `startDesc`). Upcoming: Starts, soonest first. Live: Ends, soonest first (new key `endAsc`). Ended: Ends, newest first (`endDesc`, which exists but is unused). Drafts: Added, newest first. Starts and Ends are both sortable in both directions. | S |
| B3 | **Dates.** Dates show no year. | Checked, no change needed. `formatDayMonth` (`packages/datetime/src/date-style.ts`) adds the year whenever it is not the current year, so January 2027 will show "Sun 13 Dec 2026, 19:00 GMT". All the dates in the screenshot are in 2026. | – |
| B4 | **Status cell.** The badge and the ATG chip stack in a 132 px cell, so the row is taller than 44 px (TBL-1). | One state badge, plus "Test" when it applies. "On ATG" moves to the meta line (A4). The cell is 148 px wide so "Bidding closed" fits on one line. | S |
| B5 | **Blank thumbnails.** These are not the kit's "no picture" tile, which is a dashed box with an icon. They are most likely cover URLs that fail to load, or images that are almost white. `CellThumbnail` has no error fallback, so a failed image shows as an empty sunken square. The cause is to confirm on production. | `CellThumbnail` falls back to its own existing "no picture" tile when the image fails to load. This is kit-internal and the tile's look is unchanged. Separately, check those sales' cover URLs on production. | S |
| B7 | **Attention banner.** "1 draft sale needs setting up" does not say what is missing. "Finish setup" opens a filtered list even when there is only one sale. | Use "1 draft sale has no lots yet" or "has no venue" when only one reason applies. Otherwise use "2 draft sales need setup". With one sale, the action links to that sale's setup. The ATG items from A9 go in the same strip. | S |
| B8 | **Tab counts.** Tabs show counts only above zero (`applySalesLensBadges`), so Upcoming and Live look unknown rather than empty. | Every tab shows its count. Zero is muted, matching TBL-0 ("the same Count everywhere"). | S |
| B10 | **Cancelled badge.** "Cancelled" is red with the alert shape, while red is reserved for failures (CRF-7) and the kit already treats publishing-cancelled as neutral. | Neutral tone, ring shape. Applies in `staff-kit-status.ts` (sale family only). | S |
| B12 | **Lot count shown twice.** The Lots column and the meta line ("Online · 4 lots") both show the count. | From `lg` up, where the Lots column shows, the meta line drops the count: "Online", "On ATG". Below `lg` the column hides and the meta line keeps it. | S |
| B14 | **Row menu.** "Open sale page" repeats the row click. Navigation and lifecycle actions are mixed in one run. | Remove "Open sale page": the approved row-click rules (R1, R3) already make the row a real link to the page, and cmd-click opens a new tab. Group with separators: go to (Open lots, View on lax.bid, ATG links), work (Edit sale, Continue setup), lifecycle (Publish, Cancel, Delete). | S |
| B19 | **Filter and Display.** The Filter sheet offers only "How it is sold" with Online and Onsite, while sales can also be Hybrid. Its description ("The time window is set by the tabs above the list") explains a limit rather than a filter. Display holds columns, rows and page size, and hides "Added" by default, which is also the default sort column (B2). | Add Hybrid. Department, Sells on and Settlement join the sheet (B11, A10, B1). Display keeps its kit contents. Once B2 lands, the default sort is a visible column. | S |
| B20 | **Loading and error states.** On a failed load the list shows the raw `error.message` from the fetch (for example "Failed to load sales: 500"). Loading reuses the kit skeleton, which is right. The cards fall back to zeros when the summary fails (`EMPTY_ADMIN_SALES_LIST_SUMMARY`), so a failure reads as "Live 0". | Error: "We couldn't load the sales. Try again." with Retry, and the technical detail only in logs. Cards: show the kit "—" with `emptyText` "Couldn't load" instead of zeros. | S |
| B15 | **Sidebar focus ring.** The heavy ring on "Sales" is the kit focus ring (2 px, `:focus-visible` only, via `staff-focus`), not a stuck style. A mouse click alone does not normally show `:focus-visible`, so the screenshot most likely followed keyboard or command-palette use, after which focus stays on the sidebar link across client navigation. The shell already has a focus target (`<main id="main-content" tabIndex={-1}>` in `staff-shell.tsx`) but does not move focus to it on a route change. The cause is to confirm on test. | After a route change, the shell moves focus to `#main-content` (or the page heading), so screen-reader users land on the new page and the ring shows only while someone is moving through the sidebar. Kit change in `staff-shell.tsx`, with an a11y test. | S |

### Needs design

| # | What is wrong now | Proposed change | Effort |
|---|---|---|---|
| B1 | **Vocabulary.** Badges and tabs use two vocabularies. Badges say Draft, Scheduled, Live, Ended and Cancelled. Tabs say Upcoming, Live, Closed, Settled and Needs setup. There is no Drafts or Cancelled tab, so the tab counts do not add up to All (16 versus 2 + 7 + 1). | One vocabulary for the lifecycle: Draft, Upcoming, Live, Ended and Cancelled, with Closing and Bidding closed inside Live. Tabs: All, Drafts, Upcoming, Live, Ended, Cancelled. Settlement becomes its own column and filter for ended sales ("To settle", "Settled", "By hand (ATG)"). "Needs setup" becomes a chip filter inside Drafts, reached from the banner. Alternative: keep today's tabs and rename "Closed" to "To settle", with badges reading "Upcoming" for scheduled. | M |
| B6 | **Hammer total.** The card has no period: the strip says "All sales", so it mixes counts of now with an all-time sum. It includes test sales and leaves out ATG. | Captions say what each card counts: "Now" for Live, Upcoming and Drafts; "Last 12 months" for Hammer (`sumEndedLotHammer` already filters by year, and it extends to a rolling window). Test sales are left out. ATG is included as in A8. Each card links to the tab behind it. | M |
| B9 | **Search.** Search covers the title only (`ilike` on `sale.title`), with the placeholder "Search by sale title". | Also search the ATG auction id and ATG catalogue id, and the department name. The placeholder becomes "Search title, department or ATG id". | M |
| B11 | **Departments hidden.** Bid sells art, watches, jewellery, cars and more, yet a row never says which department a sale belongs to, and the Filter sheet cannot filter by it. The repository already supports `categoryIds`. | Department leads the meta line ("Watches · Online", "Fine art · On ATG"). The Filter sheet gets Department (multi-select). Saved views per department follow the kit's saved views. | M |
| B13 | **Bulk select.** Every row can be selected, but bulk publish, cancel and delete apply only to some states. Staff learn which rows were skipped only after the run. | The bulk bar names the actions with their reach before running: "Publish 2 of 3", with the skipped reason on hover and in the confirm. ATG and ended sales are counted as skipped. | M |
| B16 | **Phone layout.** At 375 px, the cards, tabs and status-and-meta stack need checking on a real device. The screenshot is desktop only. | The kit's 375 px stacked rows are the target: title, one badge, meta line (department or ATG, start date). Cards in a 2 × 2 grid. Tabs overflow into "More". Header actions (Export, New sale) below the title. Verify with screenshots in PR 2. | M |
| B17 | **Empty states.** There is one empty state for the whole list ("No sales yet"), and a generic no-results message for empty tabs. | Each tab gets its own words. Live: "No sale is live right now." with the next start date when there is one. Upcoming: "Nothing scheduled yet." with **New sale**. Drafts: "No drafts." Ended: "No sale has ended yet." | S |
| B18 | **Different from Lots.** The Lots list uses saved views ("Drafts missing photos") and other state names, unlike Sales. | Once B1 lands, Lots uses the same lifecycle words for its lots (Draft, Upcoming, Live, Ended, Withdrawn) and the same tab-count behaviour (B8). | M |

### Part B PRs

| PR | Items | Depends on |
|---|---|---|
| B-a | Quick wins B2, B4, B7, B8, B10, B12, B14, B19, B20 (Sales list), with screenshots | Part A PR 2 (status cell) |
| B-b | Kit: B5 thumbnail fallback, B15 route focus | – |
| B-c | B1 vocabulary and tabs, plus B17 empty states | Approval of B1, Part A PR 3 |
| B-d | B6 cards period, B9 search, B11 departments, B13 bulk reach | B-c |
| B-e | B16 phone pass, B18 Lots alignment | B-c |

## Open questions (with recommended defaults)

1. **Production timing.** Production runs the `release` branch, where this ATG sale is open until
   13 Dec. **Default:** build on main. Offer a minimal release port of PR 2's status cell and the
   Drafts card exclusion only if the owner says go before 13 Dec.
2. **ATG hammer in the Hammer card.** **Default:** included once the ATG auction is closed, with
   the hint "incl. £X on ATG".
3. **Marking an ATG sale settled in LAX.** **Default:** not now. The row says "settled by hand", and this is revisited with the Zoho Books work.
4. **Freshness thresholds** of 10 minutes (late) and 60 minutes (not confirmed). **Default:** as
   proposed.
5. **The tab set in B1** (All, Drafts, Upcoming, Live, Ended, Cancelled, with settlement as a
   filter). **Default:** as proposed.
6. **The Hammer card period.** **Default:** last 12 months. The alternative is the financial
   year, April to March, to match the Books organisation.
7. **Test sales and private-test ATG auctions in the cards.** **Default:** left out of every
   card. They stay in the list with the "Test" badge.
