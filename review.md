Verdict: FIX FIRST

# Review of PR #1672: Account empty and unavailable states on lax EmptyState, plus Selling no-access (CSW-53, CSW-55, CSW-56)

Reviewed head: branch `fix/account-lax-empty-states`, against `origin/main` at `d2b232569`.

## Plan and audit match

- This is plan 4.3, PR 3: "Account: lax `EmptyState` and `AccessDeniedState` for selling (CSW-53 Account, CSW-55, CSW-56)". The scope matches.
- CSW-53: all of Account's empty states move to `@auction/ui/lax/empty-state`. Only `app/error.tsx` still imports the old component, and the PR body says it's left for 4.1 PR 4, after #1666. That's reasonable, and it avoids a conflict with #1666.
- CSW-55: the session-store outage page is now the lax askew page state, with an h1 and a teal "Try again". Selling section notices stay alerts. This matches the audit's fix ("lax EmptyState (askew) for page states; alerts for sections only").
- CSW-56: a forbidden Selling page renders `AccessDeniedState` in place of the silent redirect. A forbidden CSV now goes to the Sales page, which explains. This matches.
- Making `description` optional on the lax `EmptyState` is a safe, narrow kit change: existing callers are unaffected and there's a test for the compact case.

## Blocking

1. **"You don't have access to Application" is the wrong message for someone with no application.** For the `application` tool, "forbidden" means the person has no application on record. It isn't a permission they lack. The page now reads "You don't have access to Application / This page shows an application to join the gallery, and your account has none." The title is ungrammatical ("access to Application"), and it frames the absence of a record as a refusal. The owner's copy rule is that copy should read naturally and consistently.
   - Suggested fix: give `application` its own state. Either the existing "no application" empty state that `selling-application.tsx` already has ("Artists apply to be represented by the gallery on lax.art…"), with the lax.art route as the action, or `AccessDeniedState` with a `page` that reads in a sentence, such as `page="an application"`, plus a reason that says how to start one.
   - Add a test case for the application tool's title.

## Should fix (here or as a named follow-up)

2. **Mixed apostrophes on adjacent Account pages.** `AccountUnavailableState` now uses curly apostrophes, and the new test asserts there are no straight ones. But `AccessDeniedState`'s title comes from the kit's `accessDeniedTitle()` and has a straight apostrophe ("You don't have access to Sales"). The two states sit side by side in Account, and the copy table uses curly apostrophes. Fixing `accessDeniedTitle` changes Bid too, so it may belong in its own kit PR. If so, the PR body should name that follow-up.
3. **The no-access state still has the old look.** The kit's `AccessDeniedState` is built on the deprecated `components/ui/empty-state` (`variant="plain"`). It's centred, with no warm plate and no card. Next to the outage page and the Selling empty states, which are now left-aligned lax states, Account still shows two empty-state looks, and that's the inconsistency CSW-53 is meant to close. This is what the plan prescribes, so it doesn't block this PR. Moving `AccessDeniedState` onto lax `EmptyState`, with the `lock` drawing, should be listed as a follow-up so it isn't lost.

## Checks run (on the PR head)

