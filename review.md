Verdict: FIX FIRST

# Review: PR #1656 — hosted error pages offer Contact support and use curly apostrophes (IDS-36, CSW-61)

Reviewed head `435f1e52` against `origin/main` `1edf444b`. It merges cleanly. This review did not change the PR branch.
Plan: `phase-4-fix-plan.md` 4.2, PR 4.

## Summary

This is a good, contained change in `packages/auth/src/hosted-auth/error-page.ts`:
- Both hosted error builders now share one `errorPageActions(view)`. It gives "Start again" (primary) and a new
  "Contact support" (`btn-secondary`, the hosted kit's existing class), pointing at `view.config.contactUrl`, which the
  runtime already uses for its own "contact us" failure action. Both URLs are escaped.
- The titles and messages switch to curly apostrophes, so they no longer render as `&#39;`.
- The `packages/auth` tests cover every status (400, 401, 403, 404, 429, 500) and the link-error codes.

One blocker: **the `apps/auth` tests that assert the old strings were not updated**, so CI's `test` job fails.

## Findings

1. **Blocking: 4 tests in `@auction/auth-app` fail** (CI job `test`, reproduced locally):
   - `apps/auth/src/routes/account-action.routes.test.ts:222`, `:236` and `:243` expect `We couldn&#39;t finish that` and
     `We couldn&#39;t complete that`.
   - `apps/auth/src/container/link-endpoints-closed.test.ts:284` expects `We couldn&#39;t finish that`.

   Update them to the curly forms (`We couldn’t finish that` and `We couldn’t complete that`). A repo-wide
   `git grep "&#39;"` in tests finds one more, at `packages/auth/src/hosted-auth-html.test.ts:436` (the password hint).
   That one belongs to another page, which this PR does not change, so it is correct to leave it.
2. **Should consider: "Contact support" goes to Bid's `/contact`** (`contactUrl` = `${bidOrigin}/contact`), including
   for Shop, lax.art and Account sign-ins. This is the existing config, which the runtime's own "contact us" link and the
   two-step help page also use, so the PR is consistent. Under "one LAX identity", the hosted sign-in is LAX Account's
   page. If LAX Account gets its own help or contact page, `contactUrl` should move there in one place. That is not for
   this PR.
3. **Nit: `rel="noopener"` without `target`** does nothing. It matches the two-step help page's link, so keep the two
   consistent or drop it from both.
4. **Nit:** the remaining straight apostrophes in other hosted pages (for example the password hint) are for the
   apostrophe lint PR (5.1, PR 5).

## Owner rules

| Rule | Result |
| --- | --- |
| One LAX identity | OK. LAX Account lockup and footer, unchanged |
| Accent | OK. Teal primary ("Start again") is LAX Account's own. "Contact support" is the neutral outlined secondary. No navy |
| Fonts | Montserrat heading, Outfit body (computed in Chromium) |
| Established design | OK. Only the second action is added, using the existing `btn-secondary` style and the existing `auth-form` stack |
| Copy | Curly apostrophes, "Contact support" as Bid and Account already say it |

## Accessibility and screenshots

I rendered `buildHostedErrorHtml(404)` and `buildHostedLinkErrorHtml("email_doesn't_match")` with the hosted
stylesheet in Chromium, light and dark, at 1280px and 375px:
- **Light:** a teal "Start again", then an outlined "Contact support", both full width and 44px.
- **Dark:** the same layout on the dark panel. Text and border contrast hold.
- **375px:** scroll width is 375, so there is no horizontal scroll.
- **axe-core (WCAG A and AA, contrast included):** no violations in light or dark.

The lockup image did not load in my file-based harness, which is a harness path issue and not caused by the PR. The
captures were taken in the review sandbox and are not committed.

## Commands run (at `435f1e52`)

- `packages/auth`: build OK. `vitest run --maxWorkers=2 src/hosted-auth src/hosted-auth-html.test.ts`: 29 files,
  376 tests pass. `tsc --noEmit`: clean.
- `apps/auth`: `vitest run --maxWorkers=2 src/routes/account-action.routes.test.ts src/container/link-endpoints-closed.test.ts`:
  **4 failed**, 52 passed (finding 1).
- CI on `435f1e52`: **`test` fails** (`@auction/auth-app#test`), and so does `ci-result`. `browser-gates` was still
  running when this review was written.

## What to do

Update the four `apps/auth` assertions (1), get CI green, and ship.

## Fixes after review

On `fix/hosted-error-pages-support`, now at `2ce39e74`.

1. **Blocking, the 4 `@auction/auth-app` tests:** fixed by `9df9c6cf`. `account-action.routes.test.ts` and
   `link-endpoints-closed.test.ts` expect the curly forms. The password hint's `&#39;` in
   `hosted-auth-html.test.ts` stays, as the review says.
2. **"Contact support" always went to Bid:** fixed by `2ce39e74`. `buildHostedAuthPageConfig` now takes
   `contactUrl` from `hostedContactUrl(flow.product, capabilities)`, the same product context that gives
   "Start again" its URL:
   - LAX Shop and Shop Admin go to Shop's `/contact`, which Shop redirects to `/help#contact`.
   - lax.art goes to `lax.art/contact`, and Bid to Bid's `/contact`.
   - LAX Account and unknown clients go to the family contact page on Bid, where Account's own Help page also links.

   The two-step help page now reads `view.config.contactUrl` instead of building Bid's URL itself, and the
   runtime "Contact us" link already read it. So all three Contact support links agree. `view.test.ts` covers
   each client.
3. **Nit, `rel="noopener"` without `target`:** dropped from both Contact support links (error pages and
   two-step help), so they stay consistent.
4. **Nit, other straight apostrophes:** left for the apostrophe lint PR, as the review says.

Checks run on `2ce39e74`:
- `packages/auth`: vitest `--maxWorkers=2` passes 66 files and 696 tests. Build and `typecheck` (server and browser) pass.
- `apps/auth`: vitest `--maxWorkers=2` passes 137 files and 1,687 tests, with 27 files and 188 tests skipped as on
  main. `typecheck` passes.
- `biome check` and every root `lint:*` script pass, `lint:route-js-budget` included.
- Screenshots in Chromium at 1280px and 375px, light and dark, of the 404 page from a Shop sign-in and of the
  "That account doesn’t match" page from lax.art:
  - "Contact support" is an outlined button under the teal "Start again". Its `href` is Shop's or lax.art's
    `/contact`, and it has no `rel`.
  - Scroll width equals the viewport, so there is no horizontal scroll.
  - Nothing else in the layout changed.
  - The captures are not committed.
- The PR body is updated.

## Final recheck

Verdict: SHIP

Rechecked head `2ce39e74` on `fix/hosted-error-pages-support`. It still merges cleanly onto current `origin/main` (`cb97882d`). This recheck did not change the PR branch.

| Item | Evidence | Result |
| --- | --- | --- |
| 1. Blocking: 4 `@auction/auth-app` tests | `account-action.routes.test.ts` and `link-endpoints-closed.test.ts` expect the curly forms. Locally, `apps/auth` vitest `--maxWorkers=2` passed 137 files and 1,687 tests, with 27 files and 188 tests skipped because they need a DB, the same as main. `packages/auth` passed 66 files and 696 tests. CI `test` passed on this head. | Fixed |
| 2. Contact support goes to the originating product | `hostedContactUrl(flow.product, capabilities)` in `view.ts` sends Shop and Shop Admin to `shopOrigin/contact`, lax.art to `artOrigin/contact`, and Bid, Account and unknown clients to `bidOrigin/contact`. The targets exist: `apps/art/src/app/contact/page.tsx` is lax.art's page, and `apps/shop/next.config.ts` redirects `/contact` to `/help#contact`. All three Contact links read the one `config.contactUrl`: the error pages (`error-page.ts:25`), two-step help (`pages/two-factor-help.ts:25`) and the runtime link (`browser/runtime-controller.ts:197`). `view.test.ts` covers six client IDs. In rendered pages, the Shop 404 gives `https://shop.lax.test/contact`, the lax.art "That account doesn’t match" page gives `https://lax.art.test/contact`, and the Account 500 gives `https://lax.bid.test/contact`. | Fixed |
| 3. Nit: `rel="noopener"` | Neither Contact link has a `rel` attribute, checked in the rendered DOM. | Fixed |
| 4. Nit: other straight apostrophes | Left for the apostrophe-lint PR, as agreed. | Deferred, fine |

Gates run on `2ce39e74`:
- `pnpm install --frozen-lockfile`: OK.
- The dependency build for `@auction/auth-app` passed.
- `typecheck` passes in `packages/auth` (server and browser) and in `apps/auth`.
- `biome check` on the 8 changed files is clean.
- **GitHub CI on `2ce39e74` is all green.** `ci-result`, `test`, `build`, web vitest 1 to 8, `browser-gates`, `account-browser-gates` and `shop-v1-phase-smoke` (4 parts) all succeeded.

Screenshots are in `review-shots/final-recheck/{shop-404,art-mismatch,account-500}-{light,dark}-375.png`. They show the real `buildHostedErrorHtml` and `buildHostedLinkErrorHtml` output, served with the real `HOSTED_AUTH_STYLES`, fonts, lockups and gallery image, with no failed requests, in Chromium at deviceScaleFactor 2.
- There is a teal "Start again" and an outlined "Contact support" under it, each 44px high and full width.
- The h1 is Montserrat, and the apostrophes are curly.
- At 375px and 1280px the scroll width equals the viewport, so there is no horizontal scroll.
- Light and dark both hold.
- I also took 1280px shots. They are about 2 MB each because of the gallery art, so they are not committed.
