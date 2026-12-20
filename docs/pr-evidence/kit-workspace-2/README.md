# Account switcher, organisations and figures: before and after

Real-page shots from `scripts/real-page-shots.mjs`-style runs at 1440 and 375, light and dark:
`before/` is `origin/main`, `after/` is this branch. The seeded local stack (Postgres, Redis, API,
auth app) and the seeded Northbank Gallery owner and buyer accounts were used. The routes are the
`ws2-*` ones listed in `summary.md`. They were run with a local copy of the script that adds those
routes (an account-opened fixture, a held server action for the "switching" state and two dialog
steps); the script in this branch is unchanged, so the other pull request's routes do not conflict.

## What the shots show

| Shot | State | Result |
|---|---|---|
| `ws2-switching` | Account switcher open, a switch to another account held in progress | Same on screen (68 to 72 anti-aliasing pixels differ on the frozen busy ring; no layout change). 375 byte-identical. |
| `ws2-no-access-switching` | "Switch account" trigger busy with the list open | Byte-identical except the 1440 dark shot, where the only difference is the cookie banner that appeared in the second pass (bottom band, y 815 to 899). |
| `ws2-no-access` | Same screen, idle | Byte-identical, all four. |
| `ws2-home` | Counts and figures on Home | Identical content; the only difference is the first-visit cookie banner at the foot of the 1440 light shot of the second pass. |
| `ws2-organisation` | Organisation Profile for Northbank | Byte-identical, all four. |
| `ws2-buyer-agents` | Who can bid, with amounts | The first 800 rows of the 1440 light shot are pixel-identical; the page height differs between the two passes (capture height, not content). The others are byte-identical. |
| `ws2-limit-dialog` | Set or change the organisation limit dialog | Byte-identical, all four. |

Strings checked by tests rather than shots: the buyer agent authorisation amounts, the limit text in
the change-limits form, the "most you could bid" figure and the portfolio totals (see the output
tests added to the touched files).

## Not shown, and why

- **KPI row.** `KpiRow` is not rendered by any page (it is only exported and used by one component
  test), so there is no real page to shoot. It now draws kit metric cells; this is invisible on every
  page today.
- **Organisation timeline.** Reverted (see the pull request): the read-only `Stepper` changed the look,
  so no after shots are kept.
- **Buyer agent "Change limits…" form.** The route could not reach the button on the seeded
  organisation (no authorisation to change), so no shot; the amount text is covered by tests.
- **Seeded organisation in setup** (`ws2-organisation-setup`): the seeded organisation cannot be opened
  from the account list, so it was skipped.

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
