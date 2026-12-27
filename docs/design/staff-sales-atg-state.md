# Staff see the real state of sales that run on ATG; Sales list improvements

LAX Bid (London Auction Xchange LTD), Bid admin. Design only: nothing here is built yet. Mockups:
`docs/design/mockups/staff-sales-atg/` (`index.html`, with captures at 1440 and 375 px, light and
dark).

## In short

A sale that runs on ATG is stored in LAX as `draft` on purpose. LAX never opens bidding on it, and
the one-platform rule (`resolveSaleSellingPlatform` in `packages/types/src/atg.ts`) treats an ATG
sale as ATG-owned only while its LAX row is a draft. The public site already reads such a sale's
state from what the ATG sync stores: upcoming, live, closing, bidding closed, or ended with
results.

Bid admin does not. It prints LAX's stored status. A sale that is open for bidding on ATG,
with 265 lots and its first lot closing on Sun 13 Dec, 19:00 GMT, therefore shows in staff
screens as follows:

- The row reads **Draft**, with an **ATG** chip stacked under it.
- The cards read **Live 0, Upcoming 0, Drafts 4**.
- The **Live** tab is empty.
- The sale counts as a draft everywhere that counts drafts.
- The row menu offers **Continue setup**, plus **Publish**, **Cancel** and **Delete**, shown disabled.
- Read-only staff do not even see the ATG chip, because the ATG lookup runs only for people who
  can manage sales.

Part A fixes this with one rule, written once and used everywhere. **For a sale ATG owns, the
state staff see comes from what LAX last read from ATG, never from LAX's internal draft.**

- **The rule.** It is a pure function in `@auction/domain` with an SQL twin for counts and tabs.
  It is the same phase logic the public site uses today, moved out of `apps/web` so both sides
  share it.
- **Status and platform are separate.** The status badge says the state ("Live"). Where the sale
  runs ("On ATG · 265 lots") moves to the line under the title.
- **Every count follows the rule.** Cards, tabs, "needs setup", nav counts, dashboard and
  exports all use it. Counts follow the last known phase; a late or failed check never moves a
  sale between buckets.
- **LAX also reads the auction itself.** Today the poll reads only lots and results, so a change
  made in ATG's own tools (unpublished, withdrawn, deleted) never reaches LAX. The poll now also
  reads the auction, and a small additive migration stores what it returns. Staff then see
  **Changed on ATG** instead of a state that is no longer true.
- **Old data says so.** When the last check is over an hour old, the badge reads "Not confirmed"
  and the line under the title gives the last known state with its date. Staff can ask for a
  fresh check.

Part B reviews the whole Sales list screen. It proposes 20 items: 12 quick wins (one of them a
check that needs no change) and 8 that need design. The headline is one status vocabulary for
badges and tabs, and a default order that reads newest first.

The lot-count bug (the Lots column showed 4 for a 265-lot sale) is being fixed in #1896. This
design assumes correct counts.

## Decisions (Part A)

Each number matches the section of the same number below, except A13 and A14, which have their
own sections.

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| A1 | One rule for the state staff see | `saleStaffState(facts, now)` in `@auction/domain`. ATG-owned sales take their state from the ATG facts LAX stores (upcoming, live, closing, bidding closed, ended), with two overlays: not confirmed and changed on ATG. Other sales take it from LAX. The public `atgSalePhase` moves into the same module and the public side keeps only its visibility gate. An SQL twin in `packages/persistence` buckets sales the same way for counts and tabs, and a parity test keeps the two in step. Buckets follow the phase only; overlays never change a bucket. | A: map the state in each web view model (the rule is then written five times and counts stay wrong). B: change ATG sales' stored LAX status (breaks the ownership rule and every guard built on it). |
| A2 | Staff gate | Staff key on ownership only (`sellingPlatform === "atg"`), so private-test and test ATG auctions show their real state too. The public gate (`isAtgOwnedCatalogSale`: not test, `public_marketplace`) stays public-only. | Reuse the public gate (a private-test auction would read "Draft" to staff). |
| A3 | Surfaces | Every staff surface that shows, counts or acts on a sale's state uses A1 (table in section 3). | Fix the Sales list only (cards, nav counts, dashboard and the Lots list stay wrong). |
| A4 | Showing "runs on ATG" | One status badge says the state. The muted line under the title says where it runs: "On ATG · 265 lots". The stacked ATG chip goes. Staff copy says "ATG". Public copy keeps "LAX Auctions". For Timed ATG auctions the Ends cell names the first lot ("First lot ends", "First lot ended"), because the time LAX sends is `TimedFirstLotEnds`. | A: keep a compact "ATG" chip on the same line as the badge (two badges per row, which leaves no room for "Test"). B: a separate "Sells on" column (an 8th column at 1280 px). |
| A5 | Labels, tones and shapes | The state table in section 5, drawn with the kit's own cues: ring (not started), dot (in progress), the red live dot (happening now), check (done), alert (needs attention or stopped). Linked sales that ATG does not own keep their real LAX state, Draft, with the ATG step on the meta line. | Use the ATG remote statuses as labels ("Published", "Closed"), which name ATG's workflow, not where the sale stands. |
| A6 | Unknown or stale ATG state | Freshness is a display overlay. Up to 10 minutes since the last check is fresh. From 10 to 60 minutes the badge stays and the meta line adds "Last checked Sun 13 Dec, 18:37 GMT" in warning text. Over 60 minutes the badge reads **Not confirmed** and the meta line reads "Live when last checked Sun 13 Dec, 17:02 GMT". The sale stays in the bucket of its last known phase. Where ATG sync is off, freshness is not judged. "Check ATG now" queues a new poll-only job. | A: always show the derived state (a sync outage would show "Live" after the sale closed). B: hide the state when stale (staff lose the last known state). |
| A7 | Actions | Hide **Continue setup**. Keep **Publish**, **Cancel** and **Delete** disabled, under one note that gives the reason for the sale's state, taken from the same text the server returns. Add **Check ATG now**, **Open ATG sync** and **Open on LAX Auctions** (when staff have entered its link). Add **Close on ATG** when the state is Bidding closed or Changed on ATG. Bulk actions follow B13 ("Publish 2 of 3"). The server already refuses every LAX lifecycle action. Add one guard test file that proves it. | Hide the disabled actions too (staff would not learn why a sale cannot be published). |
| A8 | Cards | **Live** and **Upcoming** include ATG sales, with a hint ("1 on ATG"). **Drafts** is the Draft bucket, the same as the Drafts tab: ATG-owned sales are never in it, and its hint counts only drafts that need setup. **Hammer** adds ATG hammer prices once the ATG auction is closed, with the hint "incl. £X on ATG". Test sales and private-test auctions are left out of every card. | A: a separate "On ATG" card (five cards; the ATG sale is still missing from Live). B: leave ATG hammer out and label the card "LAX only". |
| A9 | Tabs, counts and attention | Tabs and counts use the SQL twin. "Needs setup" leaves out sales ATG owns or still holds, and ATG auctions that ended with nothing sold until staff give the sale new dates. Four ATG attention items: ready to close, not confirmed, changed on ATG, and no lots sent. They also go to the dashboard and the inbox. | Leave tabs on stored status (Live stays empty during an ATG sale). |
| A10 | Sorting and filtering | ATG sales sort by their own start and end, which are the times sent to ATG. A **Sells on** filter (Any, lax.bid, ATG) goes in the Filter sheet. | A "Runs on" tab (tabs are for lifecycle, not platform). |
| A11 | Sale page | The header badge uses A1, and the selling badge becomes "On ATG" (a link to the ATG tab). The Overview opens with a "This sale runs on ATG" card showing state, lots on ATG, ended or sold counts, last check and links. LAX-bidding tabs (Registrations, Telephone bids) show a kit empty state explaining why they are empty. | Hide those tabs (staff would think the data was lost). |
| A12 | Data and delivery | One small additive migration: nullable columns on `atg_auction_link` for what the auction read returns (section 12). The staff read model carries the ATG facts the API already loads, plus the last check times and the stored auction read. Eight small PRs follow, domain first. | A: keep the auction read inside the `results_snapshot` JSON (no migration, but the facts become untyped and cannot be filtered in SQL). B: one large PR. |
| A13 | Changes made on ATG | The poll reads the auction with `getAuction` as well as its lots and results. When ATG no longer shows a published auction as published, or no longer has it, the badge reads **Changed on ATG** (warning, alert), the meta line says what changed with the last check date, and an attention item is raised. LAX never rewrites a published ATG auction's dates automatically: a difference in dates is shown to staff (section 6a). | Leave ATG-side changes to staff noticing them in ATG's tools (staff see "Live" for an auction ATG has withdrawn). |
| A14 | Who sees what | Everyone who can open the Sales list sees the state, the meta line and the "Open on LAX Auctions" link. Only staff with `auction.manage`, the capability the ATG routes check, see the ATG actions and attention items. For everyone else they are hidden, not shown disabled (section 7). | Show the actions disabled to everyone (staff would see controls they can never use). |
| A15 | ATG auction ended with nothing sold | Keep the **Draft** badge (it is a draft and can be sold on lax.bid). The meta line reads "ATG auction ended, nothing sold · can be sold on lax.bid". The sale is left out of "Needs setup" and of the Drafts card's "need setup" hint until staff give it a start time after the ATG close. | Count it as needing setup straight away (it reappears as unfinished work the moment the ATG auction closes). |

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
  - `atgBiddingClosed` (ATG has reported every lot ended; false when no lot was sent);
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

