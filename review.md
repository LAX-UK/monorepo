Verdict: FIX FIRST

# Review: PR #1687, "Bid's policy page headings are sentence case (CSW-107)"

Reviewed head `53b2a573` (merge-base `2167ab99`). GitHub reports it as mergeable with `main`. I did not change the PR branch.

## Summary

The PR matches the plan: phase 4, group 3.3, PR 2, "Bid web: Title Case headings to sentence case (CSW-107)".
- Every location the audit row cites is fixed: `faq`, `about`, `contact`, `shipping`, `terms` (contents and Part A), `privacy`, `onsite-venue-drawer`. `policy-routes.ts` was already sentence case on `main`.
- The change is copy only. Ids, anchors, hrefs, classes, faces, colours, the logo and the LAX identity are untouched.
- Names and acronyms keep their capitals.
- The new guard test is real: with `main`'s copy, 7 of its 9 tests fail.
- Tests, typecheck, build, guardrails and axe all pass.

One heading blocks, and it's a one-word fix. On `/faq`, the third section is still "Account & Support". It shows as an `h2` beside "Buying" and "Selling" and in the "On this page" list. That is exactly the case this PR exists to remove, and the PR's test doesn't read the file it lives in (B1).

## Plan and audit fit

| Item | Status |
| --- | --- |
| CSW-107 cited strings ("Frequently Asked Questions", "Our Foundation", "Client Services", "Press & Media", shipping headings, "General Conditions", "Privacy Notice", "Saleroom Location") | All fixed. Checked in the source and on the built pages. |
| CSW-107 intent ("Bid's pages use Title Case where everything else uses sentence case") | Not complete: the FAQ section "Account & Support" (B1) and the "Part C" part heading (N1) remain. |
| Plan 3.3 PR 2 scope (Bid web only) | Met. Only `apps/web` changes. |
| Keep the established design | Met. No class, token, layout or component change. |
| Owner rules | Met. There is one LAX identity, navy is untouched and stays Bid-only, the faces are Montserrat/Outfit, and the lax.art logo is not touched. |

## Findings

### Blocking

**B1. `/faq` still has a Title Case section heading: "Account & Support"** (`apps/web/src/components/marketing/faq/faq-data.ts:243`).
- It renders as the third `h2` on `/faq`, after "Buying" and "Selling", and as the third entry in the page's "On this page" contents. It shows in light and dark, at 1280px and 375px.
- The PR's description and its guard test say the FAQ page is done. But the test reads only `faq/page.tsx`, and the section titles come from `faq-data.ts`.
- The fix is to change it to "Account & support", and add `components/marketing/faq/faq-data.ts` to `FILES` in `policy-headings-case.test.ts`.
  - The existing `title: "..."` pattern then also reads the FAQ questions. They're sentences ("How do I register to bid?"), so check that no question trips the rule. Names such as LAX Bid are already allowed.

### Non-blocking

- **N1. "Part C — Conditions for Sellers and Consignors" stays in Title Case on `/terms`** (`apps/web/src/lib/legal/conditions-of-business-part-c.ts:18`).
  - Parts A, B and D are now sentence case, and the contents entry says "Conditions for sellers". So the page now shows the part headings as A, B and D in sentence case with C in Title Case.
  - Leaving it is defensible. Part C is also the versioned consignment agreement (version 1) that sellers accept word for word, so it falls under the PR's own carve-out for legal text.
  - However, the PR body says the part headings ("Part A — General conditions and so on") were changed and doesn't mention Part C. Name Part C in "Left as they are, on purpose" so the legal sign-off covers it with the numbered clauses.
- **N2.** The policy sidebar says "Shipping and logistics" (`policy-routes.ts:47`), while the page title, footer link and lot-page link say "Shipping & logistics". This was already the case before the PR and it isn't Title Case. Align them in a later copy pass.
- **N3.** On `/privacy`, the "On this page" list says "Information we collect" while the heading says "1. Information We Collect". Same on `/terms`. This was already the case before the PR, and it is the legal clause carve-out the PR describes. It needs the same legal decision as the numbered clause headings.
- **N4.** The guard test also skips `lot-details-inline.tsx` and the `legal/page.tsx` description. Both are fixed in the diff, and they're low risk, so I'm noting them only for completeness.

