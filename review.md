Verdict: FIX FIRST

# Review: #1605, failed CSV exports land on a page, not raw JSON

Plan: 4.3 PR 1 (CSW-57): Bid web and Account redirect failed exports to an "export unavailable" page.

## What it does

- **Bid web.**
  - `collection/export/route.ts` sends failures to `/collection/export/unavailable` with a 303, keeping the query.
  - A forbidden user goes back to `/collection`.
  - The page (`collection/export/unavailable/page.tsx`) uses `DashboardPage` and lax-style `AccountLoadError`, with "Try again" pointing at the same file. It signs the person in first, with `loginNext` set to the file.
  - The export button navigates with `window.location.assign`, so a redirect does land on the page.
  - The page renders correctly in light and dark at both widths.
- **Account.**
  - `statement.csv/route.ts` redirects failures to `/account/selling/sales/statement-unavailable`, with the Selling header and tabs.
  - Forbidden users go to Overview.
  - The new `salesStatementCsvHref` and `salesStatementUnavailableHref` helpers remove the duplicated query building.

## Findings

1. **Blocking: on Account, the person never sees the "statement unavailable" page.**
   - Where: the Account "Download CSV" control is `<a href={csvHref} download>` (`apps/account/src/components/selling/selling-sales.tsx:189`, unchanged by this PR).
   - Why: with a `download` attribute, the browser treats the response as a download and follows the redirect without navigating.
   - Reproduced in Chromium (Playwright): a `download` link to a URL that 303-redirects to an HTML page. The result: the page stays on the Sales list, and a file named `statement-unavailable.html` is downloaded.
   - So on Account, CSW-57 changes from "a raw text page" to "a stray HTML file and no message". It is not closed.
   - Fix: remove `download` from that link. The route already sends `Content-Disposition` with the file name, so a successful download still saves the CSV. Then add a test that the link has no `download` attribute.

2. Minor: the Account page reuses `SellingLoadError` (`selling-parts.tsx:102`), whose fixed copy says "LAX Shop didn't answer in time… please try again". The redirect also fires when `loadSellingPage` itself is unavailable. "Please" is against the 4.1 copy table. Consider a description prop.

3. Nit: `statement-unavailable/page.tsx:12` sets `title: "Statement unavailable · LAX Account"` by hand, as the other Account pages do. 2.2 PR 3 will move all of them to a template.

4. Note: the Bid page skips the `workspacePageRefusal` check (`collection/export/unavailable/page.tsx`). It shows no data, so that is harmless.

## Tests

The route tests (both apps), the link-helper unit tests and the page render test are at the right layers. The Account route's redirect is tested, but the `download` link above is not.

Account checks: `tsc` passes, `biome check` passes, 1080 tests pass, `next build` passes (`/account/selling/sales/statement-unavailable` is in the route table).

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
