# Sale close line wording

Screenshots of the Bid home page with the new close lines, at 1440 and 375 pixels wide, light and dark.

| File | Shows |
| --- | --- |
| `cover-<width>-<theme>.png` | The home cover of a hybrid sale whose saleroom session is running: "In the room now". |
| `live-now-<width>-<theme>.png` | The "Live now" tabs: "In the room now" with the room icon, and "Closes in 1 day 14 hours" with the clock. |
| `final-hour-live-now-<width>-<theme>.png` | The same tabs in the final hour: "Closes in 42 minutes 4 seconds", counting seconds, in the warning tone with the clock icon. |

How they were taken: the page ran locally against the test API. The test API does not send the new `inRoomNow` field until this change is deployed, so for these shots the local page marked the Winter Evening Sale as running in the room, and moved the other sale's close to 42 minutes ahead for the final-hour set. Neither adjustment is in the code of this change.

The rule is one function, `saleCloseLine`, in `packages/domain/src/time/sale-close-line.ts`.
