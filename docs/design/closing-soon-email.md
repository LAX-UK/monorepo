# lax bid "closing soon" email

Status: proposed. Building it is agreed; the content and timing below need approval.

## Why

Settings has an **Ending soon** email switch, on by default, that sends nothing. It shows
"Not sent by email" (`endingSoonEmail` is in `EMAIL_NOT_SENT_PREFERENCES`), because the two
notification types behind it, `lot_ending_soon` and `watchlist_ending_soon`, have no template.
People who are bidding or watching get the in-app alert about an hour before close, and nothing
in their inbox. This design adds the email and removes the "Not sent" label.

## What exists today

| Piece | Where | What it does |
| --- | --- | --- |
| In-app ending-soon alert | `notifyEndingSoonBuckets`, run by `timed-lot-transition-runner.ts` | Finds active lots closing in 59–61 minutes. Once per lot (a 2-hour flag in the cache), then one row per person: bidders get `lot_ending_soon`, watchers who have not bid get `watchlist_ending_soon`. Key `ending_soon:{lot}:{user}`. |
| Watched-lot reminder | worker `watched-lot-reminders`, template `watched-lot-reminder` | A reminder the person chose on a watched lot: at sale start, 24 hours or 1 hour before close, with their own note. Sent once, follows the **Watching** email switch (`watchlistEmail`, off by default). Its subject for the closing kinds is already "{lot} closes soon". |
| Outbid / won emails | `bid-outbid`, `lot-won` | Locked on. Shared `Layout`, `Button`, `FactCard`, `MomentValue`, `ZoneNoteLine`. |
| Sending | notification dispatcher → outbox → email service → Postmark | The dispatcher applies the person's switches, mutes and quiet hours. The outbox key makes a row once-only. |

## Decisions

Each table lists the recommended option first.

### D1. Who gets it

| Option | Reason |
| --- | --- |
| **A (recommended): everyone the in-app alert already goes to** (people who have bid, and watchers), if their Ending soon email switch is on | One audience for both channels. Someone who bid on a lot wants to know it is closing as much as someone watching it. |
| B: bidders only | Leaves out watchers, who are the people most likely to forget. |
| C: watchers only | Misses people who bid and left. |

Watchers who set their own reminder are handled in D2.

### D2. How it relates to the watched-lot reminder

The reminder is the person's own choice, with their own note, so it wins, but only when its email
will really reach them. The closing-soon email is the default for everyone else.

| Rule | Reason |
| --- | --- |
| **Recommended: skip the closing-soon email for a person whose lot has an "hour before close" reminder, sent or still pending, but only when the reminder's email would actually be delivered.** That is decided by the same delivery rule the dispatcher uses (the channel supports the reminder and the person's Watching email switch is on), asked about the reminder exactly as the reminder job sends it. | Both land about an hour before close with near-identical words. The reminder is the one they asked for, but if its email is off or silenced they would otherwise get nothing. |
| If the reminder's email would not be delivered (for example the switch is off), the closing-soon email goes out as normal, and it follows the mute of its own account like any other alert. A reminder is about no account, so a mute never silences it. | A reminder that sends nothing must not also take away the default. |
| A "day before close" reminder does not suppress it. | Different moment (about 23 hours apart), and the closing-soon email shows where they stand now. |
| The in-app alert is unchanged. | In the app the two already show as separate, different notices. |
| Rename the closing subject of the reminder if needed so the two are never the same line. | The reminder keeps "{lot} closes soon"; the new email uses D5's subject. |

The check reads the reminder row, the person's email setting for the reminder, and their mutes at
send time, through the one delivery rule the dispatcher uses, so a change made after the
alert still counts correctly.

### D3. Trigger and lead time

| Option | Reason |
| --- | --- |
| **A (recommended): one hour before close, the same run as the in-app alert.** | One source of truth for "who and when". The alert's 59–61 minute window is already tested. The email is staged next to the in-app row, in the same pass. |
| B: 24 hours before | Too early to act on, and overlaps the day-before reminder. |
| C: 3 hours before | A second schedule to run and explain; people are often asleep or out. |

Quiet hours: sent through the dispatcher like other emails, so a person's mutes and quiet hours
apply. If an email is still unsent once the lot has ended, it is skipped, not sent late (D8).

### D4. One email per lot or a digest

| Option | Reason |
| --- | --- |
| **A (recommended): one email per lot, but when a person has 2 or more lots closing within the same 2-minute run, send one email listing them (up to 5 lots, then "and N more").** | Sale days close lots minutes apart. Ten emails in a row would be the quickest way to get an unsubscribe. A single lot still gets its own email with the full layout. |
| B: always one per lot | Simplest, but noisy at the end of a sale. |
| C: always a digest | Hides the single-lot case behind a list. |

