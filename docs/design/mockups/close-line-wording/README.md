# Sale close line wording

Screenshots of the close line on the Bid home cover and "Live now" tabs, the sale hero and the organisation dashboard, at 1440 and 375 pixels wide, light and dark. File names end `-<width>-<theme>.png`.

| File | Shows |
| --- | --- |
| `cover-*` / `live-now-*` for `closing-now` | An online sale past its first close: "Lots closing now". |
| `lots-close-from-cover-*` | A close more than seven days away: "Lots close from Sun 20 Dec, 00:21 GMT". |
| `atg-cover-*` | A sale run on ATG: the date only, "Lots close from Fri 11 Dec, 00:21 GMT". |
| `in-the-room-*` | A hybrid sale whose saleroom session is running: "In the room now" with the room icon. |
| `within-a-week-cover-*` | Within seven days: "Closes in 1 day 14 hours". |
| `final-hour-*` | The final hour: "Closes in 42 minutes 8 seconds", counting seconds, in the urgent tone in the tabs. |
| `close-passes-1-before-*`, `close-passes-2-after-*` | The cover 22 seconds before the close ("Closes in 22 seconds") and the same page 30 seconds later ("Lots closing now"), with no reload. |
| `hero-opens-in-2-days-*` | The sale hero's opening line under seven days: "Opens in 2 days 3 hours". |
| `hero-lots-closing-now-*` | The hero of an active sale past its first close: "Lots closing now", with no "This sale has ended". |
| `organisation-dashboard-*` | The organisation dashboard's upcoming sales: "Closes in 2 days 5 hours", "Closes in 42 minutes 8 seconds", "Opens in 3 days", "Lots closing now". |

How they were taken: the pages ran locally against the test API with its Next development indicator hidden. The test API does not yet send `inRoomNow`, and its sales are not in these states, so each shot moved the sale's times or flags locally; none of that is in the code of this change. The hero shots changed only the hero, so the mobile summary bar at the foot of the 375 hero shots still shows the sale's real state. The organisation dashboard shots render the upcoming-sales cards from fixture sales, since the page needs a signed-in organisation. The images are palette-reduced to keep the repository small.

The rule is one function, `saleCloseLine`, in `packages/domain/src/time/sale-close-line.ts`; the client runs the same rule through `useSaleCloseLine`.
