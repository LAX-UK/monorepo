Verdict: SHIP

# Review: PR #1630, one footer link and a compact footer; Bid, Shop and lax.art adopt the link (CSW-38, IDS-44)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 2.4 (Footer, legal links and consent), PR 1: "marketing-ui: one footer link and a compact footer. Bid, Shop and lax.art adopt the footer link (CSW-38). lax.art passes its heading id (IDS-44)." The group's visible-change note says: "Footer links gain an underline on hover and a 44px row on touch."
- Audit rows:
  - CSW-38 (`components-states-words.md`): "One footer link in `MarketingFooter` (underlined on hover, 44px row on touch)."
  - IDS-44 (`identity-shell.md`): lax.art passes `headingId="art-footer-heading"`.
  - Kit groundwork for IDS-37 (`MarketingCompactFooter`), which 2.4 PR 2 adopts.
- Head reviewed: `37fe6825` on `feat/marketing-ui-footer-link`. Merge base `b7ed45a8`. `main` is one commit ahead (`e6d97e6c`) and the branch merges cleanly with it.
- I reviewed this on my own. I ran every gate and took my own captures. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 13 files (+255 / −36). `packages/marketing-ui` gains `marketing-footer-link.ts` (`MARKETING_FOOTER_LINK_CLASS`, `MARKETING_FOOTER_LIST_CLASS`) and `marketing-compact-footer.tsx`; `MarketingFooter` uses both. Bid (`footer-link.tsx`, `footer-account-list.tsx`), Shop (`shop-footer.tsx`) and lax.art (`art-footer-link.tsx`, `art-footer-account-list.client.tsx`, `art-footer.tsx`) adopt them. `axe-core` 4.11.4 is a new marketing-ui dev dependency.

## Findings