The digest is the same template with a list of lot rows. Each row has the picture, title, current
bid, standing and close time. The idempotency key is still per lot (D9), so a lot already sent is
never listed again.

### D5. Subject and copy

Lowercase product names: lax bid. Sentence case. No exclamation marks.

| Part | Single lot | Several lots |
| --- | --- | --- |
| Subject | `{lot title} closes in about an hour` | `{n} lots you follow close within the hour` |
| Preview | `You're leading at £1,250. Closes Thu 12 Nov, 18:00 GMT.` (or `You've been outbid…`, or `Not bid yet…`) | `Closing first: {lot title}.` |
| Eyebrow / heading | Closing soon / `{lot title}` | Closing soon / `{n} lots close within the hour` |
| Button | View lot | View lots (opens the first) |

Subject is the lot title first so the inbox shows what it is about. Lot titles are cut at 60
characters.

Body, single lot (the standing line is chosen at send time, see D6):

- Leading: "You're the highest bidder at £1,250. Bidding closes in about an hour."
- Outbid: "You've been outbid. The current bid is £1,300. There's still time to bid again."
- Watching, not bid: "Bidding closes in about an hour. The current bid is £1,250."
- No bids yet: "Nobody has bid yet. Bidding closes in about an hour."

Facts card: **Current bid**, **Your bid** (only if they have bid), **Closes** (D6).

### D6. What the email shows

| Item | Source | Reason |
| --- | --- | --- |
| Lot picture | The lot's main image, resolved the way the alert digest does, with fixed width and alt text = lot title | A picture is what makes the lot recognisable. The block still reads if the image is blocked or darkened. |
| Current bid | Read from the lot at send time, formatted like the outbid email | An hour-old figure would be wrong. |
| Standing: leading / outbid / not bid | Read at send time from the bids, not copied from the alert | Standing changes in the hour; the email must not say "leading" when they are not. |
| Close time | The shared moment style: the sale's clock first (`Thu 12 Nov, 18:00 GMT`), then the person's own time under it when their saved zone differs, with the zone note | The same as the reminder; one date style across emails. |

"Read at send time" means when the email is built from the outbox row, not when the alert is
staged. The row carries only the lot and the person.

### D7. Soft close (late-bid extension)

A late bid can move the close (`extendedUntil`). The email always states the close time that
is current when it is built.

| Case | Behaviour |
| --- | --- |
| Lot is extended before the alert | Nothing special: the window is based on the current close. |
| Lot is extended after the email went | **Recommended: no second email.** The email says "Bidding closes in about an hour. A late bid can extend the close." and the lot page shows the new time. |
| Alternative: re-send after an extension | Rejected: with a busy lot this is exactly the repeat email D9 prevents. |

If the close moves back out of the window before the email is built (an extension of more than
an hour), the email is skipped for now. The in-app alert's 2-hour "already sent" flag is left as
it is; the email relies on its own once-per-lot-per-person key (D9) and picks the lot up again at
its new one-hour mark.

### D8. Which lots, and what if the lot changes

| Situation | Recommended behaviour |
| --- | --- |
| Timed lot (has a planned close time, bidding open) | Send. |
| Live saleroom lot, or a lot with no close time | Never send. Its end is decided in the room. |
| Lot withdrawn, cancelled or voided before the send | Skip. Checked when the email is built. |
| Lot already ended before the send | Skip, and never send late. |
| Lot paused or sale cancelled | Skip. |

Skipped rows are recorded as skipped (reason), not failed, so they do not retry.

### D9. Settings, consent and idempotency

| Topic | Recommended behaviour | Reason |
| --- | --- | --- |
| Switch | `endingSoonEmail`, default **on** (unchanged). It is not locked: a person can turn it off. | It is a service notice about something they bid on or watch, not marketing. People can already see the switch. |
| Marketing consent | Not needed. The email carries no offer and links only to the lot. | Same basis as outbid and the reminder. |
| Unsubscribe | Footer link to switch off this email type, plus "Manage email preferences". | The reminder already has a one-click opt-out token for a single type. Add `lot_ending_soon` and `watchlist_ending_soon` to the accepted types. |
| Settings label | Remove `endingSoonEmail` from `EMAIL_NOT_SENT_PREFERENCES` when the sender ships. | The persistence test already fails if the label and the sender disagree. |
| Once per lot per person | Outbox key `ending_soon_email:{lot}:{user}`; for a digest, one key per lot in it. | Rerunning the job, a restart, or a late retry can never send it twice. |
| Both types, one person | A person who is both a bidder and a watcher gets one email (the bidder version). | The existing code already chooses one row per person. |
| Mutes, quiet hours, suppression | Applied by the dispatcher, as for other emails. | No new code path. |

### D10. Light and dark

