Verdict: SHIP

# Review of #1657: Shop detail 404s go back to LAX Shop, artist and category 404s (CSW-62)

Head reviewed: `6b72eca6` (one commit on top of `origin/main`).

## Plan and audit match

- Plan 4.2, PR 3: "Shop: 'Back to LAX Shop', and the artist and category 404 voice (CSW-62)". The diff does exactly
  that and nothing else.
- CSW-62 asks for "← Back to LAX Shop" and the "We can’t find that artist" voice with a Browse link.
  - `artwork-detail-state.tsx:30` now says "← Back to LAX Shop". This one string covers every `ArtworkDetailState` user:
    the artist and category 404s, `artworks/[slug]/error.tsx` and `ArtworkUnlistedState` (the artwork 404). That matches
    the row, which names both the not-found and the error states.
  - The artist and category 404s now say "We can’t find that artist" / "…category". They link to "Browse artists" (`/artists`)
    and "Browse categories" (`/categories`). Both index routes exist under `(index)`. The title wording matches Bid's
    `not-found-copy.ts` ("We can’t find that artist", "Browse artists").
- No "Collect" product name is left in Shop UI copy. The other hits are the delivery option "Collect from our London
  gallery", which is a verb and correct.
- The `<title>` stays "Artist not found | LAX Shop" and "Category not found | LAX Shop". Bid's `documentTitle` is also
  "Artist not found", so this is consistent.

## Owner rules

- One LAX identity: the copy uses the family 404 voice and "LAX Shop". No new names.
- Accent: the link uses `shop-inline-link`, which is Shop's own link token (its recorded aubergine exception). No navy.
- Fonts: computed font is Outfit for both links. Headings stay on the lax display face. No new faces.
- The lax.art logo is not touched.
- Established design is kept: same `EmptyState`, `ticket` drawing, "Not found" eyebrow and layout. The only visible changes
  are the planned words and one new inline link in the actions slot, which `ArtworkDetailState` already supports.
- No dates are involved.

## Screenshots (local production build, stub API that answers 404)

`shots/` on this branch has light and dark, 375px and 1280px, for `/artists/nope` and `/categories/nope`. No horizontal
scroll at 375px (`scrollWidth` 375). Dark mode uses the existing tokens, and the link stays readable on the dark page.

## Accessibility

- One `h1`. The eyebrow stays `aria-hidden`, as before.
- The new link has a visible underline and a focus ring.
- The axe run in the new test has no violations (WCAG 2.0, 2.1 and 2.2 AA tags; contrast is left to the browser).
- **Existing problem, not caused by this PR, follow-up recommended:** `.shop-page--detail` has no header offset. Every
  other Shop page uses `pt-[var(--header-height)]`. So on every `ArtworkDetailState` page, `main` starts at y=0 under the
  fixed 57px/72px header, and the back link sits at y=32, fully hidden behind the header. At 375px and at 1280px,
  `elementFromPoint` on the link returns the header. Two effects:
  - Sighted users never see the "← Back to LAX Shop" text this PR fixes.
  - Keyboard focus lands on a hidden element (WCAG 2.4.11, Focus Not Obscured).

  The CSS in `catalogue.css` did not change here, so this PR does not make it worse. Fixing it is a layout change outside
  CSW-62's scope (design rule 1). Track it as its own small PR: give `.shop-page--detail` the header offset, then take a
  screenshot of the artwork 404, the error and the unlisted states.
- Also existing and outside scope: `/artists/nope` still answers HTTP 200 (`categories/nope` answers 404). That is CSW-44,
  which is plan 4.2 PR 1.

## Tests

- `apps/shop`: `vitest run --maxWorkers=2` on `src/components/artwork`, `src/app/artists`, `src/app/categories`,
  `src/app/artworks`: 11 files, 65 tests passed. `shop-empty-states.test.tsx`: 17 passed.
- The new `detail-not-found.test.tsx` covers:
  - the back link name and href;
  - both kinds' heading and Browse link;
  - the copy rules (curly apostrophes, no "Please");
  - axe.
- `tsc` (`pnpm typecheck` in Shop): clean.
- `next build` for Shop: succeeds.
- Guardrails all pass: biome, ui-guardrails, client-boundary, deps, layers, datetime, client-copy, brand-name, legal-names,
  compositor, test-mocks, bid-public-kit and web-guardrails.
