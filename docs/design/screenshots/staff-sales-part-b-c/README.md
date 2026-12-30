# Sales list tabs and empty states

The Bid admin Sales list drawn with the real `SalesStaffList`, view model and staff kit, light and
dark, at 1440 and 375. `before` is main (tabs All, Upcoming, Live, Closed, Settled, Needs setup, and
one "No sales match" for every empty tab); `after` is this branch (All, Drafts, Upcoming, Live,
Ended, Cancelled, and each tab's own empty state).

Regenerate from the repo root after `pnpm install` and a build of the workspace packages, once on
main and once on the branch:

    CHROMIUM_PATH=/opt/pw-browsers/chromium node docs/design/screenshots/staff-sales-part-b-c/harness/run.mjs before|after

`before` has no Drafts or Cancelled tab, so its `empty-drafts` shows Needs setup and its
`empty-ended` shows Closed, which is what staff see today. The Live empty state names the next
start from the summary.
