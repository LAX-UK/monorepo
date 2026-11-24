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
