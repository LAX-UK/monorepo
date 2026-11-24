Verdict: SHIP

# Review of #1661: fix(web): Bid's root, client and task 404s are the family not-found page (IDS-33, CSW-45)

Reviewed at `9a1d96c4` against `main` at `1edf444b` (re-checked: still applies cleanly on `2167ab99`). Independent review. The PR branch was not changed.

## Plan and audit match

- Plan: group 4.2, PR 2, "Bid web: root, client and task 404s on `MarketingNotFound` (IDS-33, CSW-45)". Wave 4. The plan rates the visible-change risk "Low to medium. Bid root, client and task 404s change design and wording". That's what this PR does, so the visible change is intended.
- IDS-33 and CSW-45 ask for every client 404 to render `MarketingNotFound` with "We can’t find that page" and context links, with no "404" kicker and no lot or sign-in headings for generic misses. The task copy should become "We can’t find that page" with Sign in. All done:

  | 404 | Before | After |
  |---|---|---|
  | root | "404" / "This lot has left the saleroom" / Back to gallery, Search lots | "We can’t find that page", search, Current auctions, How to buy, Contact us |
  | task | "404" / "That sign-in link isn't valid" / Sign in, Back to gallery | "We can’t find that page", Sign in, Go to the LAX Bid home page |
  | client | "404 · Bid" / "That page doesn't exist" (straight apostrophe) / Back to My bids, Browse catalogue | "We can’t find that page", Back to My bids (or Back to Home in an organisation), Search lots |

- Staff 404s keep `NotFoundState` and aren't touched. That's correct.
- Dead code is removed: `AppNotFound`, `SegmentNotFound` and `NOT_FOUND_PRESETS`. Nothing else imports them, and `tsc` passes. The e2e expectation in `org-roles-sell-another-like-this.spec.ts` is updated to the new heading.

## Visual check (done myself)

- I rendered the real `app/not-found`, `app/(task)/not-found` and `DashboardNotFound` from `main` and from this branch, with Bid web's compiled CSS, in light and dark, at 375px and 1280px.
- All three are now the family layout: the ticket illustration, a Montserrat h1, and an ink primary with outline secondaries. That's the same as Bid's marketing 404, Shop, lax.art and Account.
- No navy, no teal. Fonts and the logo are unchanged.
- Touch targets: with touch emulation (`hasTouch`, `isMobile`, `pointer: coarse` true), every action and the search button is 44px tall. At a fine pointer they're 36px, by the family component's design, the same as before.
- The task 404 no longer claims a sign-in link is invalid for any unknown `/onboarding`, `/register` or `/invitations` address.

## Accessibility

- Root and task 404s each bring their own `<main id="main-content">`, so the skip link still lands. The h1 is the page title.
- The client 404 sits inside the workspace shell's main, in `DashboardPage`'s labelled section.
- The PR adds axe runs for root, task and client. They're clean, apart from contrast, which jsdom can't check.

## Should fix (non-blocking)

- **The root 404 has no way home.** It renders in the root layout, which has no site header (as the PR's own comment says). `main` offered "Back to gallery" (`/`). The new page offers search, Current auctions, How to buy and Contact us, but not the home page. Consider adding "Go to the LAX Bid home page" to the root links, as the task 404 does. That matches the plan's "Go to the {product} home page" wording.
- `NOT_FOUND_COPY.account` and `.task` set `search: false`. That's right for the task flow. For the client workspace, the family search field may help more than the single "Search lots" link. It's a judgement call, and fine to leave.

## Tests and gates run

- `apps/web`:
  - `tsc --noEmit` passes.
  - `vitest --maxWorkers=2` on `src/app`, `src/components/not-found`, `dashboard-not-found`, `src/components/app` and `src/lib/ui` passes. That includes the new not-found tests.
  - `next build` passes.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:test-mocks` and `lint:deps`. All pass.
- `lint:e2e-tags` and `lint:e2e-portfolio` pass.
- `axe-core` is added as a dev dependency at the kits' pinned `4.11.4`.

## Conflicts and merge order

- There are no textual conflicts with the other six PRs.
- #1657 also adds `axe-core` (to Shop) and touches `pnpm-lock.yaml`. Today the two lockfile changes merge cleanly (`git merge-tree`). Regenerate with `pnpm install` if they drift.
- It can merge any time. In the suggested order, it goes after the kit PRs.

## Wave 4/5 set: conflicts and merge order (#1657–#1663)

- **Textual conflicts:** none. Every pair of the seven branches merges cleanly with `git merge-tree`, and each applies cleanly on `main` `1edf444b`.
- **Shared files:** #1657 and #1661 both add `axe-core` and edit `pnpm-lock.yaml`. They merge cleanly today. If the lockfile drifts, regenerate it with `pnpm install` rather than hand-merging.
- **Semantic overlap:**
  - #1658 changes the untyped button in `recommendation-watchlist-button.tsx`, which #1663 renames. Its own classes win, so the two don't interact.
  - #1662 and #1659 both touch `@auction/ui`, but in different components.
- **Suggested order:**
  1. #1659 (SHIP);
  2. #1660 (after its two fixes);
  3. #1658 (after its fixes, as group 7's kit PR);
  4. #1662 (after its fixes);
  5. #1661 (SHIP);
  6. #1657 (after its fix);
  7. #1663 (after its fixes, with the e2e updates in the same PR).

  Kit PRs go first, then adoption. Within the wave, any order is safe.

## Screenshots

In `review-shots/`: before (`main`) and after (this PR), light and dark, 375px and 1280px. Files starting `touch-` were captured with touch emulation.
