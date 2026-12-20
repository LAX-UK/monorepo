# Account switcher and figures: before and after

Real-page shots from `scripts/real-page-shots.mjs` at 1440 and 375, light and dark: `before/` is
`origin/main`, `after/` is this branch. The seeded local stack (Postgres, Redis, API, auth app) and
the seeded Northbank Gallery owner account were used. The three routes are listed in `summary.md`;
they were run with a local copy of the script that adds them (a held server action, a tall viewport,
the limit dialog opened), so the script in this branch is unchanged. Every shot was opened and the
before and after compared by eye.

Local data for these shots: Northbank Gallery has a bidding limit of 25,000.50 and six of its works
are in two live sales, so the counts and the limit have a value to show.

## What the shots show

| Shot | State | Result |
|---|---|---|
| `ws2-no-access-held` | The no-access page with the account list open and a switch to Northbank Gallery held in progress: the "Switch account" trigger shows its busy mark and the Northbank row reads "Switching…" | Same on screen in all four. The files differ by a few pixels because the frozen busy ring stops at a different angle. |
| `ws2-home` | Organisation Home, the whole page: "At a glance" shows "6 works" and its estimate, the two upcoming-sale cards show "4 works" and "2 works", and "Consignments by stage" shows the counts | Byte-identical, all four. |
| `ws2-limit-dialog` | "Change the bidding limit" for an organisation that already has a limit: the field reads the current value, 25,000.5 | Byte-identical, all four. |

Strings checked by tests rather than shots: the buyer agent authorisation amounts, the "most you could
bid" figure and the portfolio totals (read from the stored decimal strings, with a malformed amount
skipped).

## Not shown, and why

- **KPI row.** Not rendered by any page; it was only exported and used by one component test, so it
  is removed rather than migrated.
- **Organisation timeline.** Reverted (see the pull request); no shots are kept.

## Home start-up JavaScript

`scripts/route-js-size-report.mjs` with the CI size-build settings, `origin/main` against this branch,
lax bid Home (`/(marketing)/(home)/page`), gzip bytes:

| | main | branch | change |
|---|--:|--:|--:|
| Home start-up scripts | 407,649 | 407,647 | -2 |

This is 1 byte outside the plus or minus 1 byte rule. I could not trace it to a file: none of the
changed app files is in Home's module graph (checked by following imports from the Home entry
files), and builds with each of these groups put back to `main` (the two switcher files; the chart;
the limit dialog and the two buyer agent files; the key figures files; the organisation page and KPI
files; and everything except the switcher and chart) all gave the same -2. The `main` build measured 407,649. It looks like a shared runtime-map effect of any change to client code in
`apps/web` rather than one file. Reviewers should decide whether to accept the 2 bytes.
