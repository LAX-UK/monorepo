Regenerate with `node scripts/dev/staff-lists-shots.mjs --out <dir>` (real list components, view models and app tokens, sample data).

`{sales|lots}-{list|empty|loading|error}-{1440|375}-{light|dark}.png`

- `list`: a row for every state. Sales: draft, upcoming, live, room paused, ATG live, changed on ATG, not confirmed, bidding closed, ended (settle by hand), cancelled, test sale, a long title. Lots: Draft, Upcoming, Live, on ATG, Sold, Unsold, Withdrawn. Lots tabs carry the Sales words and counts.
- `empty`: an empty tab with its own words (Sales: Live; Lots: Withdrawn).
- `loading`: the route's list skeleton.
- `error`: the list when it could not load; tabs show no counts.
