# Bid admin: what the home page shows now (preview)

Shots for the PR "Bid admin: preview what the lax bid home page shows and why"
(`docs/design/bid-home-featuring.md` section 1, PR F, plus the Coming up picture source line from
`docs/design/bid-home-coming-up.md` PR 3).

`harness/run.mjs` draws Settings > Home page with the real `buildHomeComposition`,
`explainHomePage` and component over made-up fixtures (`harness/scenarios.ts`). Only the network,
the router and `next/link` are stubbed. The Selling picture section below the preview is a plain
stand-in, since this work does not change it. Files are `{state}-{width}-{theme}.png`: 1440 light,
1440 dark, 375 light, 375 dark.

States: `live` (cover, Also live, Bid now with a pinned sale, Coming up picture sources, warnings,
missing featured lots), `upcoming` (Highlights, department-balance pick), `between` (no lot
sections), `unread` (some sales could not be read), `error` (preview failed), `loading`.
