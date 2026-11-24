Verdict: SHIP

# Review of PR #1661: Bid's root, client and task 404s are the family not-found page (IDS-33, CSW-45)

Reviewed head `9a1d96c4`, merged locally onto `origin/main` at `2167ab99` with no conflicts. The PR branch was not changed.

## Does it match the plan and the audit?

Yes. Plan group 4.2, PR 2 says: "Bid web: root, client and task 404s on `MarketingNotFound` (IDS-33, CSW-45)". The audit fixes are:

- IDS-33: every client 404 renders `MarketingNotFound` with "We can’t find that page" and links that fit where you are. The "404" kicker and the lot and sign-in headings go. Staff keep `NotFoundState`.
- CSW-45: the task copy becomes "We can’t find that page" with Sign in.

What the PR does:

- **Root** (`app/not-found.tsx`): renders `PageNotFound kind="page"` with search, inside its own `main#main-content`. It has no header offset, which is right because the root layout has no site header.
- **Client** (`DashboardNotFound`): renders `MarketingNotFound`. The first link is still the account's home ("Back to My bids", or "Back to Home" for an organisation), then "Search lots".
- **Task** (`(task)/not-found.tsx`): "We can’t find that page", then "Sign in" as the primary action and "Go to the LAX Bid home page".
- The staff 404s are untouched (`admin/not-found.tsx`, shop-admin), as the plan says.
- `AppNotFound`, `SegmentNotFound`, `NOT_FOUND_PRESETS` and the `AppNotFound` test are deleted. On the merged tree, `git grep` finds no other users and no leftover old headings ("left the saleroom", "sign-in link isn't", "That page doesn't exist", "404 · Bid") outside the negative assertions in the new tests.
- The one e2e that waited for "That page doesn't exist" (`org-roles-sell-another-like-this.spec.ts`) now waits for the new heading, with a curly apostrophe that matches the copy.

## Owner rules

| Rule | Result |
|---|---|
| One LAX identity | The family `MarketingNotFound`, the same one Shop, lax.art, Account and Bid's public 404 use. |
| Navy only on Bid | No accent added. The actions use the kit's ink primary and secondary: rgb(24,26,26) on white in light, rgb(237,237,235) in dark. |
| Montserrat and Outfit only | The h1 computes to Montserrat. The body is Outfit. |
| lax.art logo | Not touched. |
| Established design | Same layout as Bid's existing public 404. |
| No unintended visible change | The visible change is the one the plan lists ("low to medium": these three 404s change design and wording). The public 404s are unchanged, because `belowSiteHeader` defaults to `true`. |
| Copy | Curly apostrophes, sentence case, UK English. It matches the family voice. |

## Accessibility

- Each page has exactly one `main` and one `h1`, checked in the browser for all three. The search form and its field are named "Search by artist, title or sale".
- The new jsdom axe checks (WCAG 2.2 AA tags, contrast left to the browser) pass for root, task and client.
- The link order is right. Each page's primary action comes first, except the root, where search comes first because the visitor's intent is unknown.

## Screenshots

Captured at 1280px light, 1280px dark and 375px light and dark, in Chromium against `next dev` on the merged tree with Bid's real CSS and fonts. The three 404s can't be reached by URL, because unknown addresses go to `(unmatched)` → the public 404 and no task route calls `notFound()`. So I mounted them on a temporary, uncommitted route. The client 404 was mounted without the workspace shell.

- No horizontal scroll at 375px (`scrollWidth` 375 on all 12 shots).
- On a phone the actions stack full width (335px).
- The ticket drawing sits on the plate, and dark mode inverts correctly.
- Screenshots aren't committed (public repo, and no binary review artefacts).

## Tests and gates (run on the merge with `origin/main`)

- `vitest run src/app/not-found.test.tsx src/components/dashboard src/components/not-found src/lib/ui "src/app/(marketing)" src/components/app --maxWorkers=2`: 67 files, 357 tests pass.
- `tsc --noEmit` (apps/web): passes.
- `pnpm build` (apps/web, production): passes.
- `biome check` on the changed files: clean.
- Guardrails: `lint:ui-guardrails`, `client-boundary`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `deps`, `layers`, `datetime`, `staff-legacy-shell` and `e2e-tags`: all pass.
- `pnpm install --frozen-lockfile` passes. The `axe-core` devDependency and its lockfile entry merge cleanly with current `main`.
- Playwright e2e was not run (it needs the full stack). The one affected spec was read and is correct.

## Code quality

- Clean and smaller: 245 lines removed, 142 added.
- The new kinds are two rows in the existing `NOT_FOUND_COPY` table, the open/closed pattern the file already documents.
- `DashboardNotFound` adds the account's home link to the shared copy, so the copy table stays free of session state.

## Non-blocking notes (follow-ups, not for this PR)

1. `NOT_FOUND_COPY.account` is a `NotFoundKind`, so `<PageNotFound kind="account" />` would render without the account-home link the row's comment relies on. The `documentTitle` and `search` fields of the `account` and `task` rows are also never read. That's harmless, but the type could be narrowed later.
2. The `(task)` layout's header still shows "Back to gallery" (`task-route-header.tsx:23`). This PR removes that phrase from the 404s but not from the header. That's out of scope, and worth a row under 5.1 copy.
3. The root 404 renders in the root layout with no site chrome (no LAX Bid logo). That was true before this PR too. It's reached only by a `notFound()` with no nearer boundary, so it's rare.
4. As the PR body says, the task 404 isn't reachable by an unknown URL today (those go to `(unmatched)`). It's still the right boundary to keep.