The shared layout declares `color-scheme: light` and only supports light, so every lax email
renders in light, including this one. **Recommended: follow the layout; do not add dark styles
to this email alone.** A mail app that forces its own dark mode still recolours the email, and does not recolour images.
Body text, the fact card, the framed lot picture and the button (which has a 1px edge) stay
readable and keep their shape. The black wordmark all but disappears on the darkened card until
the header images carry a light edge. The state of each part is listed in
[DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md#email-dark-mode). Designed dark styles are a change to the
shared layout, for every email, and are out of scope here.

## Mock (single lot, leading)

```
 lax bid                                         [wordmark]

 CLOSING SOON
 Blue Horizon, oil on canvas

 [ lot picture ]

 Hi Sam,

 You're the highest bidder at £1,250. Bidding closes in about
 an hour. A late bid can extend the close.

 ┌──────────────────────────────────────────┐
 │ Current bid   £1,250                     │
 │ Your bid      £1,250 (leading)           │
 │ Closes        Thu 12 Nov, 18:00 GMT      │
 │               Fri 13 Nov, 05:00 in Sydney│
 └──────────────────────────────────────────┘
 Times in your local time come from your saved time zone. Change it.

 [ View lot ]

 ─────────────────────────────────────────────
 You get this because you bid on, or watch, this lot.
 Turn off closing soon emails · Manage email preferences
```

Outbid variant: line 2 becomes "You've been outbid. The current bid is £1,300. There's still
time to bid again.", the card shows `Your bid £1,250 (outbid)`, and the button reads
"View lot and bid again". Names and amounts here are made up.

## Build plan

1. **Template and copy** (email package). New template `lot-closing-soon` with single and list
   forms, subject and preview, render tests, snapshot. Map `lot_ending_soon` and
   `watchlist_ending_soon` to it in the notification config. No sending change yet, so
   nothing is sent and the settings label stays.
2. **Sender** (API and worker). Build the vars at send time (current bid, standing, close time in
   the person's zone), the skip rules (D2, D7, D8), the per-lot key, grouping for D4, and the
   opt-out token types. Tests for each skip and for no double send with the reminder.
3. **Switch on.** Remove `endingSoonEmail` from the not-sent list, update the settings text and
   the consistency test, and check one end-to-end run in the staging mailbox.

## Open questions (default if not answered)

| # | Question | Default |
| --- | --- | --- |
| Q1 | Send the first email 1 hour before close, or also a 24-hour one? | One hour only. |
| Q2 | Should an hour-before reminder suppress the email, or both go? | The reminder suppresses it when its email will be sent (D2). |
| Q3 | Group lots into one email when several close together? | Yes, 2 or more in the same run (D4). |
| Q4 | Tell people when a close is extended after the email? | No second email (D7). |
| Q5 | Include people who bid and were outbid long ago? | Yes, like the in-app alert. |
| Q6 | Dark email styling? | Not in this work; follow the shared layout (D10). |

## Sales on ATG: "Closing starts today"

The hour-before email above never covers a lot in a sale on ATG: LAX knows neither its live close
nor anyone's bids there. Watchers of those lots get a separate email instead, approved in
[atg-watch-follow.md](atg-watch-follow.md) (AW6 and C4).

| Rule | Behaviour |
| --- | --- |
| Who | People watching at least one lot of a publicly listed timed ATG sale, one email per person per sale. |
| When | From 09:00 UK time on the day the sale's first lot closes, until closing starts. |
| Early first close | A sale whose first lot closes at or before 09:00 UK time is emailed from 09:00 UK time the day before, until closing starts. |
| Today or tomorrow | The subject, heading and preview name the day as seen from the London day of sending: "Closing starts tomorrow" when it goes the day before, "Closing starts today" on the day itself (including someone who starts watching overnight). The body states the first-close time in UK time. |
| Switch and mutes | The Ending soon email switch, through the dispatcher's delivery rule. Quiet hours do not hold email. |
| Own reminder | A lot whose "1 day before" reminder email reaches the person is left out. |
| Left out | Withdrawn or already ended lots, and sales no longer on public sale. |
| Live auctions | Auctioneer-run ATG auctions get no such email: their lots do not close one by one. |
| Once only | One email per person per sale, across both days: outbox key `partner_closing_today:{sale}:{user}`, and one `closing_soon_email_lot` row per lot told. |
| Run | The watched-lot reminder tick, every 5 minutes. The two jobs on it run on their own: one failing does not stop the other, and the tick is still reported as failed. |

**Switching it on:** set `PARTNER_CLOSING_TODAY_EMAIL_ON` to `true` in
`packages/domain/src/partner-closing-today.ts` and release. That starts the email and adds its line
to the Ending soon setting. While it is `false` nothing is read, sent or recorded.
