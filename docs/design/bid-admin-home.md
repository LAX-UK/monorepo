# Bid admin home

Status: approved on 21 Dec 2026. This is the build spec for the new Bid admin home and the Works screen.

## Decisions

### H1. Move today's Home to a new screen, Works, unchanged

Route /admin/works renders the same dashboard component with the same data, actions and Customise. Only the title, description and tab name change. The work inbox is good at what it does; it just shouldn't be the first thing everyone sees.

### H2. Put Works in the top block of the menu: Home · Works · Inbox

Works is a daily queue like Inbox. This changes the staff standard's rule that the top block holds only Overview and Inbox; the standard is updated in the same PR.

### H3. The Works menu count shows tasks assigned to you

Neutral count; red only when one of yours is overdue. A count of all urgent items (50 today) would always be red and stop meaning anything.

### H4. Call it Home everywhere

One name in the menu, the browser tab, the command palette and the error page ("Back to Home"), in place of Dashboard, Overview and Good day.

### H5. Old links redirect to Works

/admin?item=, ?area= and ?assignment= links (bookmarks, links staff have shared) redirect to /admin/works with the same query, so an item opens in its panel as before. /admin?impersonation_end_warning stays on Home.

### H6. Order: live strip, KPIs, charts, then the work

Live now (only while live), Performance, charts, Needs you beside Assigned to you, Today, Sales. The numbers come first; the work is one screen down on desktop and Needs you keeps its menu badges, so nothing urgent is hidden. The clerk's order puts Today straight after the KPIs. No Customise on Home; it stays on Works. Blocks sit 24px apart and 16px inside; cards size to their content and never stretch to match a neighbour; long lists cap their rows and end in "View all".

### H7. A Live now strip only while a sale is live

Up to three rows, busiest first. Open console for people with saleroom access; everyone else gets one quiet line. Hammer so far only with finance access, and only once lots have closed. "First lot closes in 3h 28m", seconds in the final hour, "Lot 17 of 180 · closing now" while closing; a 2-second pulse that stops under reduced motion; the eyebrow shows the date only.

### H8. A Performance band of four KPIs per role

Each tile has the value, the change against the period before (arrow and words, so colour is never the only cue), a sparkline in ink and a link to the list behind it. Every tile must answer "who acts when this moves". Every KPI is declared in one registry with kind (flow over the period, or balance now, marked "now"), unit and whether a rise is good or bad. Fixed tile of four rows (label; value with sparkline; change; context), 112px tall, value 24/32 Montserrat 600 with tabular figures (20/28 on a phone). The change uses its own unit (%, pts, £, count, days); green when the move is good and red when it is bad, whichever way it points, with "better" or "worse" for screen readers; no amber chips. Sparklines 88×24 (56 wide on a phone), 1.5px ink, 2px end dot; running totals from zero with a soft fill, rates and balances fitted with 15% headroom and no fill.

