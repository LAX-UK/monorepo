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