- `pnpm install --frozen-lockfile` passes with the lockfile change. `axe-core` is pinned to 4.11.4, the same version as
  `packages/ui`, `marketing-ui` and `staff-ui`.

## Code quality

- A small single-purpose component, `DetailNotFound`. The copy is one typed table (`DETAIL_NOT_FOUND_COPY`) keyed by
  kind, so adding a kind is data, not code (open/closed). The two route files are now one line each.
- Nits, not blocking:
  - "LAX Shop" is hard-coded in `artwork-detail-state.tsx`, but `LAX_PRODUCT_NAMES.shop` exists in `@auction/branding`
    (`artwork-structured-data.ts` already uses it). Using the constant keeps the family name in one place.
  - The new link uses `FOCUS_RING` while the back link next to it uses `shop-focus-ring`. Both are in use in Shop, but
    CSW-30 will merge them later, so one choice per component reads better.
  - `detail-not-found.tsx` sits in `components/artwork/`, but it serves artists and categories. A `components/catalogue/`
    home would fit better.

## Earlier review on this branch

The review in commit `d271f874` was written independently, at the same time, and says **FIX FIRST**. Its one blocker is
that the new "Browse artists" and "Browse categories" link is a 24px-tall target and the page's only action. Its
`review-shots/` folder stays on this branch. I checked that point and keep **SHIP**, for these reasons:

- 24px meets WCAG 2.5.8 (Target Size, Minimum). The 44px target is plan group 7, PR 8 (CSW-35/CSW-37: "back link and
  breadcrumb", "the small buttons and the `link` variant minimum"). It is not part of CSW-62's fix.
- The link reuses Shop's existing `shop-inline-link` pattern. That pattern is 24px everywhere it appears, for example in
  `artwork-unlisted-state.tsx` and the account and order links. Making just this one link 44px would create a second
  inline-link style, against design rule 1 ("never restyle shared elements beyond scope"). The right fix is the group 7
  target PR, which covers every Shop inline link at once.
- I agree with its should-fix to assert the heading by accessible name (`getByRole("heading", { name: title })`) rather
  than by `textContent`. That is a nit.

That review does not mention the issue above under Accessibility. The "← Back to LAX Shop" link that this PR fixes is
hidden under the fixed header on every `ArtworkDetailState` page, because `.shop-page--detail` has no header offset. It is
an existing problem, but it is the more important follow-up of the two.

## Re-check of the new head `5fb811bc` (after the parallel review's fixes)

The PR head moved from `6b72eca6` to `5fb811bc`. That is a merge of `origin/main` plus "detail 404 links are 44px touch
targets; copy lives in content". I re-checked the PR's own changes:

- `catalogue.css` adds an `@media (pointer: coarse)` rule that gives `.shop-detail__back` and `.shop-detail__action` a
  44px `min-height`. Desktop (fine pointer) is unchanged, and so are the words, colour, underline and font. It is scoped to
  the detail-state links (the Browse link, plus the unlisted edition's link in `artwork-unlisted-state.tsx`). That is a
  narrow, intended change, so it is fine under design rule 1.
- The copy moved to `content/catalogue-not-found-copy.ts`, and `DetailNotFound` moved to `components/catalogue/`. That
  resolves my nit about the folder.
- The heading test now uses the accessible name.
- Checks on `5fb811bc`, after rebuilding Shop's workspace dependencies:
  - Shop `vitest --maxWorkers=2` on `components/catalogue`, `components/artwork`, the `artists`, `categories` and
    `artworks` routes, and `global-error`: 89 passed;
  - `tsc`: clean;
  - biome: clean.

**The verdict stays SHIP.** These changes remove the one disagreement between the two reviews. The hidden back link is
still an existing problem and needs its own follow-up PR.

## Appended by the parallel review session (restored verbatim)

### Fixes after review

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

## Fixes after review (re-check nits, at `78a983bf`)

These answer the two nits in the SHIP review above that the first fixes didn't cover. The folder nit is already done in `5fb811bc`.

- **"LAX Shop" is hard-coded in `artwork-detail-state.tsx`.** Fixed. The back link reads `LAX_PRODUCT_NAMES.shop` from `@auction/branding`. It renders the same "← Back to LAX Shop", and the existing test still asserts that name.
- **`FOCUS_RING` next to `shop-focus-ring`.** Fixed. `DetailNotFound`'s Browse link and the unlisted edition's link use `shop-focus-ring`, like the back link beside them.
  - Both draw the same 2px `--color-ring` outline at a 2px offset. Measured on the production build: `solid 2px rgb(0,0,0) offset 2px`, as before.
  - A test asserts every link in the state uses `shop-focus-ring`.
- **Not fixed (out of scope, carried forward):** the hidden back link under the fixed header (`.shop-page--detail` header offset), and `/artists/<unknown>` answering 200 (CSW-44).
- **Gates:**
  - Shop `vitest --maxWorkers=2`: 818 pass. `tsc` and `next build` pass.
  - `biome check` and the 14 guardrail lints pass.
  - Captures of `/categories/zzz-nope`, light and dark, at 1280px and 375px touch (not committed), show the same text, colour and sizes as `5fb811bc`: 44px on touch, 21px and 24px on desktop.

## Final recheck (head 78a983bf)
Verdict: SHIP

Re-checked on `78a983bf`, the current PR head. It merges cleanly with today's `main` (`1df7caeb`, which now includes #1659 and #1661).

### Every finding from both reviews

| Finding | Source | Status on `78a983bf` |
|---|---|---|
| Browse link (and back link) under 44px on touch | parallel review, must fix | **Fixed.** Measured on the production build at 375px with touch: "← Back to LAX Shop" 126×44, "Browse artists" and "Browse categories" 303×44. At 1280px (fine pointer) they're unchanged: 126×21 and 100×24 / 130×24. |
| Heading test coupled to markup | both reviews, should fix | **Fixed.** `getByRole("heading", { level: 1, name })`. |
| Copy and component in `components/artwork/` | both reviews, nit | **Fixed.** `content/catalogue-not-found-copy.ts` and `components/catalogue/detail-not-found.tsx`. |
| "LAX Shop" hard-coded | SHIP review, nit | **Fixed.** It uses `LAX_PRODUCT_NAMES.shop`, and renders "← Back to LAX Shop". |
| `FOCUS_RING` next to `shop-focus-ring` | SHIP review, nit | **Fixed.** Every link in the state uses `shop-focus-ring`. |
| `.shop-page--detail` has no header offset, so the back link is hidden (WCAG 2.4.11) | both reviews, existing | **Still open, not caused by this PR.** At y=32 the back link sits under the fixed header at both widths and in both themes (`elementFromPoint` hits the header). It needs its own PR. |
| `/artists/<unknown>` answers 200 | both reviews, existing | **Still open (CSW-44).** Measured again: artist 200, category 404. |

### Nothing new broke

- The diff against `main` is the 8 Shop files listed in the fixes log. The `axe-core` and lockfile change has dropped out because `main` already has it. The touch rule in `catalogue.css` is scoped to `.shop-detail__back` and `.shop-detail__action` inside `(pointer: coarse)`.
- The words, the aubergine link colour (`rgb(90,42,92)` light, `rgb(214,168,212)` dark) and Outfit are unchanged. No navy, no new face, logo untouched.
- No horizontal scroll at 375px (`scrollWidth` 375).

### Screenshots

These are in `final-shots/` on this branch: `/artists/zzz-nope` and `/categories/zzz-nope` from a local production build against a stub API that answers 404, light and dark, at 375px (touch) and 1280px.
- Dark is set with the `lax_theme` cookie, and both pages render dark with it.
- Without the cookie, a dark system preference doesn't darken the category 404. That page answers HTTP 404, and the theme is chosen server-side from the cookie. This is how Shop already themes, not something this PR changes.

### Gates on `78a983bf`

- Shop `vitest run --maxWorkers=2`: 131 files, 818 tests pass.
- `tsc --noEmit` (Shop): clean. `next build` (Shop): passes.
- `biome check` on the changed files.
- 14 guardrail lints pass: `ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `staff-legacy-shell`, `web-barrel-imports`, `bid-public-kit`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`.
- CI on `78a983bf`: all 40 checks finished, every one success or skipped (path-filtered). That includes `static-checks`, `build`, `test`, `browser-gates` and all 4 `shop-v1-phase-smoke` parts.

No blocking item is left. The two remaining items are existing problems outside CSW-62 and need their own PRs.
