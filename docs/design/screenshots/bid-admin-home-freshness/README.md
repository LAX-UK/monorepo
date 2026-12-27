# Bid admin Home: freshness proof shots

The live strip, KPI band and charts drawn by the real components, each inside the real
`HomeRefreshZone`, with sample figures. The page's clock is Playwright's, so the real timers run.
Plan: `docs/design/bid-admin-home.md` (H25, PR 9).

Regenerate: `LAX_SHOTS_CHROMIUM=<chromium> node scripts/dev/home-freshness-shots.mjs`
(after `pnpm install` and a build of the workspace packages the web app imports).

Files are `freshness-<state>-<width>-<theme>.png`, for widths 1440 and 375 and themes light and dark.

| State | What it shows |
| --- | --- |
| `fresh` | Just drawn: captions say nothing about age |
| `stale` | Two minutes on: "· updated 14:32" after each caption |
| `refreshing` | Five minutes on, a slow read in flight: "· updated 14:32 · refreshing", figures unchanged |
| `error` | A refresh failed: figures kept, "Couldn't refresh · showing 14:32 · Try again" |

16 files in all.
