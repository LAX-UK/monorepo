# Bid admin Home: live strip countdown proof shots

The real live strip with three sample sales: a lot closing now ("Lot 17 of 180 · closing now"), a
first lot 42m 08s away (seconds show through the final hour) and one 3h 28m away (minutes). The
page's clock is Playwright's, so the real timers run. `start` is the first paint; `ticked-10s` is
ten seconds on, where the seconds have moved and nothing else has. Plan:
`docs/design/bid-admin-home.md` (H25, PR 9).

Regenerate: `LAX_SHOTS_CHROMIUM=<chromium> node scripts/dev/home-live-countdown-shots.mjs`
(after `pnpm install` and a build of the workspace packages the web app imports).

Files are `live-countdown-<scene>-<width>-<theme>.png`, widths 1440 and 375, light and dark: 8 files.
