Verdict: SHIP

# Review: #1597, keep the main landmark on the crash page

Plan: the landmark part of 4.1 PR 3 (Wave 0, "Crash page landmark"). This PR closes CSW-41.

## What it does

`apps/web/src/components/app/global-error-shell.tsx:18-25`: `<main id="main-content">` loses `role="alert"`. The eyebrow, heading and message now sit in an inner `<div role="alert">`, and the actions stay outside the live region. That is exactly the audit's fix.

## Findings

No blocking findings.

- Out of scope and still open: the shell still renders `lang="en"` (IDS-30) and Tailwind classes with no stylesheet (CSW-40). Both belong to the later `GlobalErrorPage` adoption PR, so this PR is right not to touch them.

## Tests

`global-error-shell.test.tsx` checks that the landmark has no role, that the alert is inside main, and that the buttons are outside the alert. Mocking `console.error` for the nested `<html>` is acceptable.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
