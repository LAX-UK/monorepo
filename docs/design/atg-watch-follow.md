# Watch, follow and alerts for lots on ATG (lax bid)

Approved design, 1 January 2027. The survey of current behaviour was made on main at
`9f938010fc`.

## Shipped status

Checked on main on 2 January 2027. "What happens today" below describes main before this work.

| PR | What shipped | Status |
| --- | --- | --- |
| 1 | Watchlist API returns the partner-sale facts; no hour-before reminder on ATG lots | Merged (#2465) |
| 2 | Watching rows and reminder dialog for ATG lots | Merged (#2469) |
| 3 | Heart back on ATG lot cards, quick look and the lot page | Merged (#2471) |
| 4 | Followed artists, saved searches and new-sale alerts include ATG sales | Merged (#2467) |
| 5 | "Closing starts today" email | Merged (#2470, #2472, #2473). **Switched off:** `PARTNER_CLOSING_TODAY_EMAIL_ON` is `false`, so nobody receives it and the Settings line (C5) is not shown |
| 6 | Integration notes and the FAQ answer | This change. The FAQ's email sentence follows the same switch |

The existing setting and alert the email follows is named "Lot closing soon" in the product; this
page calls it "Ending soon".

## The short answer

The scope approved on 27 November is watch, follow and alerts that lead to ATG, with a pointer row only in My bids. The My bids row is built (#2336). This page sets out how the rest works.

- **People can watch ATG lots again.** The heart comes back on ATG lot cards, the lot page and quick look while the lot can still be bid on. It saves the lot to Watching like any other lot.
- **Watching shows an ATG lot honestly.** It shows no LAX price and no clock. The row shows the estimate, where the sale stands ("Live on ATG", "Closing now", "Sold on ATG") and one link, "Bid on ATG ↗". When ATG reports the result, the row shows "Sold on ATG" and the hammer price, or "Not sold".
- **Followed artists, saved searches and new-sale alerts include ATG sales.** Today they never do (see "What happens today"). Every link in those alerts goes to the lot or sale page on lax.bid, which has the "Bid on ATG" button.
- **One new email: "Closing starts today".** It goes to people watching ATG lots, on the morning the sale starts closing (the morning before when closing starts by 09:00 UK time). It replaces the one-hour "closing soon" email, which can't be right for ATG because LAX doesn't know the live closing times or anyone's bids there.
- **Outbid, winning and won emails don't apply.** ATG runs the bidding, so LAX never knows who is winning.
- **Home and Lot JavaScript does not grow.** The heart already ships on those pages. Only a server-side flag changes.
- **Nothing is sent to ATG.** Watching stays on LAX.

Six small PRs, described under "PR plan". The choices behind them are under "Decisions taken".

---

## What happens today (checked on main)

| Area | Today | Where |
| --- | --- | --- |
| Heart on lot cards | Hidden for ATG lots: `watchable: !isAtgRunLot(lot)` | `apps/web/src/lib/home-sections/lot-card.ts`, card extras |
| Lot page Watch | Left out for ATG lots: only Share is shown | `lot-page/lot-secondary-actions.tsx` |
| Quick look Watch | Dropped for ATG lots (#1788) | `lot-quick-look/*` |
| Watch API | Saves any lot that exists. It does not refuse ATG lots, so older watches may exist | `apps/api/src/services/watchlist.service.ts` |
| Watching list | Reads the raw lot. An ATG lot's LAX row stays `draft`, so the row would say "opens {day}" and "opening bid" forever, even after the lot has sold | `apps/web/src/lib/watching/watching.vm.ts` |
| Watched-lot reminders | Three kinds: when the sale starts, 1 day before close, 1 hour before close. They use LAX's lot times. ATG lots are not excluded | `watchlist-reminders/*`, `watched-lot-reminder.vm.ts` |
| Closing-soon email (#2350) and in-app ending-soon alert | ATG lots are skipped: the planner treats `atgSaleState` like an in-room lot, and the in-app alert only looks at `active` LAX lots | `closing-soon-email.planner.ts` (`isInRoom`) |
| New-sale alerts, followed artists, saved searches (#928) | ATG sales and lots never reach them. The projector reads `sale.published` and `lot.published`, and an ATG sale is never published on LAX (its row stays `draft`) | `apps/worker/src/projectors/bid-alert-matching.ts`, `bid-sale-announcer.ts` |
| Unannounced sales (#954) | A sale published with `announce: false` is matched quietly and sends no alert | same projector |
| My bids | Pointer row "Bids in sales on ATG are on auctions.lax.bid ↗" (#2336) | `atg-bids-pointer.ts` |
| Links to ATG | Sale level only: `atg_auction_link.white_label_url`, which staff paste in, falling back to the auctions.lax.bid home page. ATG's API gives no lot address | `packages/db/src/schema/atg-sync.ts` |
| What LAX knows about an ATG sale | Its own start time and lot close times (the ones sent to ATG), ATG's reported start and first close (`remote_starts_at`, `remote_ends_at`), published or closed, and `atgBiddingClosed` when every lot has ended | `atg_auction_link` |
| What LAX knows about an ATG lot | Status (waiting, offered, not sold, sold), `sold`, `hammer_price`, number of bids and current maximum bid (staff only), and ATG's own bidder id for the winner (never matched to a LAX person) | `atg_lot_link` |
| Public visibility | Only public-marketplace, non-test ATG sales are shown. A closed ATG sale where nothing sold stays hidden (approved 27 Nov) | `atg-public-catalog.sql.ts` |

Wording comes from one table, `SALE_PLATFORM_WORDS` in `packages/domain/src/sale-platform-words.ts`, and `apps/web/src/lib/catalog/atg-public-copy.ts` builds phrases from it. A guard test fails if a public file types "ATG" by hand. Everything below uses that table, so if the answer to the sale-formats question about the auctions.lax.bid header (Q2 there) changes the name, the change is one edit.

---

## Decisions

Each decision lists the recommended option first.

### AW1. Heart on ATG lots (lot card, lot page, quick look)

| Option | What it means |
| --- | --- |
| **A (recommended): show it while the lot can still be bid on.** That covers the sale's "before", "live" and "closing" phases. It is hidden once bidding has closed, which is the same rule as LAX lots (`watchable` only while scheduled or active). | Watching ATG lots is approved. It's the only way a visitor can keep track of a lot they like, and the heart is already part of every card. The rule is the same as for LAX lots, so people learn one thing. |
| B: show it only before bidding opens | Covers "remind me to register", but the heart would disappear during the sale, just when people are looking. |
| C: keep it hidden and offer "Follow this sale" instead | A new control and a new list for one platform. It breaks the one-lot-card rule. |

**What the heart saves:** the same `watchlist` row as any lot (person and lot). There is no new type of watch and nothing ATG-specific is stored.

**Signed out:** the same as any lot. The heart is labelled "Sign in to watch {lot}" and takes the visitor to sign in, then back to the lot.

**Staff:** they keep the heart on LAX lots. On ATG lots they get no heart on Home, lot grids or their quick look; the lot page and its "More from" rail treat them as any other person.

**Lot page:** the Watch and Watching button comes back next to Share on an ATG lot, in the same place and style as on a LAX lot. The ATG panel ("Bid on ATG ↗") stays the main action. The Watch button is secondary and never competes with it.

### AW2. How an ATG lot appears in Watching

| Option | What it means |
| --- | --- |
| **A (recommended): the same row, with ATG facts only.** The picture, title, lot number and sale stay as they are. The standing badge shows where the sale stands, not the person's bid. The figure is the estimate (or the starting bid), then the hammer price once ATG reports it. One text link goes to ATG while bidding is possible. The row's title still opens the lax.bid lot page. | One list and one row design. LAX never pretends to know a bid or a clock it doesn't have. |
| B: put ATG lots in their own group, "On ATG", at the bottom of Lots | Splits the list by something people don't choose by. The rows would still need the same words. |
| C: show ATG lots with no badge or figure, only the link | Safe, but it tells people nothing once ATG has reported a result. |

The exact words are in "Copy", table C1. Sorting ("Closing soonest") uses the lot's planned LAX close time while the lot is open, and treats it as ended once the sale has finished. Search is unchanged.

### AW3. Reminders on watched ATG lots

| Option | What it means |
| --- | --- |
| **A (recommended): offer "When bidding opens" and "1 day before lots start closing"; leave out "1 hour before it closes".** The start time is LAX's own, and ATG's copy of it is checked on every poll. The day-before time uses the sale's first close. | LAX doesn't know an ATG lot's live closing time. Lots close one by one and late bids extend them, so an hour-before reminder could arrive after the lot has closed, or long before it does. |
| B: offer all three, based on LAX's planned lot close | Works only if ATG closes each lot at exactly the time LAX planned (Q1). |
| C: no reminders on ATG lots | Takes away the one thing watchers can set for themselves. |

For an ATG lot the reminder dialog shows the two options with their times, just as it does today. The API refuses `hour_before_close` for an ATG lot (the check lives on the server, not only in the form). If an ATG lot already has an hour-before reminder, it is dropped without an email, the way a reminder whose moment has passed is dropped today.

### AW4. Followed artists, saved searches and the daily digest

| Option | What it means |
| --- | --- |
| **A (recommended): ATG lots are matched when their sale goes on public sale on ATG.** They go out in the 08:00 digest like any other lot. The item links to the lax.bid lot page, and its subtitle ends with "Bidding on ATG". | The people who follow an artist want to hear about that artist's work wherever the bidding takes place. lax.bid is the page Google indexes, and it's the page that explains the ATG step. The existing rule that a person hears about a lot only once still applies. |
| B: match them, but link straight to ATG | There is no lot address at ATG (sale level only), so the link would land on a sale page with hundreds of lots. |
| C: leave ATG lots out | Goes against the approved scope. |

**New sales:** an ATG sale is announced in the new-sales alert (`bid.new_sales`) at the same moment. The item links to the lax.bid sale page and reads "Bidding on ATG" under the title. Staff's "announce" choice (#954) applies exactly as it does to a LAX sale.

**When it fires:** the first time the ATG sync sees the sale's auction as published, public-marketplace and not a test sale. A private test auction is never announced. A lot added to a sale that is already live is matched when its ATG lot link is created.

### AW5. How the alert system finds out about ATG sales (engineering)

| Option | What it means |
| --- | --- |
| **A (recommended): the ATG sync records two new domain events,** `sale.partner_listed` (once per sale) and `lot.partner_listed` (once per lot added after that). The `bid_alert_matching` projector reads them next to `sale.published` and `lot.published` and reuses the same announcer and matcher. | One path for every alert. The events are written once inside the sync's own transaction, so a replay changes nothing (the ledger already claims each item once). It follows the pattern the projector already uses. |
| B: the projector polls `atg_auction_link` for newly published rows | A second way in, with its own cursor and tests. |
| C: make the ATG sale "published" on LAX | Would change the approved rule that ATG sales stay read-only drafts on LAX, and would touch bidding gates. Not safe. |

### AW6. Emails

| Email | Applies to ATG lots? | Why |
| --- | --- | --- |
| Closing soon, 1 hour before (#2350) and the in-app ending-soon alert | **No, no change.** They stay skipped. | LAX doesn't know the live close, the extensions or the person's standing. The email's facts ("current bid", "you're leading") would be wrong. |
| **Closing starts today (new, recommended)** | **Yes.** It goes to everyone watching at least one lot in the sale, at 09:00 UK time on the day the sale's first lot closes, or the day before when that lot closes at or before 09:00. There is one email per person per sale, listing their watched lots in that sale (up to 5, then "and N more"). | It's the ATG version of "closing soon", built only on what LAX knows for sure: which day and from what time lots start closing. It follows the existing Ending soon email switch (on by default), mutes and quiet hours. A person who set their own "1 day before" reminder for that sale's lots gets no second email, as closing soon does today (#2345). |
| Sale starts | Only the person's own "When bidding opens" reminder | Same as LAX lots. There is no automatic sale-start email for any lot today. |
| Results | **No email (recommended, Q3).** Watching and the lot page show the result. | LAX lots send watchers no results email either. One rule. |
| Outbid, winning, won, invoice | **Not applicable** | ATG runs the bidding and the winner's invoice. LAX never matches ATG's bidder id to a LAX person. |

For the new email, AW6 alternatives:

- B: no automatic email, only the reminders people choose. This is quieter, but watchers who set nothing hear nothing, and that is the gap the 27 November decision was meant to close.
- C: the day before closing instead of the same morning. The closing then falls on the next day, and people forget.

### AW7. Where every link goes

| Option | What it means |
| --- | --- |
| **A (recommended): a lot link goes to the lax.bid lot page; the single "go and bid" button goes to the ATG sale page.** The ATG sale page is the staff-pasted auctions.lax.bid sale address, or the auctions.lax.bid home page when it isn't set. Under every button that leaves for ATG is the address line "You'll go to auctions.lax.bid, our ATG bidding site." Links open in the same tab (SF8). | ATG has no lot address (staff paste the sale address only). The lax.bid lot page names the exact lot, carries the "Bid on ATG" button and keeps lax.bid as the indexed page. People see the address before they leave. |
| B: every link goes to ATG | Lands on a long sale page with no way to the lot. It gives up the lax.bid page. |
| C: every link goes to lax.bid, with no ATG button in the email | One extra step for someone ready to bid in the last hours. |

If ATG later gives a lot address (Q5), the button can point to the lot with no change to the design.

### AW8. Stored data, migration and privacy

- **Watches:** no change. The same `watchlist` table, and no migration.
- **Reminders:** no new kind. The API gains one rule (AW3).
- **Watching read:** the watchlist API returns each lot with the ATG tags (sale state, phase times, `atgBiddingClosed`, result, hammer price and the sale's ATG address). It uses the same tagging rule the public lot lists use, so there is one rule and no second copy.
- **Closing-starts-today ledger:** the email reuses `closing_soon_email_lot` (one row per lot, insert and select only). A lot is either LAX or ATG, so the two emails can never claim the same lot, and no lot is ever emailed twice. **No migration is needed** (recommended). The alternative is a table of its own (one migration), if reports ever need to keep the two emails apart.
- **Domain events:** two new event types in the registry (AW5). If `domain_events` has a database constraint on event types, that is one small migration. PR 4 checks this first.
- **Privacy:** nothing about watchers, followers or saved searches is sent to ATG. LAX reads nothing new from ATG. ATG's winning bidder id is never shown, matched or exported to the person. The personal-data export already covers watches, reminders and alerts. The emails go through the usual outbox, with the usual unsubscribe link.
- **Older watches:** watches already saved on ATG lots start showing correctly once PR 2 lands. There is nothing to clean up.

### AW9. Route JavaScript

| Option | What it means |
| --- | --- |
| **A (recommended): the heart is switched on by the server-side `watchable` flag and the lot page's existing `watchable` prop. No new client code.** The Watching rows, the alerts and the email are all server-side. | Home and Lot JavaScript stays the same size. Each PR that touches a card or the lot page attaches the route size check output. |

There is no other option worth listing: any client-side ATG logic would add JavaScript to Home and Lot.

### AW10. How Watching says where to bid

| Option | What it means |
| --- | --- |
| **A (recommended): the link is on the row ("Bid on ATG ↗") and there's no separate pointer row in Watching.** | Unlike My bids, the ATG lot is actually in the list, so the pointer belongs on the row. |
| B: also show the My bids-style pointer row above the list | Says the same thing twice. |

---

## States

| State | Lot card and quick look | Lot page | Watching row | Emails and alerts |
| --- | --- | --- | --- | --- |
| Signed out | Heart, labelled "Sign in to watch {lot}", goes to sign in, then back | "Watch" goes to sign in, then back | (needs sign-in) | Visitor sign-ups for new sales get ATG sales, as today's rule for confirmed visitors |
| Before bidding opens | Heart shown; line "On ATG · Opens {day}" (unchanged) | Watch shown | Badge "On ATG", moment "opens {day}", estimate, link "Register on ATG ↗" | Matched to followers and searches when listed; "When bidding opens" reminder available |
| Live | Heart shown; line "Bidding · On ATG ↗" | Watch shown | Badge "Live on ATG", moment "lots close from {day, time}", estimate, link "Bid on ATG ↗" | Closing starts today at 09:00 on the first close day ("tomorrow", the day before, for an early first close) |
| Closing | Heart shown | Watch shown | Badge "Closing now", moment "closing on ATG", link "Watch the closing on ATG ↗" | none |
| Finished, results pending (all lots ended, no result for this lot yet) | No heart (bidding closed) | Watch hidden; lots already watched stay in Watching | Badge "Closed", figure "–" with label "results to follow", no link | none |
| Sold | No heart | Result panel (unchanged) | Badge "Sold on ATG", figure "{hammer}" with label "hammer price" | none (Q3) |
| Not sold | No heart | Result panel with "Make an enquiry" (unchanged) | Badge "Not sold", figure "–" with label "not sold" | none |
| Sale closed, no result for this lot | No heart | "Bidding has closed. The result is on ATG." (unchanged) | Badge "Closed", figure "–" with label "result on ATG", no link | none |
| Sale closed with nothing sold (sale hidden from the public) | not shown | not reachable | Row kept, no link, badge "Not sold", moment "this sale is no longer shown" (Q4) | none |
| Lot withdrawn | not shown | Withdrawn page, as for LAX lots | Badge "Withdrawn", as for LAX lots; no ATG link | Never matched; an unsent reminder is dropped |
| Whole sale withdrawn | not shown | Cancelled sale (#2457) | Badge "Withdrawn" on each lot row | Reminders dropped; no closing-starts-today email |
| Sale dates changed on ATG | unchanged | unchanged | Moment follows LAX's times. The Bid admin ATG tab already flags a mismatch with ATG's dates | Reminders follow the stored times when sent, like today |
| No watches at all | n/a | n/a | Today's empty state, unchanged | n/a |
| ATG address not set by staff | n/a | Button goes to the auctions.lax.bid home page (today's rule) | Link goes to the auctions.lax.bid home page | Email button goes to the auctions.lax.bid home page |
| Read failed (ATG tags missing) | n/a | n/a | The row drops the link and the figure and shows badge "On ATG" only. It never falls back to a LAX price | skipped, then retried on the next run |

---

## Copy

Product names come from `LAX_PRODUCT_NAMES`. ATG words come from `SALE_PLATFORM_WORDS.atg` (`words.*` below). Lot pages and cards keep their current strings. New keys are marked **new** and are added to `SalePlatformWords` so no surface types the name.

### C1. Watching row

| Phase | Badge (neutral tone, no accent) | Moment | Figure value and label | Link |
| --- | --- | --- | --- | --- |
| before | `words.on`: "On ATG" (ring) | "opens Sun 12 Jan" (same formatter as LAX rows) | "£2,000–£3,000" / "estimate", otherwise "£500" / "starting bid" | `words.register` + arrow: "Register on ATG ↗" |
| live | `words.live`: "Live on ATG" (dot) | **new** `words.closesFrom`: "lots close from Sun 19 Jan, 19:00" | estimate or starting bid | `words.bid` + arrow: "Bid on ATG ↗" |
| closing | "Closing now" (dot) | **new** `words.closingOn`: "closing on ATG" | estimate or starting bid | "Watch the closing on ATG ↗" (existing public copy) |
| finished | "Closed" | "closed Sun 19 Jan" | "–" / "results to follow" | none |
| sold | `words.sold`: "Sold on ATG" | "closed Sun 19 Jan" | "£1,200" / "hammer price" | none |
| not sold | "Not sold" | "closed Sun 19 Jan" | "–" / "not sold" | none |
| closed, no result | "Closed" | "closed Sun 19 Jan" | "–" / **new** `words.resultOn`: "result on ATG" | none |
| sale hidden | "Not sold" | "this sale is no longer shown" | "–" / "not sold" | none (row not linked) |

The link's accessible name is "{link text}, {lot title}" (for example "Bid on ATG, Harbour at Dusk"). The arrow is decorative.

### C2. Reminder dialog on an ATG lot

- Options: "When bidding opens" (**new** label for the ATG case; LAX lots keep "When the sale starts") and "1 day before lots start closing".
- Note under the options, in the dialog's help text style: "Closing times on ATG can move with late bids, so we remind you a day ahead."
- Row meta: "reminder when it opens" and "reminder 1 day before" (unchanged).

### C3. Digest and new-sale alert items

- Lot item subtitle: "{medium} · {sale title} · Bidding on ATG" (`words.marker`).
- Lot item detail: unchanged ("Estimate £2,000 to £3,000", or "Starting at £500").
- New-sale item: the title, then `words.marker` as a second line. The link goes to the lax.bid sale page.

### C4. "Closing starts today" email

| Part | One lot | Several lots |
| --- | --- | --- |
| Subject | "{Lot title} starts closing today on ATG" | "{N} lots you watch start closing today on ATG" |
| Preview line | "{Sale title}: lots close one by one from 19:00 UK time." | same |
| Heading | "Closing starts today" | same |
| Sent the day before | "today" becomes "tomorrow" in the subject and heading, and follows "UK time" in the preview and body | same |
| Body | "Bidding for {sale title} runs on {words.firstMention}. Lots close one by one from 19:00 UK time, and a late bid can extend a lot by a few minutes." | same |
| Lot rows | Picture, "Lot 12", title, "Estimate £2,000 to £3,000". The row links to the lax.bid lot page | up to 5 rows, then "and {N} more in this sale" (linked to the lax.bid sale page) |
| Button | "Watch the closing on ATG" (goes to the ATG sale page) | same |
| Under the button | `words.address`: "You'll go to auctions.lax.bid, our ATG bidding site." The sign-in sentence is added only where ATG sign-in with the lax account is live (the same condition as the sale panel) | same |
| Footer reason | "You're getting this because you watch lots in this sale and Ending soon emails are on. You can change this in Settings." + unsubscribe | same |

The times use the sale's own time zone through the existing zone note line, in the same format as the closing-soon email. There are no exclamation marks, the copy is in sentence case, and the product is written "lax bid".

### C5. Settings

The Ending soon email switch description gains: "For sales on ATG, we email once, on the morning lots start closing or the morning before." (`words.name`).

---

## Mockup notes (for the build screenshots)

- The lot card doesn't change apart from the heart reappearing at the end of the "Lot N" line, with its 44px tap area. The line "Bidding · On ATG ↗" stays where it is.
- Watching row: the same grid as LAX rows. The badge uses the kit `StatusBadge` in the neutral tone only (never navy or red). The link is the kit sentence link with the outbound mark, under the figure on desktop and as a full row under the meta on 375px.
- The email uses the shared `Layout`, `FactCard` rows and `Button`, in light and dark email clients.
- Every UI PR attaches screenshots at 1440 and 375, in light and dark, for every phase in C1 (using test ATG fixtures, because test has no ATG variables).

---

## PR plan

| # | PR | Areas and files | Depends on | Notes |
| --- | --- | --- | --- | --- |
| 1 | **Watchlist API returns ATG facts; reminder rule** | `apps/api` watchlist service and list route (tag lots with the public ATG tagging rule); `watchlist-reminders-http.service.ts` (refuse `hour_before_close` on ATG lots); the reminder job drops any old one; persistence reader; tests | none | No UI change. No migration. |
| 2 | **Watching rows for ATG lots** | `apps/web/src/lib/watching/watching.vm.ts` (ATG standing, moment, figure and link from `atgDisplayLot` and `atg-public-copy`); watching row component; reminder dialog options and note (C2); new `SalePlatformWords` keys (`closesFrom`, `closingOn`, `resultOn`); guard test | 1 | Screens for every C1 phase. Server-rendered, so no Home or Lot JavaScript change. |
| 3 | **Heart back on ATG lots** | `home-sections/lot-card.ts`, catalogue and saleroom card extras, quick look footer, `lot-secondary-actions.tsx` and lot template `watchable` (AW1 phases); tests for each phase | 2 (so a new watch never shows a wrong row) | Route size check attached: Home and Lot must not grow. |
| 4 | **Alerts include ATG sales and lots** | Event registry (`sale.partner_listed`, `lot.partner_listed`); the ATG sync records them on the first public listing (`apps/worker/src/integrations/atg/atg-sync-service.ts`); `bid-alert-matching.ts` reads them; announcer and matcher reuse; snapshot subtitle with `words.marker`; the test and private sale rules; migration only if event types are constrained | none (can run alongside 1) | Dry-run on test first, using a fixture sale. |
| 5 | **"Closing starts today" email** | Email template and copy (C4); planner (group per person per sale, 09:00 UK on the first close day or the day before for an early close, skip rules: Ending soon switch, mutes, a personal day-before reminder that will be delivered, lot withdrawn, sale no longer live); ledger through `closing_soon_email_lot`; unsubscribe page; Settings description (C5); a design note in `docs/design/closing-soon-email.md` | 1 | Ships switched off (template in the not-sent list), then a one-line PR switches it on, as #2345 and #2350 did. |
| 6 | **Docs and FAQ** | `docs/integrations/atg.md` (what watchers get); FAQ answer "Can I watch lots on ATG?" built from the words table | 3, 4, 5 | Copy below. |

Order: 1 and 4 in parallel → 2 → 3, and 5 after 1 → 6. Each is a small, reviewable PR. PRs 3 and 5 also get an independent review, because they touch shared cards and outgoing email.

FAQ answer (PR 6): "Can I watch lots on ATG?" "Yes. Tap the heart on any lot in a sale on ATG and it appears in Watching with its estimate and, after the sale, its result. We email you once, on the morning lots start closing or the morning before. Bids and closing times are on ATG, so we can't tell you if you are winning; check that on auctions.lax.bid."

---

## Decisions taken

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Does ATG close each lot at the exact time LAX sends, or space the lots out from the first close time? | Only the sale's first close time is trusted (AW3 A, AW6 09:00 email). |
| Q2 | Which name do the words use? | Wording comes from `SALE_PLATFORM_WORDS`, "ATG" for now. |
| Q3 | Should watchers get an email when ATG reports the results? | No results email. Watching and the lot page show the result, as for LAX lots. |
| Q4 | Do watchers' rows stay when a sale closes with nothing sold and its pages are hidden? | Yes. The row stays in Watching without a link: "Not sold · this sale is no longer shown". |
| Q5 | Should the "Bid on ATG" button open the exact lot? | Ask ATG for lot-level addresses. Until then the button goes to the sale page. |
| Q6 | Are ATG sales announced in the new-sales alert? | Yes, when staff leave "announce" on for the sale. |

## What this does not change

- No LAX price, clock or countdown on ATG lots. The approved lot card, lot page panel and results wording stay as they are.
- The My bids pointer row (#2336) is unchanged.
- No ATG logo. ATG is named in text only, from the words table.
- Nothing goes to prod except in an approved release.