## Accessibility

- axe-core (WCAG 2.0–2.2 A/AA tags, contrast included) on the built `/faq`, `/about`, `/contact`, `/shipping`, `/terms` and `/privacy`, light and dark at 1280px: 0 violations.
- Heading levels and anchor ids are unchanged, so in-page links and the "On this page" lists still resolve.
- Page `<title>`s now read "Frequently asked questions · LAX Bid", "Shipping & logistics · LAX Bid" and "Privacy notice · LAX Bid".

## Verification (run by the reviewer on the PR head)

- `apps/web`: `vitest run --maxWorkers=2` over `app/(marketing)`, `components/marketing`, `lib/seo`, `components/sections/artwork`, `lib/seller` and `components/dashboard/seller` passes 107 files: 613 tests pass and 10 are skipped, the same skips as on `main`.
  - With `main`'s copy of the 7 page files restored, `policy-headings-case.test.ts` fails 7 of 9, so the guard catches a regression.
- `turbo run typecheck --filter=@auction/web`: all tasks pass. `turbo run build --filter=@auction/web`: 35 of 35 tasks pass, including `next build`.
- `biome check` on `app/(marketing)`, `sections/artwork` and `lib/seo`: clean. `scripts/seo/legacy-thelax.test.mjs`: 23 pass.
- `lint:ui-guardrails`, `compositor`, `brand-name`, `bid-public-kit`, `web-guardrails`, `client-copy`, `legal-names`, `web-barrel-imports`, `test-mocks` and `datetime`: all pass.
- **Screenshots.** I ran `next build` and `next start` of the PR head and shot it with Playwright in Chromium, motion reduced: `/faq`, `/about`, `/contact`, `/shipping`, `/terms` and `/privacy`, each in light and dark at 1280px and 375px. That is 24 full-page shots; they are not committed.
  - Every `h1`, `h2` and table header I read in the DOM is sentence case except B1, N1 and the numbered legal clauses.
  - No page scrolls horizontally at 375px (`scrollWidth` 375). The shipping table scrolls inside its own container, as on `main`.
  - Header, footer, sidebar, LAX logo, cookie banner and bottom tab bar look as on `main`.
- Not run: the onsite venue drawer ("Saleroom location") needs an onsite lot with live data. Its change is one string in `SheetTitle`, and the guard test covers it. E2E was not run.

## Fixes after review

Fixed on `fix/web-sentence-case-headings` at `7f041127`. I merged `origin/main` in first (merge commit `23c63f10`, no conflicts, no rebase).

- **B1 (fixed).** `faq-data.ts:243`: "Account & Support" → "Account & support". The anchor id `account-support` is unchanged. `components/marketing/faq/faq-data.ts` is now in the guard's `FILES`, so it reads the FAQ section titles and all the questions too. Every question passes the rule. With "Account & Support" put back, the guard's FAQ data check fails.
- **N1 (handled as the review suggests).** Part C's heading stays word for word, because it is the versioned consignment agreement. The PR body now names Part C in "Left as they are, on purpose". A new guard test pins the heading, so it changes only on purpose and with legal sign-off.
- **N2 (fixed).** `policy-routes.ts:47`: the sidebar label "Shipping and logistics" → "Shipping & logistics", like the page title, footer and lot-page link. This is a one-string change, and I judged it in scope as part of making the policy copy consistent.
- **N3 (left, out of scope).** Numbered clause headings vs. "On this page" labels on `/privacy` and `/terms` need the same legal decision as the clause headings. The PR body says so.
- **N4 (fixed).** A new guard test checks the lot page's "Shipping &amp; logistics" link and the `/legal` description. With "Shipping &amp; Logistics" put back, it fails.

