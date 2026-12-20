# Account switcher, organisations, workspace and buyer agents: screenshots

Real pages, before (`main`) and after (this branch), captured with `node scripts/real-page-shots.mjs`
against a local stack seeded with `db:seed:local` and `db:seed:demo-full` (fixture people and
organisations only). Files are named `<before|after>-<screen>-<width>-<theme>.png`, at 1440 and 375,
light and dark. The "before" pass ran the same routes with this branch's app source stashed.

| Screen | Route | State |
| --- | --- | --- |
| `account-switcher` | `/home` (Northbank Gallery in use) | switcher open: popover at 1440, sheet from More at 375 |
| `account-switcher-focus` | same | switcher open, an account row reached with Tab (focus-visible) |
| `organisations` | `/organisations` | the person's accounts |
| `organisation` | `/organisation` | an organisation page |
| `shell` | `/home` | workspace shell (sidebar and phone tab bar) |
| `no-access` | `/no-access?next=/team` | the no-access screen, with Switch account |
| `buyer-agents` | `/team/bidding` | list with two authorisations |
| `buyer-agents-empty` | `/team/bidding` | "No buyer agents yet" (organisation owner with no agents) |

## Differences before to after

- Every screen is pixel-identical at all sizes. The only differing file is
  `account-switcher-focus-375-light` (a 375 light capture of the open sheet), compared by bytes; nothing
  in that area changed, so treat it as capture noise.

## Not captured

- Switching in progress (the spinner) and the switch confirmation: the spinner files are left out of
  this PR (see "Left out, and why" in the PR description), and the confirmation page needs a cross-site link.
- Workspace tabs with a 99+ badge: the badge change is left out (see the PR description).
- Buyer agent authorisation dialog: no change in this PR.

Fixture set-up: the signed-in buyer opens Northbank Gallery (or, for the empty state, a seeded
organisation owner opens Crowley Arts Foundation) through "Your organisations", as a person would;
nothing in session, cookie or redirect code is touched.
