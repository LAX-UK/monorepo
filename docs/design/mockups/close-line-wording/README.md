# Sale close line wording

Screenshots of the close line on the Bid home cover and the "Live now" tabs: one 1440 light and one 375 dark shot per state. File names end `-<width>-<theme>.png`.

| File | Shows |
| --- | --- |
| `lots-close-from-cover-*` | A close more than seven days away: "Lots close from Sun 20 Dec, 00:21 GMT". |
| `within-a-week-cover-*` | Within seven days: "Closes in 1 day 14 hours". |
| `final-hour-*` | The final hour: "Closes in 42 minutes 8 seconds", counting seconds, in the urgent tone in the tabs. |
| `closing-now-*` | An online sale past its first close: "Lots closing now". |
| `in-the-room-*` | A hybrid sale whose saleroom session is running: "In the room now" with the room icon. |
| `atg-cover-*` | A sale run on ATG: the date only, "Lots close from Fri 11 Dec, 00:21 GMT". |
| `close-passes-1-before-*`, `close-passes-2-after-*` | The cover 22 seconds before the close ("Closes in 22 seconds") and the same page 30 seconds later ("Lots closing now"), with no reload. |

How they were taken: the pages ran locally against the test API with the Next development indicator hidden. The test API's sales are not in these states, so each shot moved the sale's times or flags locally; none of that is in the code of this change. The images are palette-reduced to keep the repository small.

The rule is one function, `saleCloseLine`, in `packages/domain/src/time/sale-close-line.ts`; the client runs the same rule through `useSaleCloseLine`.
