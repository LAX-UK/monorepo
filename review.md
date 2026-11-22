Verdict: SHIP

# Review: #1585, install Bid as "LAX Bid" from a branding manifest

Plan: 2.1 PR 1 (IDS-1). This PR closes IDS-1.

## What it does

- `apps/web/src/app/manifest.ts:16-52` generates the manifest from `SITE_NAME` and `SITE_SHORT_NAME` ("LAX Bid", `packages/branding/src/site.ts:5-6`). The old `public/manifest.json` is deleted.
- `apps/web/src/app/layout.tsx:62`: the `manifest: "/manifest.json"` entry is removed. Next adds `<link rel="manifest" href="/manifest.webmanifest">` itself, and `/manifest.webmanifest` is served (checked on the dev server).
- `apps/event/public/favicons/site.webmanifest:2-3`: the event manifest is renamed too, as the plan asks.
- The middleware matcher (`apps/web/src/middleware.ts:207`) skips any path with a dot, so the new URL is public like the old one.
- No other file refers to `/manifest.json`.

## Findings

No blocking findings.

- Nit: `orientation: "portrait-primary"` is kept. That is right for this PR, because IDS-11 drops it in 2.2 PR 5.
- Nit: `theme_color` and `background_color` keep the old values (#121414 and #ffffff), now read from tokens.

## Tests

`manifest.test.ts` is a unit test at the lowest useful layer. It checks the product name, and that no legal entity name appears anywhere in the manifest.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
