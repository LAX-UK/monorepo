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

## Fixes after review

Branch first merged with `origin/main` (merge `a6ac2594`, no conflicts). All changes are in commit `3e0a307f`.

- Finding 1 (blocking, Account `download` link saves the redirect as a file) -> `selling-sales.tsx`: the "Download CSV" link no longer has `download`. The route's `Content-Disposition: attachment` still saves a good CSV under its own name. Checked in Chromium (Playwright) with a stub server: a plain link to a URL that 303s to an HTML page now navigates to that page, and a plain link to a 200 `attachment` response still downloads (`sales.csv`) and leaves the page in place. New `selling-sales.test.tsx` asserts the link points at the statement and has no `download` attribute.
- Finding 2 (minor, "please" and LAX Shop-only copy) -> `SellingLoadError` takes an optional `description`, defaulting to the current copy so other Selling pages are unchanged. The statement page passes "Nothing has changed. Try again in a moment.", which is true for both a LAX Shop and a session outage and follows the 4.1 copy table.
- Finding 3 (nit, hand-written title) -> not changed; 2.2 PR 3 moves all Account titles to a template.
- Note 4 (Bid page skips `workspacePageRefusal`) -> not changed; the page shows no data.

Checks after the fix (branch merged with main):
- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes, `vitest run --maxWorkers=2` 1566 files, 10,488 passed (10 skipped), `next build` passes (`/collection/export/unavailable` in the route table).
- `apps/account`: `tsc` passes, `pnpm lint` (biome) passes, `vitest run --maxWorkers=2` 122 files, 1,081 passed, `next build` passes (`/account/selling/sales/statement-unavailable` in the route table).
- `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:datetime`, `lint:test-mocks`, `lint:deps` pass; `biome check .` has no errors (3 warnings already on main).
- Playwright (throwaway route, not committed): the Account notice inside `AccountShell` with the new copy at 1280px and 375px in light and dark. Teal Account chrome, warning tone, no horizontal scroll.

## Final recheck

Verdict: SHIP

Checked PR head `3e0a307f` merged with the current `origin/main` (`2bea18bc`). The merge is clean. Plan reference: phase-4 fix plan, 4.3 PR 1 (CSW-57), plus rule 4 (one accent per product) and the 4.1/4.4 copy rules.

### Findings from the review

- **Finding 1 (blocking): fixed.**
  - `selling-sales.tsx`: "Download CSV" is now a plain `<a href={salesStatementCsvHref(period)}>`, with no `download` attribute. A comment explains why.
  - `selling-sales.test.tsx` asserts that the link has no `download` attribute.
  - Rechecked in Chromium (Playwright) with a stub server:
    - A plain link to a URL that 303s to an HTML page navigates to that page.
    - A plain link to a 200 `Content-Disposition: attachment` response downloads `sales.csv` and leaves the page where it was.
  - So a failed Account statement now lands on `statement-unavailable`, and a good one still downloads.
- **Finding 2 (minor): fixed.**
  - `SellingLoadError` takes an optional `description`. The default is the old text, so other Selling pages are unchanged.
  - The statement page says "Nothing has changed. Try again in a moment." It has no "Please" and doesn't name LAX Shop, so it is true for a session outage too.
  - None of the new copy in this PR contains "please". The only "please" left in the diff is the existing default, moved as it is.
- **Finding 3 (nit, hand-written title): unchanged, as agreed.** 2.2 PR 3 owns Account titles.
- **Note 4 (Bid page skips `workspacePageRefusal`): unchanged, as agreed.** The page shows no data. The export route still refuses and sends the person back to `/collection`.

### Plan rules

- **4.3 PR 1:** failed exports in Bid web and Account now redirect (303) to an "export unavailable" page.
  - The query or period is kept, so "Try again" asks for the same file.
  - A forbidden person goes to `/collection` in Bid and to Overview in Account.
  - Signed-out behaviour:
    - Bid: the person goes to the unavailable page, whose guard signs them in and returns them to the file.
    - Account: unchanged (login, then back to Sales).
- **One accent per product:** every element's computed colours were scanned in light and dark.
  - Account uses only teal: `#0f766e` in light and `#2dd4bf` in dark, on the active tab, the Sign in button and the logo mark. There is no navy.
  - Bid's page has no navy and no teal. The primary "Try again" is ink (`#181a1a` light, `#ededeb` dark), as the plan's CTA rule says.
  - The only teal-like pixels on the Bid page came from the TanStack Query devtools button, which only exists in dev.
- **Fonts:** only Montserrat (titles) and Outfit (body).
- **Shared elements:** none is restyled. Both pages reuse each app's existing error component (`AccountLoadError` in Bid, `SellingLoadError` in Account).

### Screenshots

Taken with Playwright from throwaway harness pages under `next dev` (not committed): Account inside `AccountShell` with the Selling header and tabs, and Bid in `DashboardPage` at client density. Each was shot at 1280px and 375px, in light and dark.

- Every page renders correctly.
- No page scrolls sideways at 375px.
- At 375px, Bid's actions stack full width.
- Account's dark mode uses the dark warning tone.

### Checks run (on the PR head merged with main)

- `apps/account`: `pnpm lint` (biome) passes, `pnpm typecheck` passes, `vitest run --maxWorkers=2` 122 files and 1,081 tests pass, `next build` passes (`/account/selling/sales/statement-unavailable` is in the route table).
- `apps/web`: `pnpm lint` (biome plus the app's guardrail scripts) passes, `pnpm typecheck` passes, `vitest run --maxWorkers=2` 1,577 files and 10,541 tests pass (10 skipped), `next build` passes (`/collection/export/unavailable` is in the route table).

### Regressions

None found.

- Successful downloads are unchanged: the same CSV body and `Content-Disposition`.
- `SellingLoadError`'s default copy is unchanged for its other callers.
- The `selling-routes` helpers only replace the inline query building that the Sales page had before.

### Remaining (not blocking)

- The Account route builds redirects from `request.url`. The sign-in redirect in the same file already did this before the PR. Other Account routes use `container.config.publicOrigin`. Worth aligning later if Account ever runs behind a proxy that rewrites the Host header.
- No end-to-end run with a signed-in seller on the test stack, as the PR says.