- `apps/account`: `vitest run --maxWorkers=2`: 124 files, 1,099 tests pass. `tsc --noEmit`: pass. `next build`: pass.
- `packages/ui`: `lax/empty-state.test.tsx`: 11 tests pass. `tsc --noEmit` and `build`: pass.
- `biome check` on the 27 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`: all pass.

## Screenshots (independent)

I rendered the real `AccountUnavailableState`, `SellingNoAccessState` (sales and application) and `PortfolioEmptyState` (awaiting payment) with Account's `globals.css`, compiled with Tailwind 4, plus the self-hosted Outfit and Montserrat. I shot them in Chromium at 1280px and 375px, light and dark. The screenshots aren't committed.

- Outage page: askew plate, h1, sentence, teal "Try again". It's good in both themes, and at 375px it stacks with a full-width button.
- Portfolio "Pay to add your works to your portfolio": lax state in the hairline card, teal "Pay now". It's good in both themes.
- No-access: a centred lock with no plate and a straight apostrophe in the title. See points 2 and 3. "You don't have access to Application" reads badly. See point 1.
- No horizontal overflow at 375px in any of them (0px). Teal stays on Account buttons only, and there's no navy. The fonts are Montserrat and Outfit only.

## Other notes

- `openSellingPage` returning `{ instead }` keeps the six pages to one line each: `SellingNoAccess` is the shell, and `SellingNoAccessState` can be tested without a session. That's clean.
- The forbidden Selling page now answers 200 with the no-access body, where it used to redirect. That's fine for a private, never-indexed area, and it matches Bid's `/no-access`.
- `SELLING_TOOL_AUDIENCE` lives in the domain next to `SELLING_TOOL_LABELS`, which is consistent with where the existing labels live.
- `EMPTY_STATE = CARD` is a sensible alias. Consider dropping the alias and using `CARD` directly in a later cleanup.

## Overlap with open PRs (#1657 to #1669)

- No shared files. #1666 (the lax `RouteErrorState` kit) doesn't touch Account's `error.tsx` or the lax `EmptyState` file, and this PR deliberately leaves `app/error.tsx` alone.

## Fixes after review

Fixed on `fix/account-lax-empty-states` at `e8800b13`, after merging `origin/main` (`1df7caeb0`) in.

1. **"You don't have access to Application" (blocking): fixed.** A forbidden application page no longer uses `AccessDeniedState`. `SellingNoAccessState` shows the page's own title ("Your artist application" and its line, now shared constants with the real page) and the existing "No application yet" lax state, with "Apply on lax.art" when lax.art is configured. `openSellingPage` passes the apply link (`artistApplyHref`, now shared with `buildSellingApplication`). The `application` entry is gone from `SELLING_TOOL_AUDIENCE`, which is now typed without it. Tests: the application state's h1/h2, no "access" in its text, the apply link and its absence without lax.art, `openSellingPage("application")` on forbidden, and axe on the new state.
2. **Mixed apostrophes: named follow-up.** The straight apostrophe comes from the kit's `accessDeniedTitle()`, which Bid shares, and the component takes no title override. The PR body now lists a kit PR to make it curly.
3. **No-access state on the old look: named follow-up.** The PR body now lists moving `AccessDeniedState` onto lax `EmptyState` with the `lock` drawing as a kit PR.

Checks: `apps/account` `vitest run --maxWorkers=2` 124 files, 1,102 tests pass; `tsc --noEmit` and `next build` pass; `biome check` clean; `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor` pass. Screenshots (not committed) of the application and sales states at 1280px and 375px, light and dark: no overflow, Montserrat and Outfit only, teal on the Account button, no navy.

## Final recheck (head e8800b131)
Verdict: SHIP

Rechecked on the PR head `e8800b131dc3a6f93a8e07b9251b447ae43fc436`. The PR is 2 commits behind `origin/main` (`ae0a039d`, #1671 and #1668). It merges cleanly, and neither commit touches Account or the lax `EmptyState`.

- **Blocking 1 ("You don't have access to Application"): fixed and confirmed.** A forbidden application page no longer uses `AccessDeniedState`. It shows the page's own h1 ("Your artist application") and its line, then the existing "No application yet" lax state, with "Apply on lax.art" when lax.art is configured. `SELLING_TOOL_AUDIENCE` is typed `Exclude<SellingTool, "application">`, so the old line can't come back without a type error. The tests cover the h1/h2, no "access" in the text, the apply link and its absence, `openSellingPage("application")` on forbidden, and axe.
- **Should fix 2 (straight apostrophe in `accessDeniedTitle()`) and 3 (`AccessDeniedState` on the old centred look): named follow-ups.** Both are listed under "Follow-ups (kit, not in this PR)" in the PR body, as asked. They still show in the Sales no-access screenshots below, which is expected until the kit PR lands.
- **Nothing new broke.** The other four role tools keep the no-access state, with their audience line and "Back to Home". The outage page and the empty states are unchanged since the first review.

Checks on the head:
- `apps/account` `vitest run --maxWorkers=2`: 124 files, 1,102 tests pass.
- `tsc --noEmit`: pass.
- `turbo run build --filter=@auction/account`: 14 tasks pass.
- `packages/ui`: `lax/empty-state.test.tsx` 11 tests pass, and `tsc --noEmit` passes.
- `biome check` on the 28 changed files: clean.
- `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `brand-name`, `client-copy`, `legal-names`, `test-mocks` and `compositor`: pass.
- CI: every check on the head is green (`ci-result`, `build`, `test`, `static-checks`, `browser-gates`, `account-browser-gates`, `art-browser-gates`, all vitest shards).

Screenshots (not committed): I rendered the real `AccountUnavailableState`, `SellingNoAccessState` for sales, and `SellingNoAccessState` for application (with an apply link). I used Account's built CSS and fonts in Chromium at 1280px and 375px, light and dark.
- Application: h1 "Your artist application", the easel state in the hairline card, h2 "No application yet", and a teal "Apply on lax.art". At 375px it stacks, with a full-width button.
- Outage: the askew plate, the h1 with a curly apostrophe, and a teal "Try again".
- Sales no-access: "You don't have access to Sales" with "Back to Home". This is follow-ups 2 and 3, as noted.
- None of them overflows at 375px (0px). Fonts are Outfit and Montserrat only, teal is on Account buttons only, and there's no navy. The page header sits close to the card in my harness, because the harness has no `AccountShell` spacing. That isn't a finding.
