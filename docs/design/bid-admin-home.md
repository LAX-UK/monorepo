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

KPI sets: Administrator: Hammer total, Sell-through, Unpaid over 7 days, Payouts due. Other roles get their own four (finance: cash and payouts; specialist: their department's sell-through and consignments; clerk: tonight's lots, bids, registrations, bidders; fulfilment: to dispatch and days to dispatch; compliance: open cases and days to clear). Roles without finance access get counts and rates, never money.

### H9. One period switch for the band and the charts

7 days, 30 days (default), 90 days, By sale. Period and department are links kept in the URL (?period=30d&dept=watches) with aria-current, remembered per person, and change the page without moving it. 7 and 30 days are daily, 90 days weekly. By sale: flows compare the last closed sale with the previous one in its department and the caption names both; under All, the last closed sale against the one before in any department, department shown; balances stay "now". The money pipeline stays on the last 30 days under By sale and says so. The clerk's tonight-only band has no switch.

### H10. Money only with finance access

Amounts, hammer, cash and payout figures need finance.read (Administrator has it). Other roles get counts and rates instead; a money chart is absent for them, not blurred. Money is compact to three significant figures from £10,000 (£4.86m, £412k, £86.4k), in full below that, never with pence; the exact amount is in the tooltip, the table and the screen-reader label. Numbers are never cut off.

### H11. Sales performance chart

Hammer as a running total ("Hammer, running total") in ink, so the line ends exactly at the Hammer total tile and stops at today; the previous period as a dashed ghost in --lax-subtle, 1.5px, dash 4 3, lined up by day number; a department filter; three gridlines (0, mid, max) with 12px muted y labels in a 44px gutter; legend in the card header. Tooltip "Day 12 · Thu 3 Dec £2,104,500 · Tue 3 Nov £1,738,200 · ▲ 21% · Sales closed 3", flipped away from the data, 12px off a --lax-line-strong crosshair. Under By sale, columns for the last eight closed sales (max 24px wide, 4px top radius, latest in ink, others --lax-subtle, value label on the latest only).

### H12. Sell-through and bidding by department

One row per department with a sell-through bar, lots sold of offered and bids per lot. Departments are named, not colour-coded. Each row opens Lots filtered to that department and period. Grid: name 160px, bar minmax(0,1fr), % 48px, lots sold 112px, bids per lot 96px, gap 12px; the house average as a 1px tick with a legend entry; the change on each row; "No lots closed" in place of an empty bar; every department from one registry in one order; two-line rows at 640px and below.

### H13. Money pipeline

Two groups. From buyers: Invoiced, Paid, Unpaid. To sellers: Owed, Paid out, Due. One segmented bar per group with 2px gaps; amber only on the failed payouts (with a warning icon); every row is a 44px link with a chevron. Bar tracks are --lax-neutral-bg with an inset 1px --lax-line; any non-zero bar is at least 6px.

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

New sale, New lot, Open inbox, Review payments, Open fulfilment, Review source of funds; none for the clerk or Read-only.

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

## PR plan

1. Works screen: /admin/works rendering today's dashboard unchanged, titled Works; menu Home · Works · Inbox with the assigned-to-you count; redirects for old ?item, ?area and ?assignment links; loading and error pages. /admin keeps today's content until PR 8. Web only.
2. KPI and series API: a typed contract in packages/validators and GET /admin/home/metrics?period=7d|30d|90d|sale&dept=: per-role KPI values with the comparison value (previous period, previous sale in the department, or the balance 30 days ago), daily series (weekly for 90 days, per sale for By sale) as running totals where the KPI is a flow, plus the chart series (hammer running total and its aligned previous period, the last eight closed sales, sell-through by department with the house average, the pipeline in two groups, cash in and out, invoice ageing, consignments, registrations, dispatch with booked days, compliance cases). Exact amounts in pence; formatting is the client's job. Money fields only for finance.read. Aggregates from reporting views, cached for 5 minutes.
3. Queues, Today and Sales data: GET /admin/home/summary (queues with oldest and due times, the tone rule, the same counters as the menu badges); GET /admin/home/today; sale readiness gains department, cover, closing time and live progress; optional staff department. After PR 2.
4. Chart kit in @auction/staff-ui: the metric registry type (label, kind, unit, change unit, rise, capability), metricChange and compact money formatting with unit tests; StaffKpiTile, TrendChart, SaleColumns, BarList, StageBars, ColumnChart, ChartCard (legend in header, filters as links, table toggle, skeleton, empty, error, stale and refresh-failed captions); one client island at most 3 kB gzipped; no chart library. Updates the staff design standard DSH-2: charts are allowed on Home in this style. Light, dark, 375, axe, kit sheet page.
5. Kit list pieces: AttentionList footer action; LiveSaleBanner; AgendaTimeline (horizontal and vertical); ProgressListRow for Sales.
6. Home model and registry: one registry of blocks, KPIs and charts with their capability; per-role sets and order; the money rule; period state in the URL; loaders per block; tests per role, multi-role unions and Read-only. After PRs 2–5.
7. Charts on Home: the KPI band and charts row wired to the series API, By sale, every state at its final size, table view. After PR 6.
8. The new Home: /admin renders the new Home; Customise removed from Home; Playwright and axe per role at 1440 and 375, light and dark. After PRs 1 and 7.
9. Freshness: real-time live strip with the countdown and the lot closing now; focus and 60-second refresh; 5-minute KPI and chart refresh; stale caption, refresh-failed line, 60% busy state. After PR 8.
10. Docs and design sync: the staff standard's menu rule for Works; design canvas synced. With PR 8.

Quality gate for every UI PR: screenshots light, dark and 375 in every state; no clipped numbers; skeleton heights equal loaded heights.