Verification on `7f041127`:
- `apps/web` `vitest run --maxWorkers=2` over `app/(marketing)`, `components/marketing`, `lib/seo`, `lib/legal`, `components/sections/artwork`, `lib/seller`, `components/dashboard/seller`: 139 files pass, 859 tests pass and 10 are skipped. `policy-headings-case.test.ts` has 12 tests, all pass.
- `turbo run typecheck --filter=@auction/web`: 34 of 34 pass. `turbo run build --filter=@auction/web`: 35 of 35 pass.
- `biome check` on the changed files: clean. `scripts/seo/legacy-thelax.test.mjs`: 23 pass.
- `lint:ui-guardrails`, `compositor`, `brand-name`, `bid-public-kit`, `web-guardrails`, `client-copy`, `legal-names`, `web-barrel-imports`, `test-mocks`, `datetime`, `staff-legacy-shell`, `deps`, `client-boundary`, `layers`: all pass.
- Screenshots (not committed): `next start` of the head, `/faq` and `/shipping` in light and dark at 1280px and 375px, motion reduced. The `/faq` `h2`s read "Buying", "Selling", "Account & support", and so does the "On this page" entry. The sidebar reads "Shipping & logistics". `scrollWidth` matches the viewport at 375px. The header, footer, LAX logo and colours are as before, and the dark theme is applied.
- The PR body is updated: the FAQ section, the sidebar label, the Part C carve-out, and the new test count.

## Final recheck (head 68d48e06)
Verdict: SHIP

I re-checked the pushed head against every finding. `main` had moved on by 4 PRs (#1678, #1682, #1683, #1684) after the fixes commit, so the head is a second merge of `origin/main` (no conflicts, no rebase). `origin/main` is an ancestor of the head.

- **B1: resolved.** `faq-data.ts` says "Account & support". On the built `/faq` the `h2`s read "Buying", "Selling", "Account & support", and so does the "On this page" entry, in light and dark at 1280px and 375px. The guard reads `faq-data.ts` and fails if the Title Case string comes back (checked by restoring it). `git grep` finds no "Account & Support" anywhere in the repo.
- **N1: resolved as suggested.** The Part C heading is unchanged and pinned by a test. The PR body names it under "Left as they are, on purpose".
- **N2: resolved.** The sidebar reads "Shipping & logistics" on `/shipping` and `/faq`. No "Shipping and logistics" or "Shipping & Logistics" is left outside the guard test's own negative assertions.
- **N3: open by design.** It needs a legal decision, and the PR body says so.
- **N4: resolved.** The guard covers the lot link and the `/legal` description, and fails on regression.
- **#1683 interaction.** #1683 restyled side sheet titles in `marketing-ui`. The venue drawer's `SheetTitle` text "Saleroom location" is intact after the merge, and the guard still reads it.
- **Scope and owner rules.** The PR diff against `main` is 13 files, all in `apps/web`. It is copy plus one test, with no CSS, token, font, colour or logo change. There is one LAX identity, navy is untouched, and the faces are Montserrat/Outfit.
- **Gates on this head.** These pass: vitest `--maxWorkers=2` over the affected dirs (139 files, 859 pass, 10 skipped), typecheck and `next build` (35 of 35, clean `.next`), biome, the 14 UI and web lints, and `legacy-thelax` (23, run on the fixes commit).
- **Screenshots (not committed).** `/faq` and `/shipping`, light and dark, 1280px and 375px, from a fresh build. `scrollWidth` equals the viewport at 375px on `/faq`, `/shipping`, `/about` and `/terms`.
  - My first post-merge shots were unstyled. A leftover `next-server` from the earlier run was serving HTML that pointed at CSS from a newer build, which is a local tooling artefact. After a clean rebuild and server restart, the pages render as before.
- **Not run:** E2E, and the onsite drawer live (it needs live onsite data). The guard test covers the drawer's string.