facts:  status, startTime, endTime, roomPaused,
        sellingPlatform, atgRemoteStatus, atgLinked, atgApprovedAt, atgClosedAt,
        atgBiddingClosed, atgLotCount, atgEndedLotCount, atgSoldLotCount,
        atgPublishedAt, atgLastPolledAt, atgHasSyncError, atgSyncEnabled,
        atgRemoteCheckedAt, atgRemotePublished, atgRemoteMissingAt
result: { runsOn: "lax" | "atg",
          phase: "draft" | "upcoming" | "live" | "closing" | "bidding_closed"
               | "ended" | "cancelled",
          bucket: "draft" | "upcoming" | "live" | "ended" | "cancelled",
          overlay?: "not_confirmed" | "changed_on_atg",
          freshness?: "fresh" | "late" | "stale" | "sync_off",
          atgStep?: "not_sent" | "send_failed" | "awaiting_approval" | "approved"
                  | "closed_unsold",                                  // linked, not owned
          noLotsOnAtg?: boolean }
```

- **ATG-owned** (`sellingPlatform === "atg"`). The phase comes from `atgSalePhaseOf(facts, now)`,
  the public phase logic moved into `@auction/domain`:
  - `before` maps to `upcoming`;
  - `live` maps to `live`;
  - `closing` maps to `closing`;
  - `finished` maps to `bidding_closed`;
  - `ended` maps to `ended`.

  The overlays then apply: changed on ATG (A13), then freshness (section 6).
- **No lots sent.** An ATG-owned sale with no lots on ATG has no lot that can end, so
  `atgBiddingClosed` never becomes true and the shared phase stays `closing` for ever. The staff
  rule handles this before the shared phase: with `atgLotCount === 0` and the end time passed,
  the phase is `bidding_closed`, and the meta line reads "On ATG · no lots sent". While it is
  upcoming or live, `noLotsOnAtg` raises the attention item "ATG sale has no lots". The public
  phase does not change: this case lives in `saleStaffState` only.
- **LAX sales.**
  - `draft` maps to `draft`.
  - `scheduled` maps to `upcoming`.
  - `active` maps to `live`. A paused saleroom session stays `live`; the meta line adds "Room
    paused", the kit's saleroom word. `roomPaused` comes from the sale's saleroom session status,
    read in one batched query by sale id for the live LAX sales on the page.
  - `ended` and `cancelled` keep their names.
- **Linked to ATG but not owned.** The phase is `draft`, which is true: nobody can bid.
  `atgStep` names where the sale stands on ATG, from `atg_auction_link`:
  - `pending` with no `last_error`: `not_sent`, "Not sent to ATG yet".
  - `pending` with `last_error`: `send_failed`, "Sending to ATG failed". This includes the case
    where the last create may have reached ATG; the ATG tab already explains it.
  - `created` with no `atg_approved_at`: `awaiting_approval`.
  - `created` with `atg_approved_at`: `approved`. The sync records approval in
    `atg_approved_at` and never writes `remote_status = "approved"`, so the rule reads the
    timestamp; a stored `approved` is treated the same way.
  - `closed` with nothing sold: `closed_unsold` (A15).
- **Buckets follow the phase only.** `bucket` is the phase grouped for tabs and counts: Draft,
  Upcoming, Live (live, closing and bidding closed), Ended and Cancelled. The phase is evaluated
  at `now` from the stored facts: the sale's start and end times and the lot counts from the
  last successful poll. Freshness and "changed on ATG" never change the bucket. A stale sale whose
  end time passes moves from Live to Closing (still the Live bucket) exactly as a fresh one
  would; only its badge says "Not confirmed".
- **The public side.** `atgSalePhase` in `apps/web` becomes "public gate, then
  `atgSalePhaseOf`". Public behaviour does not change, and the existing public tests stay as they
  are.
- **The SQL twin.** `saleStaffStateSql(now)` in `packages/persistence` gives each bucket as a
  predicate. It reuses the existing ownership SQL in `atg-public-catalog.sql.ts`, without its
  public-only conditions, and adds the start-time split (published with a future start is
  Upcoming). It needs no freshness input, because freshness never decides a bucket. A parity
  integration test seeds one sale per phase, plus stale, changed-on-ATG and sync-off variants,
  and checks that the SQL bucket and the domain `bucket` agree for every one.
- **One copy of "needs setup".** `saleNeedsSetup` exists twice today:
  `apps/web/src/lib/admin/catalog/sales-lenses.ts` and a private copy in
  `apps/api/src/services/admin/admin-nav-counts.deps.ts`. It moves into the same domain module
  and leaves out sales that ATG owns or still holds, and ATG auctions that ended with nothing
  sold until staff act on them (A15).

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
| "Needs setup" banner, tab and nav count (`saleNeedsSetup`, two copies, nav count capped at 100 rows) | Any draft with no lots, or onsite without a venue | One domain function. Sales ATG owns or still holds are left out, and so are ATG auctions that ended unsold until staff act (A15). The count comes from SQL, not a capped list. |
| Dashboard sale readiness (`drizzle-admin-sale-readiness.reader.ts`) | ATG sale reads as a draft with "265 draft lots" | State from A1. ATG lots are not counted as draft lots. |
| Dashboard work inbox and list attention | Nothing about ATG | Ready to close, not confirmed, changed on ATG, no lots sent (section 9) |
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
  muted line under the title says where the sale runs. Department leads it (B11):

| Sale | Meta line |
|---|---|
| LAX online sale | `Watches · Online · 42 lots` |
| LAX onsite sale | `Jewellery · Onsite · 42 lots` |
| LAX hybrid sale with its room paused | `Cars · Hybrid · 12 lots · Room paused` |
| ATG-owned sale | `Fine art · On ATG · 265 lots` |
| ATG-owned, private test | `Fine art · On ATG, private test · 3 lots` |
| ATG-owned, no lots sent | `Watches · On ATG · no lots sent` |
| Linked, not sent yet | `Jewellery · Not sent to ATG yet` |
| Linked, sending failed | `Jewellery · Sending to ATG failed` (danger text) |
| Linked draft waiting for ATG | `Fine art · Draft on ATG · waiting for ATG approval` |
| Linked draft approved by ATG | `Fine art · Approved on ATG · not published` |
| ATG auction ended with nothing sold | `Fine art · ATG auction ended, nothing sold · can be sold on lax.bid` |

From `lg` up, where the Lots column shows, the count leaves the meta line (B12).

- **Tooltip.** "On ATG" carries the tooltip "Bidding happens on LAX Auctions
  (auctions.lax.bid), run by ATG. Publish, cancel and delete are done on ATG." The sentence is
  also read by screen readers.
- **Notes are plain text.** The whole row is the link to the sale, and a link inside a link is
  not valid, so every note on the line ("close it on ATG", "Sending to ATG failed", "ATG sync
  error") is plain text in the list. The links to the ATG tab live on the sale page, in the ATG
  card on Overview.
- **Ends column.** For a Timed ATG auction LAX sends the sale's end time as `TimedFirstLotEnds`:
  by its name, the time the first lot ends, with the other lots ending after it. The sale's end
  time is therefore not when the last lot ends. For Timed ATG rows the Ends cell shows the date
  with a muted
  second line: "First lot ends" before that time and "First lot ended" after it. On a phone, the
  date line follows the state:
  - "First lot ends Sun 13 Dec, 19:00 GMT" before that time;
  - "First lot ended Sun 13 Dec, 19:00 GMT" after it, while the state is Closing or Bidding
    closed;
  - "Ended Sun 13 Dec, 19:00 GMT" only when the state is Ended.

  Live ATG auctions (sent with `SaleDates`) and LAX sales follow the same rule without "First
  lot": "Starts" for drafts and upcoming sales, "Ends" while live,
  "Ended" only for the Ended state, and "Planned for" for a cancelled sale.
- **Wording.**
  - Staff screens say **ATG**. That is the approved staff term and the name on every staff tool
    and runbook.
  - Public pages say **LAX Auctions**.
  - A staff link that opens the public auction says "Open on LAX Auctions", because that is what
    the person will see when it opens.

## 5. Labels, tones and shapes (A5)

Every badge is the kit `StatusBadge`. The shape is set explicitly in the sale status map
(`staff-kit-status.ts`), because a neutral badge draws a ring by default, and Ended and Cancelled
must not look like Draft.

| Situation | Badge | Tone and shape | Bucket | Meta line extra |
|---|---|---|---|---|
| LAX draft | Draft | Neutral, ring | Draft | |
| LAX scheduled | Upcoming | Info, dot | Upcoming | |
| LAX live | Live | Live (neutral with the red live dot, pulsing) | Live | `Room paused` when its room is paused |
| LAX ended | Ended | Neutral, check | Ended | |
| LAX cancelled | Cancelled | Neutral, alert (B10) | Cancelled | |
| ATG published, start in the future | Upcoming | Info, dot | Upcoming | `On ATG · 265 lots` |
| ATG published, open | Live | Live | Live | `On ATG · 265 lots` |
| ATG published, first lot's end time passed, lots still open | Closing | Live | Live | `On ATG · 120 of 265 lots ended` |
| ATG reports every lot ended, auction not closed | Bidding closed | Warning, dot | Live | `On ATG · close it on ATG` |
| ATG-owned, no lots sent, end time passed | Bidding closed | Warning, dot | Live | `On ATG · no lots sent` |
| ATG auction closed with sales | Ended | Neutral, check | Ended | `On ATG · 212 of 265 sold · settle by hand` (muted) |
| ATG-owned, last check over 60 minutes ago | Not confirmed | Warning, alert | Last known phase | `Live when last checked Sun 13 Dec, 17:02 GMT` |
| ATG no longer shows the auction as published, or no longer has it | Changed on ATG | Warning, alert | Last known phase | `Not published on ATG · last checked Sun 13 Dec, 18:58 GMT` or `Not found on ATG · last checked …` |
| ATG sync is off in this environment | (phase badge) | | Phase | `On ATG · ATG sync is off here` |
| Last ATG push or poll left an error | (state unchanged) | | Phase | `ATG sync error` in danger text |

- **Why these shapes.** Ring is "not started", dot is "in progress", the live dot is "happening
  now", check is "done" and alert is "needs attention or stopped". Bidding closed is a dot
  because it is still in progress: one step is left. Not confirmed and Changed on ATG use the
  alert because staff must look. Cancelled uses the alert in the neutral tone: stopped, not
  failed. The kit has no struck-through ring, and adding one for a single badge is not worth a
  new kit shape.
- **Why Bidding closed is a warning.** Staff have one thing left to do: press **Close on ATG**,
  which locks the results and starts manual settlement.
- **When Changed on ATG applies.** Only while LAX has the auction as published
  (`remote_status = published`), never after LAX has closed it (section 6a).
- **Which overlay wins.** Changed on ATG wins over Not confirmed: when the auction read shows a
  change, that is the fact staff need, whatever the age of the lot data.
- **Settlement words.** LAX cannot know whether an ATG sale has been settled, so the meta line
  states the task ("settle by hand") in muted text, not a warning. Settlement tracking for ATG
  sales is a later piece of work (decided question 3).

## 6. Unknown or stale ATG state (A6)

### What the sync records (from `docs/integrations/atg.md` and `apps/worker/src/integrations/atg/`)

- **The tick.** `atg.tick` runs every `ATG_POLL_INTERVAL_MS`: 2 minutes by default, allowed range
  30 seconds to 4 minutes.
  - For pushed, unpublished auctions it reads `GetAuctionById` to record approval and to notice an
    auction published directly in ATG's Toolbox.
  - For published auctions and auctions closed in the last 7 days it polls lots and results
    (`pollSale`: `getLots` and `getSaleResults`). It does not read the auction itself.
- **Stored times.**
  - `atg_auction_link.last_polled_at` is when lots and results were last read.
  - `last_synced_at` is when the last push started.
  - `last_error` holds the last error; a failed poll writes "Poll failed: …".
  - `published_at`, `closed_at` and `atg_approved_at` record the steps.
  - Each lot has its own `atg_lot_link.last_polled_at`.
- **No poll-only job.** The worker has `pollSale`, but the admin route only accepts `push`,
  `publish` and `close` (`apps/api/src/routes/admin/atg.routes.ts`).

### The poll also reads the auction

`pollSale` calls `getAuction` next to `getLots` and `getSaleResults`. The three reads are
independent: a failed auction read never drops lot results, and a failed lot read never drops the
auction read. What the auction read returns is stored in typed columns (section 12):

- `remote_checked_at`: when ATG last answered the auction read, including a "not found" answer.
  It is the date shown as "last checked" for Changed on ATG.
- `remote_published` and `remote_approved`: `IsPublished` and `IsApproved` as ATG reported them.
- `remote_status_code`: ATG's `AuctionStatusCode`, stored as given. Its meanings are not
  documented yet (`docs/integrations/atg.md`, question 4), so it is shown on the ATG tab and
  decides nothing until they are.
- `remote_missing_at`: set when ATG answers that it does not know the auction (`getAuction`
  returns null on 404); cleared when ATG has it again. The lots and results are still read, and
  their own errors surface as usual. The first time an auction is seen missing it is reported
  through the worker's error path.

All are null on existing rows and until the first read. Null means "not read yet" and never
raises a warning.

### Thresholds

These are named constants in the domain module. Age is measured from the later of `published_at`
and `last_polled_at`, so a just-published auction reads fresh until its first poll.

| Freshness | Rule | What staff see |
|---|---|---|
| Fresh | Checked within 10 minutes (five default intervals, more than twice the longest allowed) | The phase badge, nothing more |
| Late | 10 to 60 minutes | The phase badge. Meta line adds "Last checked Sun 13 Dec, 18:37 GMT" in warning text. |
| Stale | Over 60 minutes | Badge **Not confirmed**. Meta line: "{last known phase} when last checked {date}", for example "Live when last checked Sun 13 Dec, 17:02 GMT". The phase word is the phase at the time of that check. |

- **The bucket does not move.** A late or stale sale stays in the tab and card of its phase,
  evaluated now from the stored facts (section 1). Freshness changes only the badge and the meta
  line.
- **Dates.** Every date staff see is absolute, in the house style ("Sun 13 Dec, 18:37 GMT").
  A relative time ("25 min ago") may appear in the date's tooltip only.
- **When sync is off.** When the ATG integration is disabled in an environment
  (`AtgIntegrationStatus.enabled` is false), nothing is polled. The rule takes this as the fact
  `atgSyncEnabled`; freshness is `sync_off`, it is not judged, and the meta line reads "ATG sync is
  off here". This is what the test environment shows.
- **Outside the polling window.** Thresholds apply only while ATG is polled: published auctions,
  and auctions closed in the last 7 days. An auction closed more than 7 days ago is final, and an
  old `last_polled_at` is normal for it.
- **Check ATG now.** This is a new job, `atg.poll-sale`, which runs the existing `pollSale` (now
  with the auction read) for one sale. It is reached through a new `poll` action on the same
  route and uses the same job-id de-duplication.
  - The confirmation toast reads "Checking ATG. The state updates in a minute or two."
  - It appears in the row menu, on the ATG card on the Overview, and on the ATG tab.
  - It is offered only when ATG sync is on, and only to staff with `auction.manage` (A14).

## 6a. Changes made on ATG (A13)

ATG staff can change an auction in their own tools. Today LAX records ATG's side only when ATG
publishes an auction LAX pushed (the approval check). After that, the poll reads lots and results
only, so the scenarios below never reached LAX. With the auction read, each one has a defined
result.

| On ATG's side | What LAX reads | Badge and meta line | Bucket | What staff do |
|---|---|---|---|---|
| Unpublished or withdrawn | `IsPublished` false while LAX has the auction as published | **Changed on ATG**. Row: "Not published on ATG · last checked Sun 13 Dec, 18:58 GMT". ATG card: "ATG no longer shows this auction as published." | Last known phase | Attention item "1 ATG sale has changed on ATG", action "Open ATG sync". If ATG publishes it again, the next poll clears the state. If it stays withdrawn, staff close it with **Close on ATG**; the result ATG gives is shown on the ATG tab. |
| Deleted (ATG answers not found) | `getAuction` returns null; `remote_missing_at` is set | **Changed on ATG**. Row: "Not found on ATG · last checked Sun 13 Dec, 18:58 GMT". ATG card: "ATG no longer has this auction." | Last known phase | Same attention item. **Close on ATG** records the auction as closed in LAX when ATG answers that it does not know it: the close job treats not found as already closed. With nothing sold the sale is then free and can be sold on lax.bid (A15). With lots sold it reads Ended. |
| Closed early | Lots end and are reported as ended | Closing, then Bidding closed, as for any auction | Live | **Close on ATG** as usual. |
| Dates changed | The auction's dates as ATG holds them (see below) | Phase from LAX's times. Meta line adds "ATG dates differ" in warning text while they differ | Phase | Staff compare the dates on the ATG tab and change them in LAX or on ATG. LAX never rewrites a published ATG auction's dates automatically. |
| A lot withdrawn or deleted | `getLots` no longer returns the lot | No change to the sale badge. The lot shows on the ATG tab as missing, as today | Phase | As today on the ATG tab. |

- **When it applies.** Both triggers (not published, not found) apply only while
  `remote_status` is `published`. An auction LAX has closed is still polled for 7 days, and
  ATG's answers about it never raise Changed on ATG. A table test covers a closed auction.
- **Ownership does not change by itself.** While `remote_status` is `published`, the sale stays
  ATG-owned, so LAX keeps refusing publish, cancel and delete. LAX never decides on its own that
  an auction it pushed is gone: staff confirm with ATG and act. This keeps the one-platform rule
  safe against a wrong or partial answer from ATG.
- **Dates.** LAX never rewrites a published ATG auction's dates automatically. The poll stores
  the start and end ATG holds (`remote_starts_at`, `remote_ends_at`), and a later screen shows
  staff when they differ from LAX's by more than one minute (compared as instants, so a format or
  zone never counts), as an attention item. Changing a published auction's dates may need ATG's
  approval again, and ATG's own values can move (the first lot end moves as lots extend), so
  nothing is written to ATG for a difference.
  - The stored values are read strictly: only the WCF form and ISO with a zone are accepted, and
    anything before 1970 (the .NET minimum date) is stored as empty. The field is chosen by the
    auction's type (`TimedStart`, `TimedFirstLotEnds` for timed; the earliest start and latest end
    in `SaleDates` for live).
  - The worker logs the raw date fields ATG sent, once per change, so the wire format can be
    confirmed against ATG.
  - Until the response is confirmed to carry the dates, the columns stay empty and no difference is
    shown.
  - A published auction's `IsPublished` is expected to stay true while lots close and after every
    lot has ended. If it does not, the "not published" trigger also requires that lots are still
    open, so a normal finish never reads Changed on ATG.
- **Status codes.** `remote_status_code` is shown on the ATG tab only. Once ATG documents the
  codes, a cancelled or closed code can join the "Changed on ATG" rule without a schema change.

## 7. Actions (A7, A14)

### Row menu for an ATG-owned sale

| Item | Today | After |
|---|---|---|
| Open sale page | Shown | Removed: the row is the link (B14) |
| Open lots | Shown | Shown |
| View on site | Shown | Renamed "View on lax.bid" |
| Open on LAX Auctions | Not shown | Shown when staff have entered the auction's LAX Auctions link |
| Open ATG sync | Not shown | Shown (the sale's ATG tab) |
| Check ATG now | Not shown | Shown when ATG sync is on (A6) |
| Close on ATG | Not shown | Shown when the state is Bidding closed or Changed on ATG. Opens the ATG tab's existing confirm. |
| Edit sale | Shown | Shown. The form already shows the ATG notice and the fixed time zone. Edits reach ATG on the next tick. |
| Continue setup | Shown (wrong: setup leads to publishing on lax.bid) | Hidden |
| Publish sale | Disabled: "This sale is selling on ATG, so it is managed there" | Disabled, under one note |
| Cancel sale… | Disabled, same text | Disabled, under one note |
| Delete sale… | Disabled, same text | Disabled, under one note |

- **One note, not three.** The three disabled lifecycle items sit in one group under a single
  muted note that gives the reason for the sale's state (the list below). Each
  disabled item points to the note with `aria-describedby`, so a screen reader still hears the
  reason on each item. This is a small kit change: `OverflowMenu` today shows a `disabledReason`
  per item, and gains an optional note for a group of disabled items.
- **One text for menu and server.** Today the menu and the server word the same refusal
  differently: the menu reads "This sale is selling on ATG, so it is managed there", and the
  server's `saleOnAtgError` (`apps/api/src/services/sale-channel-guards.ts`) reads "This sale is
  live on ATG. Close the ATG auction before you …". The text moves to `@auction/types` and both
  use it, one sentence per state:
  - Upcoming: "This sale is published on ATG. Close the ATG auction first."
  - Live or Closing: "Bidding is open on ATG. Close the ATG auction first."
  - Bidding closed: "Bidding has finished on ATG. Close the ATG auction first."
  - Changed on ATG: "ATG no longer shows this auction as published. Check it on ATG, then close
    it here." (or "ATG no longer has this auction." for not found)
  - Ended: "Lots in this sale sold on ATG, so it stays as it is. Settle it by hand."
- **Phone.** The menu is the same kit row menu: the `…` at the right of each stacked row opens
  it, with the same groups and the same note. While rows are selected, the bulk bar takes over,
  as the kit already does.

### Bulk actions

Bulk actions follow B13: the bulk bar names each action with its reach before running, for
example "Publish 2 of 3". The confirm names the skipped sales and why ("1 runs on ATG"). ATG
sales stay selectable, so the selection always matches what staff ticked.

### Who sees what (A14)

The ATG admin routes (`/integrations/atg/*`) check `auction.manage`
(`apps/api/src/routes/admin/atg.routes.ts`). The web's `SALES_ACCESS` also lets
`platform.admin.full` through, so the ATG actions are gated on the same `auction.manage` check the
route uses, never on `SALES_ACCESS`. Nobody sees a control that the server would refuse.

| What | Read-only staff (`admin.read`) and others who can open the Sales list | Staff with `auction.manage` |
|---|---|---|
| State badge, meta line, Ends wording | Shown | Shown |
| Open on LAX Auctions (public link) | Shown | Shown |
| ATG card on the sale Overview (facts and last check) | Shown, without buttons | Shown, with buttons |
| Check ATG now, Open ATG sync, Close on ATG | Hidden | Shown |
| ATG attention items (list, dashboard, inbox) | Hidden | Shown |
| Publish, Cancel, Delete (disabled, with the note) | Hidden, as for any sale they cannot change | Shown disabled |

Hidden means left out of the menu or the page, not shown disabled. Row-menu items use the kit's
existing `requires` field on `OverflowAction` ("left out for people who may never take it"), set
to `auction.manage`.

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
| ATG push, publish, close and the new poll | `auction.manage` only | `requireAuctionManage` on `/integrations/atg/*` |

No server gap was found. PR 5 adds one test file that exercises every row above against an
ATG-owned fixture, so a later refactor cannot remove a guard unnoticed.

## 8. Cards (A8)

| Card | Today | After |
|---|---|---|
| Live | LAX `active` | Live bucket: LAX live, plus ATG live, closing and bidding closed. Hint "1 on ATG" when there is one. Links to the Live tab. |
| Upcoming | LAX `scheduled` | Upcoming bucket: LAX scheduled, plus ATG upcoming. Hint as above. Links to the Upcoming tab. |
| Drafts | Every `draft`, ATG included | Draft bucket, the same as the Drafts tab: every draft ATG does not own, including sales linked to ATG that are not published there. ATG-owned sales are never in it. Hint "2 need setup" counts only drafts that need setup, so linked drafts and an ATG auction that ended unsold are counted as drafts but not in the hint (A15). Links to the Drafts tab. |
| Hammer, last 12 months | Sum of sold LAX lots, all time, test sales included | Sold LAX lots, plus sold ATG lots of closed ATG auctions (`atg_lot_link.hammer_price` where sold). Test sales and private-test auctions are left out. Hint "incl. £18,400.00 on ATG". |

- **Period.** The period sits on each card's label: "Hammer, last 12 months". The kit's
  `MetricStrip` caption then reads "Now" for the whole strip, which is true of the three counts
  and does not repeat the hammer period. For ATG sales the 12 months are measured by
  `atg_auction_link.closed_at`; for LAX sales by the lot's end, as today.
- **Money format.** The kit formats money in full, with pence (`formatStaffMoney`, tested as
  "£62,500.00" in `sales-staff-list.vm.test.ts`). The card keeps that format.
- **Where ATG hammer comes from.** The poll stores each ATG lot's `sold`, `hammer_price` and
  status in `atg_lot_link`, and the results in `atg_auction_link.results_snapshot`.
- **Why only after close.** These figures are final only after **Close on ATG**. The public site
  uses the same rule: no results until closed.
- **What stays outside LAX.** ATG hammer is not written to LAX lots, invoices or payouts. Finance
  settles ATG winners by hand. The card can total ATG hammer, but finance reports stay LAX-only.
- **Hints need a small kit change.** The kit's `MetricCellItem.hint` exists for record pages. The
  list `MetricStrip` will accept it too.

## 9. Tabs, counts and attention (A9)

- **Tab buckets.** Tabs use the SQL twin's buckets. With the B1 tab set:
  - an ATG upcoming sale goes to **Upcoming**;
  - an ATG live, closing or bidding-closed sale goes to **Live**;
  - an ATG ended sale goes to **Ended**, with settlement "By hand (ATG)".

  Until B1 lands, an ATG ended sale goes to today's **Closed** tab and never to **Settled**.
- **Why never Settled.** Settlement is LAX's own test: every sold LAX lot has a captured payment.
  An ATG sale has no LAX winners, so that test would call it "settled" at once, which is false.
  On the row, an ended ATG sale's meta line says "On ATG · 212 of 265 sold · settle by hand", in
  muted text. B1's Settlement filter takes "By hand (ATG)" as a value.
- **Needs setup.** It leaves out sales that ATG owns or still holds (not sent, sending, waiting
  for approval, approved or published there): their catalogue is set up on ATG's side and checked
  by ATG's approval. An ATG auction that ended with nothing sold is left out too, until staff give
  the sale a start time later than the ATG close (`sale.start_time > atg_auction_link.closed_at`).
  That is the stored fact that shows staff are preparing it for lax.bid; other writes to the sale
  row, such as cover processing, do not count.
- **Dashboard and inbox, once.** On the dashboard the four items are rows of the work inbox, the
  place a person's work already waits. The separate "Sales on ATG" card shows them only where the
  inbox does not: when it is hidden from Customise or could not load. Rows the page builds from
  the counts have no due date (the Due cell shows a dash) and no `…` menu, since the row is the
  link.
- **Where the attention counts come from.** Attention items concern only linked sales, a small
  set. The API reads the ownership snapshot of sales whose ATG auction is published, or closed in
  the last 7 days, and applies the domain rule to each, freshness included. This is the one count
  that uses freshness, and it is computed in TypeScript, not in the SQL twin.
  - "Ready to close": the sale's phase is Bidding closed (every sent lot ended, or no lots sent
    and the end time passed), auction still published.
  - The fuller `atgCloseAdvice` result ("check": lots stalled or with a status LAX does not
    recognise) needs the per-lot sync view, so it stays on the sale page and the ATG tab.
- **Attention items.** They appear on the list, the dashboard and the inbox, only for staff with
  `auction.manage` (A14). Each uses the kit `AttentionStrip`: a warning icon, the count and the
  sentence, and the action; the whole row is the link, to the sale's ATG tab (or the filtered
  list when there are several).

| Item | Sentence (count 1) | Action |
|---|---|---|
| Ready to close | 1 sale has finished bidding on ATG | Close on ATG |
| Not confirmed | 1 ATG sale has not been checked for over an hour | Open ATG sync |
| Changed on ATG | 1 ATG sale has changed on ATG | Open ATG sync |
| No lots sent | 1 ATG sale has no lots | Open ATG sync |

- **Phone.** At 375 px the strip's action moves to its own line under the sentence, left-aligned
  with the text. This is a small `AttentionStrip` change (stack below `sm`), so a long sentence
  never wraps around the action.

## 10. Sorting and filtering (A10)

- **Sorting.** The sale's own `start_time` and `end_time` are the times LAX sends to ATG
  (`TimedStart`, `TimedFirstLotEnds` for Timed auctions; `SaleDates` for Live ones), so ATG sales
  sort with LAX sales by start or end and need no special case.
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
  - "Last checked Sun 13 Dec, 18:58 GMT", plus the sync error or the "Changed on ATG" sentence
    when there is one. The sync error and "close it on ATG" link to the ATG tab here, since
    they are plain text on the list.
  - Buttons, for staff with `auction.manage`: **Open on LAX Auctions** (secondary, external),
    **Open ATG sync**, **Check ATG now**, and **Close on ATG** when the state is Bidding closed or
    Changed on ATG. Other
    staff see the facts and the **Open on LAX Auctions** link only.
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
- **Overview numbers.** For a sale on ATG, the Overview leaves out "Bids by channel" and the
  registrations, bids, revenue, hammer and bidders numbers, and the Buyer's premium block:
  bidders register and bid on LAX Auctions and the premium is set on ATG, so LAX holds none of
  them and they would read as misleading zeros. Lots and estimate stay. The card does not repeat the page notice's sentence about where bidding happens.
- **Dates on ATG.** The card shows ATG's start and end when they differ from the sale's own. The
  end is compared only while the sale is upcoming or live: ATG moves the end as lots extend and
  close, which is not a difference. The start is always compared.

## 12. Data, API, performance and tests (A12)

### Migration

One additive migration on `atg_auction_link`, next in the chain when it lands (numbered at merge,
since main re-chains migrations), with its rollback file and a contract test in the pattern of
`migration-0234-contract.test.ts`:

```sql
ALTER TABLE "atg_auction_link"
  ADD COLUMN "remote_checked_at" timestamp with time zone,
  ADD COLUMN "remote_published" boolean,
  ADD COLUMN "remote_approved" boolean,
  ADD COLUMN "remote_status_code" integer,
  ADD COLUMN "remote_missing_at" timestamp with time zone,
  -- Only if the private-test read confirms GetAuctionById returns the auction's dates (6a):
  ADD COLUMN "remote_starts_at" timestamp with time zone,
  ADD COLUMN "remote_ends_at" timestamp with time zone;
```

Rollback: `ALTER TABLE "atg_auction_link" DROP COLUMN …` for the same columns.

- **Safe on existing rows.** Every column is nullable with no default, so Postgres adds them as a
  catalogue change without rewriting the table or touching existing rows. Null means "not read
  yet", which the rule treats as no warning. No backfill: the next poll fills published
  auctions within one tick.
- **Grants.** The worker's table-level grant on `atg_auction_link` (`WORKER_FULL_TABLES` in
  `migrate-roles.ts`) covers new columns. The contract test probes that the worker role can write
  them and the API role can read them.
- **Drizzle.** The schema in `packages/db/src/schema/atg-sync.ts` gains the same columns, each
  with a one-line comment.

### Types, persistence, API and web

- **Types.**
  - `AtgSaleOwnershipSnapshot` gains `atgLastPolledAt`, `atgPublishedAt`, `atgClosedAt`, and the
    auction read (`atgRemoteCheckedAt`, `atgRemotePublished`, `atgRemoteMissingAt`). It already
    has `atgEndedLotCount`.
  - The staff `Sale` fields gain the same, plus `atgEndedLotCount`.
  - Linked sales that ATG does not own gain `atgRemoteStatus`, `atgLinked`, `atgApprovedAt` and
    `atgHasSyncError`.
  - `atgHasSyncError` and the auction read reach staff reads only, never the public payload.
- **Persistence.**
  - `ownershipRows` (`drizzle-atg-link.reader.ts`) also selects `last_polled_at`, `published_at`,
    `closed_at` and the new columns.
  - New: `saleStaffStateSql`, a `staffState` and `sellsOn` filter on `listWhere` and
    `countMatching`, and `sumClosedAtgHammer(since)`.
  - New sort keys `startDesc` and `endAsc`, next to the existing `createdDesc`, `startAsc` and
    `endDesc`.
- **Worker.**
  - `pollSale` adds `getAuction`, stores the read, and notes a missing auction while still
    reading its lots and results (section 6).
  - Stored dates are for display only; nothing is pushed to ATG for a difference (section 6a).
  - `closeSale` treats "not found" from ATG as already closed only when an earlier poll already
    found the auction missing.
  - New `atg.poll-sale` job.
- **API.**
  - A staff variant of `withSellingPlatforms` also tags linked sales that ATG does not own.
  - The summary service counts by bucket.
  - New `poll` action on `/integrations/atg/sales/:id/:action`.
  - The ATG attention counts (section 9).
- **Web.**
  - `toAdminSaleBoardRow` keeps the ATG facts.
  - The separate `getAtgSaleSellingSummaries` call and its `canManageSales` gate go, so read-only
    staff see the state too.
  - Status mapping goes through `staffStatus("saleState", state)`, with the shapes of section 5.
  - Actions and attention items are gated on `auction.manage` (A14).
- **Performance.**
  - The list already pays for one batched ownership read (two queries per page).
  - Counts add an `exists` on `atg_auction_link` keyed by its primary key, plus a grouped count
    on `atg_lot_link` by `sale_id`, only for linked sales.
  - The poll adds one `GetAuctionById` read per polled auction per tick.
  - No new query runs per row.
- **Tests.**
  - Domain table tests: every phase and overlay, including:
    - the start and end boundaries, and the 10 and 60 minute marks;
    - 0 lots sent, before and after the end time;
    - `pending` without and with an error, `created` without and with approval, closed unsold;
    - sync off (no freshness judged);
    - not confirmed and changed on ATG keep the bucket of the last known phase, including a stale
      sale whose end time passes;
    - "changed on ATG" wins over "not confirmed";
    - "changed on ATG" never applies to an auction LAX has closed.
  - SQL parity integration test (section 1).
  - Worker tests: the auction read stored; a failed auction read keeps lot results; a missing
    auction is noted once, reported the first time, and its lots and results are still read; ATG's
    dates differing from LAX's never cause an `UpdateAuction`; dates without a zone and dates
    before 1970 are stored as empty; an empty answer to the auction read is an error, only a 404
    means missing; close on a first not-found answer is an error and on a later one counts as closed.
  - Migration contract test.
  - API read-model tests, and role tests for A14.
  - Web view-model tests.
  - Guard tests (section 7).
  - Screenshot review of the list and sale page with an ATG fixture at 1440 and 375 px, light and
    dark.
- **Test environment.** The test environment has no ATG credentials by design, so PR 3 adds a
  seed fixture: one sale linked to a made-up private-test auction, with `last_polled_at` set at
  seed time. It is never public, because private-test auctions are hidden. With sync off on test,
  its meta line reads "ATG sync is off here" (section 6), so the fixture never turns "Not
  confirmed".

### PR breakdown (Part A)

| PR | Scope | Depends on |
|---|---|---|
| 1 | Domain: `atgSalePhaseOf`, `saleStaffState` with buckets and overlays, freshness constants, one `saleNeedsSetup`. Public `atgSalePhase` delegates. Table tests as above. No visible change. | – |
| 2 | Migration and poll: private-test read of `GetAuctionById` at each step, the additive migration with rollback and contract test, `getAuction` in `pollSale`, missing-auction handling, the stored dates (display only, never pushed), close treats not found as closed after an earlier missing poll | – |
| 3 | Read model and rows: staff ATG facts, last check times and auction read; list status cell, shapes, meta line and Ends wording; sale header; read-only staff included; seed fixture | 1, 2 |
| 4 | Counts: SQL twin plus parity test; cards (hammer included, period on the card); tabs; needs setup and nav count from SQL | 1 |
| 5 | Actions: row menu with one note, shared refusal text, `auction.manage` gating, bulk reach (B13 pattern), guard test file; `atg.poll-sale` job and `poll` route action | 3 |
| 6 | Sale page ATG card, tab empty states, the four attention items on list, dashboard and inbox, `AttentionStrip` phone layout | 3, 4, 5 |
| 7 | Lots list rows and lot cards for ATG lots | 1, 4 |
| 8 | Exports `state` and `sells_on` columns; search hint; dashboard readiness | 3 |

PRs 1 and 2 can run in parallel. After PR 1, PR 4 can start; PR 3 waits for both. PRs 5 and 7
can then run in parallel.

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
| B3 | **Dates.** Dates show no year. | Checked, no change needed. `formatDayMonth` (`packages/datetime/src/date-style.ts`) adds the year to any date outside the current year. A date this year reads "Sun 13 Dec, 19:00 GMT"; the same date viewed in 2027 reads "Sun 13 Dec 2026, 19:00 GMT". All the dates in the screenshot are in 2026. | – |
| B4 | **Status cell.** The badge and the ATG chip stack in a 132 px cell, so the row is taller than 44 px (TBL-1). | One state badge, plus "Test" when it applies. "On ATG" moves to the meta line (A4). The cell is 148 px wide so "Bidding closed" and "Changed on ATG" fit on one line. | S |
| B5 | **Blank thumbnails.** These are not the kit's "no picture" tile, which is a dashed box with an icon. They are most likely cover URLs that fail to load, or images that are almost white. `CellThumbnail` has no error fallback, so a failed image shows as an empty sunken square. The cause is to confirm on production. | `CellThumbnail` falls back to its own existing "no picture" tile when the image fails to load. This is kit-internal and the tile's look is unchanged. Separately, check those sales' cover URLs on production. | S |
| B7 | **Attention banner.** "1 draft sale needs setting up" does not say what is missing. "Finish setup" opens a filtered list even when there is only one sale. | Use "1 draft sale has no lots yet" or "has no venue" when only one reason applies. Otherwise use "2 draft sales need setup". With one sale, the action links to that sale's setup. The ATG items from A9 go in the same strip. | S |
| B8 | **Tab counts.** Tabs show counts only above zero (`applySalesLensBadges`), so Upcoming and Live look unknown rather than empty. | Every tab shows its count. Zero is muted, matching TBL-0 ("the same Count everywhere"). | S |
| B10 | **Cancelled badge.** "Cancelled" is red with the alert shape, while red is reserved for failures (CRF-7) and the kit already treats publishing-cancelled as neutral. | Neutral tone, alert shape, so it differs from Draft (neutral ring) by its cue as well as its word. Applies in `staff-kit-status.ts` (sale family only). | S |
| B12 | **Lot count shown twice.** The Lots column and the meta line ("Online · 4 lots") both show the count. | From `lg` up, where the Lots column shows, the meta line drops the count: "Online", "On ATG". Below `lg` the column hides and the meta line keeps it. | S |
| B14 | **Row menu.** "Open sale page" repeats the row click. Navigation and lifecycle actions are mixed in one run. | Remove "Open sale page": the approved row-click rules (R1, R3) already make the row a real link to the page, and cmd-click opens a new tab. Group with separators: go to (Open lots, View on lax.bid, ATG links), work (Edit sale, Continue setup), lifecycle (Publish, Cancel, Delete). | S |
| B19 | **Filter and Display.** The Filter sheet offers only "How it is sold" with Online and Onsite, while sales can also be Hybrid. Its description ("The time window is set by the tabs above the list") explains a limit rather than a filter. Display holds columns, rows and page size, and hides "Added" by default, which is also the default sort column (B2). | Add Hybrid. Department, Sells on and Settlement join the sheet (B11, A10, B1). Display keeps its kit contents. Once B2 lands, the default sort is a visible column. | S |
| B20 | **Loading and error states.** On a failed load the list shows the raw `error.message` from the fetch (for example "Failed to load sales: 500"). Loading reuses the kit skeleton, which is right. The cards fall back to zeros when the summary fails (`EMPTY_ADMIN_SALES_LIST_SUMMARY`), so a failure reads as "Live 0". | Error: "We couldn't load the sales. Try again." with Retry, and the technical detail only in logs. Cards: show the kit "—" with `emptyText` "Couldn't load" instead of zeros. | S |
| B15 | **Sidebar focus ring.** The heavy ring on "Sales" is the kit focus ring (2 px, `:focus-visible` only, via `staff-focus`), not a stuck style. A mouse click alone does not normally show `:focus-visible`, so the screenshot most likely followed keyboard or command-palette use, after which focus stays on the sidebar link across client navigation. The shell already has a focus target (`<main id="main-content" tabIndex={-1}>` in `staff-shell.tsx`) but does not move focus to it on a route change. The cause is to confirm on test. | After a route change, the shell moves focus to `#main-content` (or the page heading), so screen-reader users land on the new page and the ring shows only while someone is moving through the sidebar. Kit change in `staff-shell.tsx`, with an a11y test. | S |

### Needs design

| # | What is wrong now | Proposed change | Effort |
|---|---|---|---|
| B1 | **Vocabulary.** Badges and tabs use two vocabularies. Badges say Draft, Scheduled, Live, Ended and Cancelled. Tabs say Upcoming, Live, Closed, Settled and Needs setup. There is no Drafts or Cancelled tab, so the tab counts do not add up to All (16 versus 2 + 7 + 1). | One vocabulary for the lifecycle: Draft, Upcoming, Live, Ended and Cancelled, with Closing and Bidding closed inside Live. Tabs: All, Drafts, Upcoming, Live, Ended, Cancelled. Settlement becomes its own column and filter for ended sales ("To settle", "Settled", "By hand (ATG)"). "Needs setup" becomes a chip filter inside Drafts, reached from the banner. Alternative: keep today's tabs and rename "Closed" to "To settle", with badges reading "Upcoming" for scheduled. | M |
| B6 | **Hammer total.** The card has no period: the strip says "All sales", so it mixes counts of now with an all-time sum. It includes test sales and leaves out ATG. | The strip caption reads "Now"; the hammer card's own label reads "Hammer, last 12 months" (`sumEndedLotHammer` already filters by year, and it extends to a rolling window). Test sales are left out. ATG is included as in A8. Each card links to the tab behind it. | M |
| B9 | **Search.** Search covers the title only (`ilike` on `sale.title`), with the placeholder "Search by sale title". | Also search the ATG auction id and ATG catalogue id, and the department name. The placeholder becomes "Search title, department or ATG id". | M |
| B11 | **Departments hidden.** Bid sells art, watches, jewellery, cars and more, yet a row never says which department a sale belongs to, and the Filter sheet cannot filter by it. The repository already supports `categoryIds`. | Department leads the meta line ("Watches · Online", "Fine art · On ATG"). The Filter sheet gets Department (multi-select). Saved views per department follow the kit's saved views. | M |
| B13 | **Bulk select.** Every row can be selected, but bulk publish, cancel and delete apply only to some states. Staff learn which rows were skipped only after the run. | The bulk bar names the actions with their reach before running: "Publish 2 of 3", with the skipped reason on hover and in the confirm. ATG and ended sales are counted as skipped. This is the one bulk pattern; A7 uses it. | M |
| B16 | **Phone layout.** At 375 px the cards, tabs, toolbar and stacked rows need a layout of their own. | Drawn in the mockups at 375 px (light and dark), on the kit's stacked rows: checkbox strip, thumbnail, title with the badge on its right, the meta line (department, where it runs, lots), a note line, the date line, and the `…` menu at the right of each row. Two small kit changes: the stacked title wraps to two lines before it is cut, and the state notes (Room paused, Close it on ATG, Settle by hand, last checked, changed on ATG) use the stacked row's `detail` slot, which wraps, so no note is ever cut. Cards in a 2 × 2 grid. Tabs give way into the kit's "More". Search takes the full width, with Filter and Display sharing the row below. Header actions (Export, New sale) below the title, at full width. The attention action sits on its own line (section 9). Every state has a phone row. PR 3 checks the build against these captures. | M |
| B17 | **Empty states.** There is one empty state for the whole list ("No sales yet"), and a generic no-results message for empty tabs. | Each tab gets its own words. Live: "No sale is live right now." with the next start date when there is one. Upcoming: "Nothing scheduled yet." with **New sale**. Drafts: "No drafts." Ended: "No sale has ended yet." Cancelled: "No cancelled sales." | S |
| B18 | **Different from Lots.** The Lots list uses saved views ("Drafts missing photos") and other state names, unlike Sales. | Once B1 lands, Lots uses the same lifecycle words for its lots (Draft, Upcoming, Live, Ended, Withdrawn) and the same tab-count behaviour (B8). | M |

### Part B PRs

| PR | Items | Depends on |
|---|---|---|
| B-a | Quick wins B2, B4, B7, B8, B10, B12, B14, B19, B20 (Sales list), with screenshots | Part A PR 3 (status cell) |
| B-b | Kit: B5 thumbnail fallback, B15 route focus | – |
| B-c | B1 vocabulary and tabs, plus B17 empty states. B1 is not fully done: the tabs and the Settlement filter are in, but the Settlement column is left for later because rows carry no settlement value yet | Part A PR 4 |
| B-d | B6 cards period, B9 search, B11 departments (B13 bulk reach ships in Part A PR 5) | B-c |
| B-e | B16 phone layout as drawn, B18 Lots alignment | B-c |

## Decided questions

Each is decided as follows.

1. **Production timing.** Build on main. A minimal release port of PR 3's status cell and the
   Drafts card exclusion is made only on an explicit go before 13 Dec, and anything ported to
   `release` also lands on main.
2. **ATG hammer in the Hammer card.** Included once the ATG auction is closed, with the hint
   "incl. £X on ATG". The 12-month window for ATG sales is measured by ATG's close
   (`atg_auction_link.closed_at`).
3. **Marking an ATG sale settled in LAX.** Not now. The row says "settle by hand" in muted text,
   and settlement tracking for ATG sales is revisited with the Zoho Books work.
4. **Freshness thresholds.** 10 minutes (late) and 60 minutes (not confirmed). Freshness never
   changes a sale's bucket (A6).
5. **The tab set in B1.** All, Drafts, Upcoming, Live, Ended, Cancelled, with settlement as a
   filter.
6. **The Hammer card period.** Last 12 months. The financial year (April to March) belongs in
   finance reports.
7. **Test sales and private-test ATG auctions in the cards.** Left out of every card. They stay
   in the list with the "Test" badge.
8. **An ATG auction that ended with nothing sold.** Keep the Draft badge, leave it out of "Needs
   setup" and the Drafts card's hint until staff give it a start time after the ATG close, and
   say on the meta line that it can be sold on lax.bid (A15).
