Verdict: FIX FIRST

# Review of #1657: fix(shop): detail 404s go back to LAX Shop, and artist and category 404s speak in the family voice (CSW-62)

Reviewed at `6b72eca6` against `main` at `1edf444b` (re-checked: still applies cleanly on `2167ab99`). Independent review. The PR branch was not changed.

## Plan and audit match

- Plan: group 4.2, PR 3, "Shop: 'Back to LAX Shop', and the artist and category 404 voice (CSW-62)". Wave 4. This matches.
- CSW-62 asks for "← Back to LAX Shop" and the "We can’t find that artist" voice, with a Browse link. Both are done:
  - `artwork-detail-state.tsx` says "← Back to LAX Shop". This reaches the artist 404, the category 404 and the artwork error page.
  - `DetailNotFound` gives "We can’t find that artist" and "We can’t find that category", with "Browse artists" (`/artists`) and "Browse categories" (`/categories`). Both routes exist.
- No "Collect" product name is left in Shop UI. The remaining matches are the delivery option "Collect from our London gallery", which is correct.
- `artworks/[slug]/not-found.tsx` (the unlisted state) isn't touched and doesn't need to be.

## Visual check (done myself)

- I rendered the real `artists/[slug]/not-found` and `categories/[slug]/not-found` from `main` and from this branch, with Shop's compiled CSS (every stylesheet `layout.tsx` imports), in light and dark, at 375px and 1280px.
- The layout, illustration, eyebrow and aubergine link colour are unchanged. Only the words change, and a Browse link is added.
- Shop's aubergine is used only for the links, which is the recorded exception. Fonts are unchanged.

## Must fix

1. **The new Browse link is a 24px-tall target, and it's the page's only action.** Measured in Chromium at 375px, with and without touch emulation (`hasTouch`, `isMobile`):
   - "Browse artists" and "Browse categories": 303×24;
   - "← Back to LAX Shop": 137×21. That one isn't new, but it's on the same page.

   The owner rule is 44px touch targets. WCAG 2.5.8's 24px minimum is met only just.
   - Give `DetailNotFound`'s action a 44px hit area on coarse pointers, keeping its look: for example `inline-flex min-h-11 items-center` on the link, or `pointer-coarse:min-h-11`.
   - Better still, use the same button pair as Shop's root 404 (`MarketingNotFound`), so the family 404s match.
   - `artwork-unlisted-state.tsx` uses the same `shop-inline-link` pattern. That one predates this PR and is CSW-35/37 territory, but fixing both together avoids two looks.

## Should fix (non-blocking)

- The unit test asserts that the h1's `textContent` is `"Not found" + title`. It works because the eyebrow is `aria-hidden` inside the h1, but it couples the test to markup. Use `getByRole("heading", { name: title })`. The accessible name excludes the hidden eyebrow, so that checks what a screen reader hears.
- `DETAIL_NOT_FOUND_COPY` sits in `components/artwork/`, but it covers artists and categories. A `components/catalogue/` or `not-found/` home would describe it better. This is a nit.

## Accessibility

- There's one h1, and the eyebrow is hidden from assistive tech, so the page isn't announced twice.
- Curly apostrophes, no "Please", sentence case.
- The axe run in the unit test is clean.

## Tests and gates run

- `apps/shop`: `vitest --maxWorkers=2`, 808 tests pass. `tsc --noEmit` passes. `next build` passes.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:test-mocks` and `lint:deps`. All pass.
- `axe-core` is added as a dev dependency at the same pinned `4.11.4` the kits use. The lockfile entry is consistent.

## Conflicts and merge order

- There are no textual conflicts. #1661 also adds `axe-core` to `apps/web/package.json` and touches `pnpm-lock.yaml`. A three-way merge of the two lockfile changes is clean today (`git merge-tree`).
- If the lockfile drifts, regenerate it with `pnpm install` rather than hand-merging.
- It can merge in any order after its fix.

## Earlier review on this branch

- An earlier review on this branch (commit `79bc43f0`) gave **SHIP**. This review was done independently and comes to **FIX FIRST**. The only reason is the new action's 44px touch target (Must fix 1), which the earlier review didn't measure.
- I agree with the rest of it, and carry two of its findings forward:
  - **Existing, not caused by this PR, worth its own PR:** `.shop-page--detail` has no header offset. On every `ArtworkDetailState` page, the "← Back to LAX Shop" link sits under the fixed header, so it's hidden and focus lands on an obscured element (WCAG 2.4.11).
  - `/artists/nope` still answers HTTP 200. That's CSW-44, plan 4.2 PR 1.
- Its screenshots of a local production build are kept in `shots/`. This review's component captures are in `review-shots/`.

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

## Fixes after review

Fixed on `fix/shop-not-found-voice` at `5fb811bc`, after merging `origin/main` (`d2b23256`) in.

### Must fix

1. **The Browse link (and the back link) are under 44px.** Fixed.
   - A `(pointer: coarse)` rule in `catalogue.css` gives `.shop-detail__back` and a new `.shop-detail__action` `inline-flex`, `align-items: center` and `min-height: 2.75rem`. The words, colour, underline and font are unchanged, and desktop is unchanged.
   - `DetailNotFound`'s Browse link and the unlisted edition's "newest editions" link (`artwork-unlisted-state.tsx`) both use `.shop-detail__action`, so the family keeps one look.
   - I kept the inline link rather than switching to `MarketingNotFound`'s button pair. That would be a visible redesign of the detail states, which this PR isn't for.
   - Measured on the production build at 375px with touch emulation: "← Back to LAX Shop" 126×44, "Browse artists" and "Browse categories" 303×44. At 1280px (fine pointer) they stay 126×21 and 100×24 / 130×24, as before. No sideways scroll.
   - Tests: the links carry the classes, and `catalogue.css` has the 44px coarse-pointer rule.

### Should fix

- **The heading test is coupled to markup.** Fixed. It uses `getByRole("heading", { level: 1, name: title })`, so it checks the accessible name without the hidden eyebrow.
- **`DETAIL_NOT_FOUND_COPY` lives in `components/artwork/`.** Fixed. The copy moves to `content/catalogue-not-found-copy.ts`, beside `artwork-edition-copy.ts`. `DetailNotFound` and its test move to `components/catalogue/`.

### Carried forward, not fixed here (out of scope)

- `.shop-page--detail` has no header offset, so the back link sits under the fixed header (WCAG 2.4.11). This is still true, and visible in the captures. It's an existing bug that needs its own PR.
- `/artists/<unknown>` still answers 200 (CSW-44, plan 4.2 PR 1).

### Gates

- `apps/shop`: `vitest --maxWorkers=2`, 131 files, 818 tests pass. `tsc --noEmit` and `next build` pass.
- `biome check`. `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `staff-legacy-shell`, `web-barrel-imports`, `bid-public-kit`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`: all pass.
- Screenshots (not committed): `/artists/zzz-nope` and `/categories/zzz-nope` from the production build, light and dark, at 1280px and at 375px with touch.