1. **It matches the plan row and both audit rows.**
   - The three copies of the footer link class (Bid `FOOTER_LINK_CLASS`, lax.art `LINK_CLASS`, Shop `LINK_CLASS`) and `MarketingFooter`'s own copy are now one constant. Font, size, weight and colour are unchanged.
   - Hover: measured in Chromium at 1280px, a hovered link keeps its colour and gains an underline in all three products and both themes. On `main`, Bid turned navy (`rgb(9,31,91)`) and lax.art turned black on hover; Shop already underlined. Bid's "Cookie settings" button now behaves the same (underline, colour kept, transparent background).
   - Touch (`pointer: coarse`, 375px): every link, Bid's cookie button, the "Sign-in status unavailable" note and lax.art's spacer rows are 44px, and the list gap is 0. On `main` they were 20px inline boxes (Bid's button 24px) with a 12px gap.
   - IDS-44: `art-footer.tsx:22` passes `headingId="art-footer-heading"`.
   - Owner rules: no accent change, fonts stay Outfit (`font-footer-links`), the lax.art and Shop lockups are untouched (`logo` props are unchanged).
2. **Expected visible change, measured: phone footers get taller.** Not a defect, as the plan accepts "a 44px row on touch". But the PR text says a column "keeps about its old height", and it doesn't.
   - A three-link column goes from 96px (3 × 24 + 2 × 12, measured) to 132px. In my sample footer (three columns, eight links and one note) the whole footer at 375px grows from 822px to 930px, +108px; lax.art's with the spacer row from 858px to 974px.
   - Desktop (fine pointer) has no layout change: list heights are identical (96/60/132px) on `main` and the PR. The links become `inline-flex` boxes of 24px instead of 20px inline boxes, which only makes the focus ring 4px taller.
   - Fix: none needed; correct the sentence in the PR body so nobody is surprised on test.
3. **Accessibility: passes.**
   - Footer link text contrast is unchanged from `main` (same `text-on-surface/90` on the footer background).
   - Compact footer text, 12px: 7.8:1 in Bid light (`rgb(82,82,82)` on white), 9.2:1 in Shop and lax.art light, about 11:1 in dark (`rgb(201,197,188)` on `#121414`). Links are always underlined, 44px tall, and have the shared focus ring. The `nav` is named "Legal and help" and is left out when there are no links.
   - Links in a footer list are not inline in prose, so hover-only underline doesn't fail 1.4.1. No motion added; the `transition-colors` on the old classes is gone.
4. **nit: `MarketingCompactFooter` is close to, not identical to, the two footers it says it copies.** LAX Account's `AccountFooter` (`apps/account/src/components/shell/account-frame.tsx:157-179`) puts the links straight in `nav` with `gap-y-2`, and has no focus ring or `rounded-sm`. The kit uses a `ul` with `gap-y-0` and adds `FOCUS_RING`. The kit version is the better one. When 2.4 PR 2 or 6 lands, move `AccountFooter` onto the kit so there is one compact footer, not two.
5. **nit: Bid's cookie button patches the kit class (`apps/web/src/components/layout/footer-link.tsx:16-20`).** It needs `min-h-0 pointer-coarse:min-h-11 hover:text-on-surface/90` to undo the `Button` ghost variant and the base `hover:text-link` in `CookiePreferencesLink`. It works (measured above), but the override lives far from the cause. Dropping `hover:text-link` and `transition-colors` from `cookie-preferences-link.tsx:20` would let this be just `MARKETING_FOOTER_LINK_CLASS` plus `min-h-0 pointer-coarse:min-h-11`.
6. **nit: no test pins IDS-44.** No lax.art test checks `art-footer-heading`. A one-line render test in the lax.art footer suite would stop a regression to the default id.
7. **nit: tests check class strings, not behaviour.** `marketing-compact-footer.test.tsx` asserts that the class contains `hover:underline` and `pointer-coarse:min-h-11`. That is fine for a constant, and my browser measurements confirm the result. The footer-link tests live in the compact footer's test file; a `marketing-footer-link.test.ts` would be easier to find.
8. **nit: `axe-core` is out of alphabetical order** in `packages/marketing-ui/package.json:387`, between `@testing-library/jest-dom` and `@testing-library/react`.
9. **Merge note with #1629.** Both PRs add `"axe-core": "4.11.4"` to marketing-ui's devDependencies at different lines. `git merge-tree` of the two heads is clean, but the merged `package.json` has the key twice. Whichever merges second must drop its copy (and finding 8 goes away if this is the one dropped).

## How I captured

The apps need the auth and API services, so I built a small harness.

- I bundled `MarketingFooter` from this PR's `packages/marketing-ui/src` and from `main`'s copy with esbuild into one client page, with a `?v=main|pr` switch. Each product's link class (the old copy on `main`, the kit class on the PR), Bid's cookie button (the real `CookiePreferencesLink` classes on `@auction/ui/lax/button`), the Account list and lax.art's spacer row are drawn as each app does. The PR page also renders `MarketingCompactFooter`.
- CSS is each app's real stylesheet compiled with `@tailwindcss/postcss`: Bid `globals.css`, Shop `base.css` + `elements.css` + `header.css` + `footer.css`, lax.art `base.css` + `footer.css`. Fonts are the repo's Outfit and Montserrat woff2 files.
- Playwright Chromium, `deviceScaleFactor` 1, light and dark (`html.dark`), at 1280px (fine pointer, first link and the cookie button hovered) and 375px (`isMobile` + `hasTouch`, so `pointer: coarse` matches; every section opened). 24 full-page captures plus 12 hover captures, with computed-style metrics. No horizontal scroll in any of them. Captures are kept out of the repo.

## Gates I ran

- `packages/marketing-ui`: `tsc --noEmit` PASS, `build` PASS, `vitest run --maxWorkers=2` PASS (112 files, 715 tests).
- `apps/shop`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2` PASS after one re-run: 804 of 805 passed, and `checkout-return-origin.test.ts` timed out at 5s under load (its tests take 4.4s). Alone it passes (3 tests). The PR body reports the same flake. This PR doesn't touch checkout, and the file passed in my #1629 run. `next build` PASS.
- `apps/art`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2` PASS (114 files, 869 tests), `build` PASS.
- `apps/web`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2 src/components/layout src/components/marketing/consent` PASS (62 files, 361 tests), `next build` PASS (with `--max-old-space-size=6144`).
- Guardrails, all PASS: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `ci:shop-architecture`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:seller-commission`, `lint:admin-capability-drift`, `ci:lax-ecosystem`, `ci:identity-boundary`, and `biome check .`.
- PR CI on `37fe6825`: 40 of 41 check runs pass, including `static-checks`, `build`, `test`, every `web vitest` shard, `browser-gates`, `art-browser-gates` and `ci-result`. `account-browser-gates` was **cancelled** after 30 minutes, which is why GitHub shows the PR as "unstable". This PR touches no LAX Account file, and the same job passed on #1629 at the same time. Re-run it before merging.

## CI note

`account-browser-gates` in run 45153952203 (job 137622502185, head `37fe6825`) did not fail on a test. It was **cancelled** by the job's 30-minute `timeout-minutes` while still in the "Install pinned Chromium" step (`playwright install chromium --with-deps`), from 10:14:31 to 10:44:02 UTC. No migration, build or Playwright test ran.

Evidence from the job log:

- The Playwright browser cache missed (`Cache not found for input keys: playwright-chromium-…`), so the step ran `apt-get update` for the system dependencies.
- `azure.archive.ubuntu.com` returned `Ign:` for every `noble*` index. The fallback `archive.ubuntu.com` returned the `noble-security` InRelease, and then the log has nothing more until `##[error]The operation was canceled.` about 29 minutes later. apt hung on the Ubuntu mirrors.
- #1630 and #1636 both hit the same hang in the same window (10:14 to 11:14 UTC), and they touch unrelated code. Later runs of the same workflow pass, with the same lockfile and the same step: for example 45208741332, 45213132616, 45214073634 and the merge-group runs for #1639, #1645 and #1633.

Cause: a short Ubuntu apt mirror outage on the GitHub runner. The PR did not cause it, `main` did not cause it, and it is not a flaky test, so no test fix applies. I merged `origin/main` into the branch (no rebase) to start CI again; the new head is `409f8835`. The merge from `main` was clean. After it, marketing-ui typecheck and its 731 tests pass locally.

Possible follow-up, not done here: the `--with-deps` apt step has no timeout of its own, so a hung mirror uses up the whole 30-minute job. A `timeout-minutes` on that step, or apt `Acquire::Retries` and `Acquire::http(s)::Timeout` settings, would make it fail fast. The same step is in 11 workflows, so that belongs in its own PR.