The sparkline is never scaled down: it keeps its 88×24 (56×24 on a phone) size and is hidden whenever it does not fit beside the value (the value row is a single-line flex-wrap row that clips what wraps, so the decision follows the value's own width, not a fixed tile width), so the value is never squeezed; the change row always states the trend in words, so nothing is lost. A value that still cannot fit truncates with its exact amount in the title, never overflowing the card.

"Received" for days to decide is `item_submission.created_at` (when the draft was created), so days to decide includes drafting time. A decision dated before receipt is excluded from the count and the mean, never clamped; days to decide drops a backwards row from the count as well as the mean, while dispatched, delivered and cases closed keep it in their n and leave it out of the mean only.

| Role | First five seconds | KPI band | Charts | Needs you | Header action |
| --- | --- | --- | --- | --- | --- |
| Administrator | Live strip, then hammer and money | Hammer total · Sell-through · Unpaid over 7 days (now) · Payouts due (now) | Sales performance (hammer, running total) · Money pipeline (from buyers, to sellers) · Sell-through by department | Every area | New sale |
| Sales manager | Live strip, then sell-through and blockers | Hammer total · Sell-through · Bidders approved · Bids per lot | Sales performance (only with finance access) · Registrations and approvals · By department | Sale blockers, registrations, telephone bidders | New sale |
| Saleroom clerk | Live strip with Open console, tonight | Lots tonight · Bidders registered · Telephone lines · Absentee bids (no money; tonight only, so no period switch) | Where tonight's bidding is (bids per 15-minute slot) · Registrations for tonight | Telephone bidders, registrations, absentee bids | None (console is in the strip) |
| Specialist / Cataloguer | Their department's consignments and sell-through | Consignments received · Lots published · Sell-through · Days to decide (their department; no money) | Sell-through by sale · Consignments funnel | Missing photos, drafts past start, submissions, condition reports | New lot (only if they may create lots) |
| Client services | Client messages waiting | Messages answered · Reply time · Onboarding issues · Registrations approved | Registrations and approvals · Reply time by week | Inbox, onboarding issues, purchase problems | Open inbox |
| Finance | Failed payouts and cash | Collected · Unpaid over 7 days (now) · Payouts due (now) · Refunded | Cash in and out · Money pipeline · Unpaid invoices by age | Failed payouts, disputes, payments in review | Review payments |
| Fulfilment | Today's collections | To dispatch (now) · Collections today (now) · Delivered · Sale to delivered (no money) | Dispatch and collection by day (done, today, booked) · Waiting by age (no amounts) | Collections today, delivery prices, lots to fulfil | Open fulfilment |
| Compliance | Legal due dates | Source of funds open (now) · AML matches (now) · Data requests open (now) · Days to clear (no money) | Cases opened and closed · Open cases by age (no amounts) | Data requests, source of funds, AML | Review source of funds |
| Read-only | The house at a glance, View only | The Administrator's set; without finance access the money tiles become Sell-through · Lots sold · Bidders approved · Bids per lot | Same charts; money charts only with finance access | Everyone's queues, nothing to act on | None |

Sections come from permissions, not role names, so a person with two roles gets both sets. A section someone can never use is absent, not greyed. Money needs finance access.

People who don't run the room (Cataloguer, Specialist, Client services, Finance, Fulfilment, Compliance) see a live sale as one quiet line instead of the full strip.

### H9. One period switch for the band and the charts

7 days, 30 days (default), 90 days, By sale. Period and department are links kept in the URL (?period=30d&dept=watches) with aria-current, remembered per person, and change the page without moving it. 7 and 30 days are daily, 90 days weekly. By sale: flows compare the last closed sale with the previous one in its department and the caption names both; under All, the last closed sale against the one before in any department, department shown; balances stay "now". The money pipeline stays on the last 30 days under By sale and says so. The clerk's tonight-only band has no switch.

### H10. Money only with finance access

Amounts, hammer, cash and payout figures need finance.read (Administrator has it). Other roles get counts and rates instead; a money chart is absent for them, not blurred. Sales performance is a money chart, so a Sales manager sees it only with finance access; without it their row shows the remaining charts. Money is compact to three significant figures from £10,000 (£4.86m, £412k, £86.4k), in full below that, never with pence; the exact amount is in the tooltip, the table and the screen-reader label. Numbers are never cut off.

### H11. Sales performance chart

Hammer as a running total ("Hammer, running total") in ink, so the line ends exactly at the Hammer total tile and stops at today; the previous period as a dashed ghost in --lax-subtle, 1.5px, dash 4 3, lined up by day number; a department filter; three gridlines (0, mid, max) with 12px muted y labels in a 44px gutter; legend in the card header. Tooltip "Day 12 · Thu 3 Dec £2,104,500 · Tue 3 Nov £1,738,200 · ▲ 21% · Sales closed 3", flipped away from the data, 12px off a --lax-line-strong crosshair. Under By sale, columns for the last eight closed sales (max 24px wide, 4px top radius, latest in ink, others --lax-subtle, value label on the latest only).

### H12. Sell-through and bidding by department

One row per department with a sell-through bar, lots sold of offered and bids per lot. Departments are named, not colour-coded. Each row opens Lots filtered to that department and period. Grid: name 160px, bar minmax(0,1fr), % 48px, lots sold 112px, bids per lot 96px, gap 12px; the house average as a 1px tick with a legend entry; the change on each row; "No lots closed" in place of an empty bar; every department from one registry in one order; two-line rows at 640px and below.

### H13. Money pipeline

Two groups. From buyers: Invoiced, Paid, Unpaid. To sellers: Owed, Paid out, Due. One segmented bar per group with 2px gaps; amber only on the failed payouts (with a warning icon); every row is a 44px link with a chevron. Bar tracks are --lax-neutral-bg with an inset 1px --lax-line; any non-zero bar is at least 6px.

### H13a. ATG sales count in the results, not in the money

Sales run on ATG stay `draft` on LAX with no winner and no LAX invoice, so Home reads their results from `atg_lot_link` and `atg_auction_link` (`atg-home-results.sql.ts`) and adds them to hammer, lots sold, sell-through, sell-through by department, sales closed and the By sale views. A sale counts only when its ATG auction is `public_marketplace` (`private_test` auctions are left out, as in the Sales list summary) and is `closed` or past its `remote_ends_at`, since the poll never sets `closed` and staff may not press Close; its result date is `remote_ends_at`, else the latest lot end time, else `closed_at`. A lot or sale LAX already ended is read from LAX only, so nothing counts twice. Test and deleted sales are left out. ATG gives no LAX bids: bids per lot divide by the lots that have LAX bids, so an ATG-only result shows "—". The money pipeline and unpaid invoices stay LAX-invoice based; unpaid invoices leave out test sales.

### H14. Role charts, two or three per role

Finance: cash in and out, pipeline, unpaid invoices by age. Specialist: sell-through by sale and consignments funnel for their department. Clerk: where tonight's bidding is (bids so far on the lots closing in each 15 minutes) and registrations. Fulfilment: dispatch by day and waiting by age. Compliance: cases opened and closed, open cases by age. Ageing for Compliance and Fulfilment has no amount column. Column charts: past --lax-subtle, today ink, booked as a --lax-line outline; label the busiest only. Sales readiness stays in the Sales list as progress bars.

### H15. One chart style, added to the staff kit

Ink line with a dashed ghost; horizontal HTML bars; 12px axis text; tooltips on hover and keyboard focus; a table view on every chart (one row per point; toggle is a pressed button "Show as table" / "Show as chart"); states for loading, empty ("No trend yet"), error and no permission (absent). One tab stop per plot (role=group labelled with a one-sentence summary), arrow keys move the crosshair, Home/End jump, Esc closes, tooltip aria-live polite. Drawn on the server as SVG; one shared client island of at most 3 kB gzipped; no chart library. Built on the existing Sparkline (sparklinePoints) and Meter.

### H16. Needs you is the kit's AttentionList, counting the same things as the menu

Queues in your areas with count and oldest age, most urgent first, up to seven, then "All 50 in Works". Each row opens the list filtered to exactly that count, and every number equals its menu badge. A data request past its legal date carries a warning icon in its row and in the menu.

### H17. Urgency is earned

Red only when a legal or agreed deadline has passed (data request, dispute reply-by, failed payout). Amber past our own target. Everything else neutral. Menu counts use exactly the same tone as their Needs you row.

### H18. Assigned to you beside Needs you

Your most pressing Works items by due time (top three), with "All 8" to Works filtered to Mine. When nothing is assigned (and for Read-only) it is left out and Needs you takes the full width.

### H19. Today as one timeline

Full width on desktop (left to right with a now marker), vertical on a phone. Sales opening and closing, telephone lines, collections, legal and dispute due dates, in London time with GMT or BST. Up to five events in equal columns, then "3 more today"; past events muted, the next one in 600; red only for legal deadlines (labelled Legal); a sale start has the live dot and a Sale label.

### H20. Sales: live and coming up, by department

Up to five, live first, department on every row, the kit segmented control with counts for the department filter, publish progress and blockers, "On ATG" for ATG sales; each row opens the sale. Rows say "96 of 120 published"; the reasons sit in the blocker badge's tooltip; on a phone "In 3 days" stays on the date line; the filter fades at its edge when it scrolls.

### H21. One header action per role

New sale, New lot, Open inbox, Review payments, Open fulfilment, Review source of funds; none for the clerk or Read-only. As H22 says, the action follows permissions: New lot shows only to someone who may create lots, so a Specialist without that permission gets no header action.

### H22. Sections follow permissions through one registry

Each block, KPI and chart declares the capability it needs in one table; several roles give the union; a block someone can never use is absent.

### H23. Read-only sees the house, marked View only

Same layout with "View only", everyone's queues, no Assigned to you, no action; money follows H10.

### H24. Each block loads and fails on its own

Header first, then each block streams with its own skeleton and its own Try again. A failed KPI shows "—", never 0. Skeletons are the size of what they become (tiles 112px, plot 240/160px with base line and gridlines, 40px bar rows); an error replaces a block only when its first load fails, and keeps its height; an empty band says so once, in its caption.

### H25. Fresh without a refresh button

Live strip in real time; everything else refreshes on focus and every 60 seconds while visible; KPIs and charts every 5 minutes. "· updated 14:30" once figures are more than a minute old; a failed refresh keeps the figures with "Couldn't refresh · showing 14:25 · Try again"; while a new period loads, the old figures stay at 60% with aria-busy.

### H26. Phone: same order, made for the thumb

KPIs 2×2 at 104px with sparklines, period switch full width, charts stacked full width, Today vertical, 44px targets (department control 28px, 44px on coarse pointers). A fixed two-line readout above each plot shows the latest point and follows a tap or drag; bar rows become two lines; four x labels; the table button stays top right.

## Settled questions

- Keep the name "Works"; "Tasks" is the fallback.
- Administrator KPIs: Hammer total, Sell-through, Unpaid over 7 days, Payouts due.
- Hammer only, as auction houses report it; premium is in the money pipeline.
- Read-only does not see money (admin.read, not finance.read).
- Add an optional department to the staff record for specialists (PR 3); until then the filter starts at All and remembers each person's choice.
- Finance lands on Home; Finance overview stays one click away.
- Default period 30 days, last choice remembered.
- One compact-money rule everywhere, the live strip included (£213k; exact on hover and for screen readers).
- A rise is bad for Payouts due, Unpaid over 7 days, Refunded, To dispatch, open compliance cases and the days measures; good for everything else.

## Every heading, button and message

| Where | Copy |
| --- | --- |
| Menu | Home · Works · Inbox |
| Browser tab | Home · Bid admin / Works · Bid admin |
| Eyebrow | Monday 21 December |
| Greeting | Good morning, Alex / Good afternoon, Alex / Good evening, Alex (London time); "Home" when the name is unknown |
| Summary line | 3 overdue · 8 assigned to you · 1 sale live. Parts with nothing to say are left out; with none: "Nothing needs you right now." |
| Live strip | Live · First lot closes in 3h 28m · 18:00 GMT · 1,240 bids · 318 bidders · Open console · View sale. Final hour: First lot closes in 42m 18s. Closing: Lot 17 of 180 · closing now · 16 sold · Hammer so far £213k · 1,412 bids · 324 bidders |
| Quiet live line | Live · Modern and Contemporary Art is live · closing from 18:00 GMT · View sale |
| Performance band | Performance · Last 30 days against the previous 30 · balances as of now · one point a day · 7 days / 30 days / 90 days / By sale. Stale: "· updated 14:30". Failed refresh: "Couldn't refresh · showing 14:25 · Try again". Empty: "Figures appear after the first sale closes." |
| By sale caption | Last closed sale, Vintage Watches (Watches, Sun 20 Dec), against the previous Watches sale, Wristwatches (Tue 8 Dec) · balances as of now |
| Tiles | Hammer total · Sell-through · Unpaid over 7 days now · Payouts due now · "▲ 18% from £4.12m" · "▲ £12.1k from £74.3k on 21 Nov" · "9 sellers · 2 failed" · no trend: "No trend yet" |
| Screen reader, a tile | "Unpaid over 7 days, now: £86,400, up £12,100, worse, from £74,300. 12 invoices · oldest 34 days." |
| Sales performance | Sales performance · Hammer, running total · Last 30 days / Previous 30 days · tooltip "Day 12 · Thu 3 Dec £2,104,500 · Tue 3 Nov £1,738,200 · Change ▲ 21% · Sales closed 3" · By sale: "Hammer per sale, last 8 closed" · Latest sale / Earlier sales |
| Sell-through | Sell-through and bidding by department · Closed lots in the period · House average 74% · Department / Sell-through / Lots sold / Bids per lot · "▲ 3 pts" · "No lots closed" |
| Money pipeline | Money pipeline · Sales closed in the period · From buyers: Invoiced, Paid, Unpaid "£1,001,800 unpaid" · To sellers: Owed, Paid out, Due "9 sellers · 2 failed" |
| ATG sales | Caption "… · Includes ATG sales" on the band and on the charts that count them · By sale: "… · On ATG" in a sale's heading · Money pipeline, only ATG sales closed: "ATG sales are invoiced outside LAX, so they are not in the pipeline." |
| Chart controls | Show as table / Show as chart (a pressed button) · the table's caption is the chart's title, with no suffix |
| Chart states | No trend yet · The chart starts after the first sale closes. · Sales performance couldn't load · The figures above are up to date. · Try again |
| Needs you | Needs you · Your areas (Read-only: Everyone's queues) · "31 payments waiting for manual review · oldest 6 days" · footer "All 50 in Works" · Open Works |
| Needs you, empty | Nothing needs you right now. |
| Assigned to you | Assigned to you · All 8 · "Overdue since Sat", "Due today, 17:00", "Due tomorrow" · empty "Nothing is assigned to you." |
| Today | Today · London time · now 14:32 GMT · Sale · Legal · "3 more today" · empty "Nothing is scheduled for today." |
| Sales | Sales · Live and coming up · New sale · All sales · "96 of 120 published" · "Opens Thu 24 Dec, 10:00 GMT · In 3 days" · On ATG · Ready · "2 blockers" with its list: "12 lots missing photos", "12 drafts past their start" |
| Sales, empty | No sales yet · Create a sale, add its lots, then publish it. Live and upcoming sales appear here with what still needs doing. · Create your first sale |
| Section failed | Sales could not load · The rest of Home is up to date. Try again, or open the Sales list. · Try again (same pattern for each section) |
| Works header | Works · Every open task in your areas, then the numbers and what changed. |

## PR plan

1. Works screen: /admin/works rendering today's dashboard unchanged, titled Works; menu Home · Works · Inbox with the assigned-to-you count; redirects for old ?item, ?area and ?assignment links; loading and error pages. /admin keeps today's content until PR 8. Updates the staff design standard's top-block menu rule (Home · Works · Inbox). Web only.
2. KPI and series API: a typed contract in packages/validators and GET /admin/home/metrics?period=7d|30d|90d|sale&dept=: per-role KPI values with the comparison value (previous period, previous sale in the department, or the balance 30 days ago), daily series (weekly for 90 days, per sale for By sale) as running totals where the KPI is a flow, plus the chart series (hammer running total and its aligned previous period, the last eight closed sales, sell-through by department with the house average, the pipeline in two groups, cash in and out, invoice ageing, consignments, registrations, dispatch with booked days, compliance cases). Exact amounts in pence; formatting is the client's job. Money fields only for finance.read. The reader aggregates from base tables with bounded, batched queries, cached for 5 minutes.
3. Queues, Today and Sales data: GET /admin/home/summary (queues with oldest and due times, the tone rule, the same counters as the menu badges); GET /admin/home/today; sale readiness gains department, cover, closing time and live progress; optional staff department. After PR 2.
4. Chart kit in @auction/staff-ui: the metric registry type (label, kind, unit, change unit, rise, capability), metricChange and compact money formatting with unit tests; StaffKpiTile, TrendChart, SaleColumns, BarList, StageBars, ColumnChart, ChartCard (legend in header, filters as links, table toggle, skeleton, empty, error, stale and refresh-failed captions); one client island at most 3 kB gzipped; no chart library. Updates the staff design standard DSH-2: charts are allowed on Home in this style. Light, dark, 375, axe, kit sheet page.
5. Kit list pieces: AttentionList footer action; LiveSaleBanner; AgendaTimeline (horizontal and vertical); ProgressListRow for Sales.
6. Home model and registry: one registry of blocks, KPIs and charts with their capability; per-role sets and order; the money rule; period state in the URL; loaders per block; tests per role, multi-role unions and Read-only. After PRs 2–5.
7. Charts on Home: the KPI band and charts row wired to the series API, By sale, every state at its final size, table view. After PR 6.
8. The new Home: /admin renders the new Home; Customise removed from Home; Playwright and axe per role at 1440 and 375, light and dark. After PRs 1 and 7.
9. Freshness: real-time live strip with the countdown and the lot closing now; focus and 60-second refresh; 5-minute KPI and chart refresh; stale caption, refresh-failed line, 60% busy state. After PR 8.
10. Docs and design sync: design canvas synced. With PR 8. (The staff standard's top-block menu rule is updated in PR 1.)

Quality gate for every UI PR: screenshots light, dark and 375 in every state; no clipped numbers; skeleton heights equal loaded heights.
