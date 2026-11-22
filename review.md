Verdict: SHIP

# Review: #1590, name the Bid logo "LAX Bid" and the account "LAX Account"

Plan: 2.1 PR 2 (IDS-2, and the web part of IDS-4). This PR closes IDS-2 and the IDS-4 web part.

## What it does

- `apps/web/src/components/layout/lax-logo.tsx:72`: the default `imageAlt` is now `SITE_SHORT_NAME` ("LAX Bid"), the same label as the lockup kit. No caller passes its own `imageAlt`.
- `lax-logo.tsx:159`: the text-fallback tagline reads `legalEntityFor("bid").name`, not the non-existent "London Auction House Ltd". Its classes are unchanged.
- `apps/web/src/app/(task)/verify-email/page.tsx:153` reads "your LAX Account is secured", from `LAX_PRODUCT_NAMES.account`.
- The browser check confirms the header logo's alt text is "LAX Bid".

## Findings

No blocking findings.

- Note: the IDS-2 text-fallback path (`imageSrc=""`) is still on the plan's verify-on-test list. The test covers it in code.

## Tests

`lax-logo.test.tsx` checks the alt text on every image, and that the fallback shows the operating company and never "London Auction House".

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
