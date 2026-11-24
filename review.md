Verdict: FIX FIRST

# Review of PR #1670: Shop unknown artist answers 404 (CSW-44)

Reviewed head: `38fa3eae5` (branch `fix/shop-artist-slug-404`), against `origin/main` at `d2b232569`.

## Plan and audit match

- Plan group 4.2, PR 1: "Shop: remove `artists/[slug]/loading.tsx`, or add an existence-check layout, plus a `page-status` test (CSW-44)". The PR takes the first option and adds the test. That matches the plan and the audit row's fix column.
- Removing the file is the right choice over Bid's existence-check layout. It's smaller, it matches Shop's own `artworks/[slug]`, which has no loading file, and it follows the "Loading skeletons only on list routes" rule.
- The † check (`curl -I` on test) is still open. The PR body says so. Run it after deploy, as plan section "Checks on test" asks.

## Blocking

1. **The new guard doesn't check the app root's `loading.tsx`.** In `apps/shop/src/app/page-status.test.ts`, `appDir` comes from `fileURLToPath(new URL(".", import.meta.url))`, which ends in `/`. The ancestor loop stops at `dir.startsWith(appDir)`. `dirname()` gives `.../app` with no trailing slash, so `apps/shop/src/app/loading.tsx` itself is never checked. I confirmed this: I added an empty `apps/shop/src/app/loading.tsx` and the test still passed (2/2). A root loading boundary is the likeliest way to bring the soft 404 back, because it wraps every slug route, so the guard misses the main case it exists for. lax.art's original (`apps/art/src/lib/seo/page-status.test.ts`) uses `new URL("../../app", …)`, with no trailing slash, so it does check the root. The test's docblock says "outside every loading boundary".
   - Fix: build `appDir` without the trailing slash, for example `fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "")` or `dirname(fileURLToPath(import.meta.url))`. Then check that the loop also tests `appDir` itself. A test case that fails with a root `loading.tsx` would prove it.

## Non-blocking

- `isPrivate` only excludes `account/`. Other `[param]` pages under `account/orders/[orderId]` are excluded correctly. `merchandise/[slug]` and `categories/[slug]` are covered too, which is good.
- The "are found" assertion names only two routes. It could also assert `merchandise/[slug]` and `categories/[slug]`, so dropping either from the scan gets noticed.
- The test duplicates lax.art's `pages()` walker. That's acceptable for a test file in a different app; a shared test util isn't worth a package dependency.

## Checks run (on the PR head)

- `apps/shop`: `vitest run --maxWorkers=2`: 131 files, 813 tests pass.
- `tsc -p tsconfig.json --noEmit`: pass.
- `next build`: pass. `/artists/[slug]` is still dynamic (ƒ).
- `biome check` on the new test: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:brand-name`, `lint:client-copy`, `lint:test-mocks`: all pass.
- I didn't reproduce the 404 at runtime myself. I relied on the PR's local `curl` evidence and on Next's streaming behaviour, which is documented.

## Visual, a11y and owner rules

- No visual change to the not-found page. The only behaviour change is that the catalogue skeleton no longer flashes while a real artist page loads, and this was intended. No new screenshots are needed.
- No fonts, accents, logo or copy are touched. `ShopRouteLoading variant="catalogue"` is still used by the list routes, so nothing is orphaned.

## Overlap with open PRs (#1657 to #1669)

- No shared files. #1657 edits `artists/[slug]/not-found.tsx`, and #1668 edits `merchandise/(index)/loading.tsx`, a list route that isn't an ancestor of `[slug]`. I merged #1670, #1668 and #1657 together locally: the merge is clean and `page-status.test.ts` still passes.
