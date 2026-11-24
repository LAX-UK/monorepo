# Review: PR #1709, card link across the LAX family (bid-home-ux H3, F1, F5; PR 2 in section 8)

I reviewed head `89d4973c` against `docs/design/bid-home-ux.md` on `main` (`8b428be1`). That covers H3, F1–F5 and PR 2 in section 8. I also used the lessons in the #1701 review notes (`origin/review-notes-pr1701-review:review.md`).

I re-ran the tests and every static guard myself. I clicked the cards in real Chromium against `next dev` for web, shop and art, compared screenshots before and after the change, and read the CI logs. I did not rely on the PR body.

## Summary

Most of the mechanics are right:

- **One stretched title link per card.** `MarketingWorkCard`, `MarketingArtistCard`, the Bid lot card, the department tiles, the press cards and the Art Hub spotlight all have one title link stretched over the card. The hidden duplicate picture links are gone.
- **Clicks.** Picture, meta and padding open the card on every card I clicked: Bid sale page, search, home, department, artist and press cards, plus the Shop edition, lax.art artwork and spotlight cards.
- **Raised controls keep their own job.** The heart, quick look, the bidder-state "Bid £N" button, the Follow buttons, the artist link and Enquire all receive their own clicks and do not open the card.
- **Search view transition.** It still fires through the widened `CardLink` with no adapter (one `startViewTransition`, then navigation to the lot).
- **Shop and lax.art at rest.** Screenshots before and after are pixel-identical (1440 and 375, light and dark).
- **Hover.** Hover is the same across the family: `translate 0 -1px` and media `scale 1.02`, and none under reduced motion.
- **Static guards.** Every static-checks guard passes, including `lint:e2e-tags`.

It is not ready. The issues, in order:

- **CI is red** on two jobs:
  - `browser-gates`: three existing `@smoke` lot card tests still look for the picture link the PR removed.
  - `art-browser-gates`: the new art spec runs in CI against a production build and gets 404 on `/dev/work-card`.
- **Accessibility regression.** The picture's alt text is now exposed on every Bid lot card and on the Shop and lax.art cards, so screen readers read the title twice.
- **Double focus ring.** The Art Hub spotlight draws two focus rings.
- **Second link on lot cards.** The lot card's "Bid" action is a second link to the lot, named only "Bid".

## Findings

### 1. CI `browser-gates` fails: three `@smoke` lot card tests still use the removed picture link (blocker)

- **Where:** `apps/web/e2e/lot-card-clean-image.spec.ts:283`, `:298`, `:349`. Each calls `pictureBox(card).locator("a").first()`, which waits for an `<a>` inside `[data-testid=lot-card-media]`.
- **Failure scenario:** the PR deletes that link (`apps/web/src/components/lot-card/lot-card.tsx:141`, the `LinkComponent aria-hidden tabIndex={-1}` wrapper is removed). The `browser-gates` job on `89d4973c` therefore fails three tests: "phone: … a tap on the picture opens the lot page", "every card button names what it does…" and "a collector … leaves a bid…". Each fails with `locator.getAttribute: Test timeout of 30000ms exceeded` (3 failed, 104 passed). The PR body's evidence lists only the new `@optin` specs, so this was missed.
- **Fix:**
  - Read the lot href from the card's one link: `card.locator("a[data-card-link]").getAttribute("href")`.
  - For the phone test, tap the centre of `pictureBox(card)` itself. That tap now lands on the title's layer, which is exactly what H3 promises.

### 2. CI `art-browser-gates` fails: the new lax.art spec runs against a production build without `CARD_FIXTURE_REVIEW=1` (blocker)

- **Where:** `apps/art/e2e/work-card-link.spec.ts:41`. The skip checks only `PLAYWRIGHT_E2E`. `apps/art/src/app/dev/work-card/page.tsx:31` answers 404 in production unless `CARD_FIXTURE_REVIEW=1`.
- **Failure scenario:** the art PR gate sets `PLAYWRIGHT_E2E: 1` and runs every spec against `next start`. All 9 tests × 2 projects fail at `expect(res?.ok(), "the fixture page is served")` (18 failed, 153 passed). The `@optin` tag does not keep the spec out of that job. The Shop spec (`apps/shop/e2e/work-card-link.spec.ts:41`) has the same guard and will fail the same way wherever a Shop gate runs a production build.
- **Fix:** do one of these:
  - skip unless the fixture is served (for example `test.skip(process.env.CARD_FIXTURE_REVIEW !== "1" && process.env.NODE_ENV === "production", …)`);
  - better, add `CARD_FIXTURE_REVIEW: "1"` to the art (and Shop) e2e server env, as `visual-baselines.yml:115` does with `COVER_FIXTURE_REVIEW`, so the spec really runs in CI.

### 3. The picture's alt text is now read out on every lot, edition and artwork card, so each card is announced twice (accessibility regression)

- **Where:**
  - `packages/marketing-ui/src/marketing-work-card.tsx:84`
  - `packages/marketing-ui/src/marketing-artist-card.tsx:99`
  - `apps/web/src/components/lot-card/lot-card.tsx:141`

  The picture was inside the `aria-hidden` duplicate link. The PR replaces that link with a plain `div` (or the bare `MediaBox`), so the image becomes visible to assistive technology.
- **Failure scenario:** consumers pass a real alt:
  - `alt={lot.title}`: `home-lot-grid.tsx:29`, `department-work-card.tsx:40`, `artist-works-grid.tsx:69`;
  - `alt={lot.imageAlt}`: `saleroom-lot-card.tsx:158`;
  - `alt={lot.title}`: search, `catalog-lot-views.tsx`;
  - "Title by Artist": Shop, `catalogue-artwork-card.vm.ts:63` via `shop-edition-card.tsx:45`;
  - lax.art: `art-artwork-card.tsx:31`.

  The Chromium aria snapshot of the Bid card is now `img "Flow Field No. 7"`, then the heading and link "Flow Field No. 7". On the sale page it is `img "Still Life"` then link "Still Life". On `main` the image was hidden. A screen reader user hears every card's title twice, and on Shop and lax.art also the artist. This breaks section 2 ("screen readers name it by its title") and the `CardLink` adoption rule ("images inside the card are `alt=""`"). The PR's fixtures hide the problem: the Shop and lax.art fixtures pass `imageAlt: ""`.
- **Fix:**
  - Put `aria-hidden` on the media wrapper that replaced the link, which restores `main`'s semantics exactly:
    - the `div` at `marketing-work-card.tsx:84`;
    - the `div` at `marketing-artist-card.tsx:99`;
    - in `lot-card.tsx`, the inner `<span className={cn("block size-full", frame.inset)}>` (`MediaBox` only takes `className` and `children`).
  - Status pills and badges are siblings, so they stay exposed as before.
  - Add a unit assertion that the card exposes no `img` role (or that the media wrapper is `aria-hidden`).
  - Give the fixtures a real alt so the e2e specs would catch it.

### 4. The Art Hub spotlight draws two focus rings

- **Where:** `apps/art/src/components/art-hub/art-hub-spotlight.tsx:49`, `<CardLink … className="art-focus-ring">`.
- **Cause:** `.art-focus-ring:focus-visible` is unlayered CSS (`apps/art/src/app/base.css:248`). Unlayered rules beat Tailwind's layered utilities, so `CARD_LINK_CARD`'s `[&_[data-card-link]:focus-visible]:outline-none` loses.
- **Failure scenario:** tab to a spotlight card in Chromium. The link computes `outline: solid 2px`, the article also computes `outline: solid 2px`, and the name gets a ring inside the card's ring. Every other family card computes link `none` and card `solid`. This breaks H4 and F1 ("Hover, focus, motion and tap targets are the same everywhere").
- **Fix:** drop `className="art-focus-ring"` from the `CardLink`. Without `:has()`, the link still has the kit's default outline.

### 5. The lot card's "Bid" action is a second link to the lot, named only "Bid"

- **Where:** `apps/web/src/components/lot-card/lot-card.tsx:179` raises the action, and `lotCardGridAction` is used at `catalog-lot-views.tsx:166`, `home-lot-grid.tsx:65`, `artist-works-grid.tsx:104` and `department-work-card.tsx:60`. For an open lot, `lotCardBidAction` returns `{ label: "Bid", href: lotHref }` (`lot-card-bid-action.ts:88`), the same href as the card.
- **Failure scenario:** on search, home, artist and department grids, every open lot card has two links to the lot: the title and a raised "Bid". That is two tab stops for one destination, and the second is named just "Bid", repeated card after card (WCAG 2.4.4 / 2.4.9 link purpose). In Chromium, the search card's tab order is heart → "Harbour at Dusk" → Quick look → "Bid £1,300 on Harbour at Dusk" → "Bid". The PR body says "Each card has one link", and section 2 says "one real link per card". H2 already settles this case for Coming up: an action whose href equals the card's is drawn as a cue, not a second link.
- **Fix:** in `LotCardAction`, when `action.href` equals the card href (the `kind: "bid"` case), draw it with `CardLinkCue` (an `aria-hidden` span with `pointer-events-none`, as #1701 does) and render it outside `CardLinkRaised`. "Leave a bid" (`?bid=open`) and the register steps go elsewhere and stay real raised links. Note that `CardLinkRaised` now makes this button 44px tall instead of 36px on every grid with open lots (seen in my before/after shots). That is right under H4, but the PR's screenshots do not show it, because the fixture lot is `scheduled` and has no action.

### 6. Evidence that section 8 requires for every PR is missing

- **What the PR itself says:** the 768 and 320 widths, the keyboard and screen reader walk, and the independent review are "not included yet".
- **The hover shots do not show the hover:** `side-by-side-hover-*` differs from `rest` only in the title underline (773 px in a 40px band). They were captured with reduced motion, so the H4 lift and media zoom are absent.
- **No shots for the other changed cards:** there are none for the department, artist, press or spotlight cards, even though all four change. There is also no reduced-motion shot.
- **Dev overlay:** the Next dev overlay badge sits over the Bid card in the 375 shots.
- **Fix:**
  - Add 768 and 320.
  - Retake the hover shots without reduced motion, and add one reduced-motion shot.
  - Add one shot each of the department, artist, press and spotlight cards at rest and in focus.
  - Hide the dev overlay.
  - Record the tab order and spoken names. After finding 3, the name should be the title only.

## Nits

- **No tests for four of the changed cards.** The changes to `home-departments.tsx`, `home-press.tsx`, `marketing-artist-card.tsx` and `art-hub-spotlight.tsx` have no unit test that fails without them. With the PR's source reverted to `main`, only the `marketing-work-card`, `lot-card-clean-image` and `saleroom-lot-card` tests fail. One "one link, layer, raised Follow" test per card would lock them in.
- **`card-link-source.test.ts` cannot fail on this PR.** It guards `@source`, which is already on `main`. That is fine as a guard, but it is not evidence for this change.
- **List rows are not converted.** These still carry hidden duplicate or second picture links:
  - `packages/marketing-ui/src/catalog-view/marketing-catalog-list.tsx:103` (Shop and lax.art list view);
  - `apps/web/src/components/marketing/lot-list-row.tsx`;
  - the sale page row layout (`saleroom-lot-card.tsx`, `layout="row"`), whose picture link is a second, focusable link with an `aria-label`.

  These are rows rather than cards, so arguably out of scope, but H3 says "every lot card on Bid". Say so in the PR, or schedule them.
- **The spec's "results" and "watching" do not render `lot-card.tsx`:**
  - the Results page uses `PastAuctionCard` and `ArchiveLotCardHero`, which are already whole-card `<a>` wrappers (one link; the name is the whole card text);
  - Watching uses `RecordRow`.

  Neither is changed. Only home "Recent results" goes through `HomeLotGrid`. Worth a line in the PR so the spec's list is not read as covered.
- **Spotlight image alt.** Its alt (`artist.imageAlt`) was already exposed on `main`, so this is not a regression. Now that the image sits inside a card link, `alt=""` (or `aria-hidden`) would match the adoption rule.
- **Underline on hover.** `lot-card.tsx` passes `className="hover:underline"`. Because the `::after` layer belongs to the link, hovering anywhere on the card now underlines the title. That matches Coming up, so it is fine, but it is new for lot cards and worth a word in the PR.

## Checked and correct

- **Hit-testing (Chromium, `elementFromPoint` plus real clicks)** on my own fixture page (not committed):
  - It rendered the real `SaleroomLotCard` (signed in, with `/users/me/lot-states` stubbed to "outbid"), the real search `CatalogLotGridView`, `HomeDepartmentsSection`, `HomePressSection` and `MarketingArtistCard` with Follow controls, plus the real `ArtHubSpotlight` in art.
  - Picture, estimate, lot line, artist line and padding (2px inside the corner) all hit the title `<a data-card-link>` and navigate.
  - The heart, quick look (hover, desktop), "Bid £550 on Still Life" (`?bid=open`), Follow and Follow-on-the-picture are each the topmost element at their own centre, and clicking them does not navigate.
  - Middle-click on the picture opens the lot in a new tab.
- **Touch:** on an iPhone 13 emulation, quick look is `display: none`, and a tap on the picture opens the lot.
- **The PR's own specs:** web 8/8 (`public-chromium`), Shop 16/16 and art 18/18 (desktop and mobile projects), all against `next dev`.
- **Search view transition:** a click on the picture of a search card calls `document.startViewTransition` once and lands on `/lot/harbour-at-dusk/lot-9`. `LotCardLinkProps` is now `next/link` props plus `lotId`, and `CardLink<Extra>` passes `lotId` through, so no component is rebuilt on render (resolves "New problems 2" in the #1701 notes). `tsc --noEmit` is clean.
- **One tab stop for the card link, and raised controls keep their own ring:**
  - Card link focused: card `outline: solid 2px`, link outline `none`.
  - Raised control focused: card outline `none`, the control's own outline `solid 2px`.
  - This holds on the Bid, Shop and lax.art fixtures and on the sale, search, department and artist cards (the spotlight is the exception, finding 4).
- **Ring colour per product:** `rgb(24,26,26)` on Bid, black on Shop and lax.art (`--color-ring`).
- **16 Nov lot card decisions and the one-frame rule are unchanged:**
  - nothing on the picture at rest but the status pill;
  - the heart at the end of the "Lot N" line;
  - quick look on desktop hover only (`lot-card.css` untouched);
  - `lotCardMediaClasses` and `MediaBox` are unchanged, and the Bid fixture is pixel-identical before and after at rest.
- **Accents:** no colour or token changes in the diff. `lint:compositor` and `lint:brand-name` pass.
- **No visual change outside scope (Shop and lax.art):** I captured the Shop and lax.art fixture cards, the Shop and lax.art home and artists pages, and the spotlight at 1440 and 375, light and dark, with `main`'s sources and then the PR's. All 32 pairs are pixel-identical. The Shop and lax.art home and artists pages render no cards without the API, so for those pages only the page shell was compared. The intended changes are hover-only (the `lax-card-lift` lift on work, department and press cards, H4) and the 44px raised controls on Bid (finding 5).
- **Hover across the family:** Bid, Shop and lax.art cards compute `translate: 0 -1px` and media `scale ≈ 1.02` on hover, and `none` under reduced motion.
- **Tailwind `@source`:** `packages/marketing-ui/src/**/*.{ts,tsx}` is in web `globals.css`, Shop and lax.art `base.css`, and account `globals.css`, now guarded by `card-link-source.test.ts`.
- **Lessons from #1701:**
  - no drawn cue in this PR, so no pointer-events trap;
  - raised controls use `CardLinkRaised` (`relative z-10`, min 44×44), and `absolute` merges correctly over `relative` for the overlay actions;
  - the link component adapter works through `Link={LinkComponent}`;
  - every new spec has a tier tag (`@optin`).
- **Tests fail without the change:** with the 10 changed source files reset to `main` and the PR's tests kept:
  - `marketing-work-card.test.tsx`: 3 failed / 25 passed;
  - `lot-card-clean-image.test.tsx` plus `saleroom-lot-card.test.tsx`: 5 failed / 20 passed.

  I then restored the sources.

## Commands run

```
git fetch origin pull/1709/head:pr1709 && git checkout pr1709        # 89d4973c, 1 commit on main 8b428be1
pnpm install --frozen-lockfile --ignore-scripts
npx turbo run build --filter=@auction/web^... --filter=@auction/shop^... --filter=@auction/art^... --concurrency=2
(packages/marketing-ui) npx vitest run --maxWorkers=2                                   # 792 passed
(apps/web) npx vitest run src/components/lot-card src/components/sections src/components/marketing --maxWorkers=2   # 605 passed, 10 skipped
npx tsc -p tsconfig.json --noEmit   # marketing-ui, web, shop, art: all 0
pnpm exec biome check .; node scripts/lint-queue-registry.mjs; pnpm lint:ui-guardrails; lint:client-boundary;
  lint:admin-capability-drift; lint:web-guardrails; lint:web-hop-links; lint:lib-admin-boundaries; lint:staff-legacy-shell;
  lint:bid-public-kit; lint:web-barrel-imports; lint:staff-route-composition; lint:staff-list-template; lint:datetime;
  lint:e2e-portfolio; lint:e2e-tags; lint:z-schema-transform; lint:test-mocks; lint:client-copy; lint:brand-name;
  lint:seller-commission; lint:compositor; lint:route-js-budget; lint:legal-names; lint:deps;
  node scripts/check-layers.mjs; node scripts/check-shop-api-layers.mjs              # all exit 0
next dev: web :3000, shop :3020, art :3050
PLAYWRIGHT_E2E=1 playwright test e2e/work-card-link.spec.ts   # web 8/8 (public-chromium --no-deps), shop 16/16, art 18/18
  (scratch config pointing launchOptions.executablePath at /opt/pw-browsers/chromium; not committed)
scratch fixture pages /dev/review-cards (web) and /dev/review-spotlight (art), not committed:
  elementFromPoint + real clicks, tab walk with computed outlines, aria snapshots, view-transition count,
  iPhone 13 tap, middle-click, hover computed translate/scale with and without reduced motion
screenshots 1440/375 x light/dark of fixtures, shop/art home and artists, spotlight: main sources vs PR sources, pixel diff
test-fails-without-change: git checkout origin/main -- <10 changed source files>; rebuild marketing-ui; ran PR tests; restored
GitHub checks on 89d4973c: browser-gates failure (lot-card-clean-image.spec.ts 3 failed), art-browser-gates failure
  (work-card-link.spec.ts 18 failed: fixture 404); ci-result, build, test, web vitest 1-8 and the rest success
```

Nothing was pushed to the PR branch. More than a trivial mechanical fix remains: two CI failures, plus findings 3–5, of which 5 needs a decision on the lot card action.

Verdict: FIX FIRST

## Fixes after review

Branch `bid/card-link-family` (origin/main merged in, no rebase). Fix commits: `62f5fac4` (CI), `902f2144` (findings 3–5 and tests), `ce22a801` (screenshots).

| # | Finding | Fix | Evidence |
|---|---|---|---|
| 1 | `browser-gates`: three `@smoke` lot card tests use the removed picture link | `lot-card-clean-image.spec.ts` reads the href from `a[data-card-link]` (`lotLink`), and the phone test taps the picture box's centre. The "every card button" test also asserts there is exactly one link to the lot per card. | `62f5fac4`. Not run locally (needs the e2e database); left to the `browser-gates` job. `lint:e2e-tags` and `lint:e2e-portfolio` pass. |
| 2 | `art-browser-gates`: fixture 404 in a production build | Both fixes you proposed: `CARD_FIXTURE_REVIEW: "1"` in `art-e2e-pr.yml` so the spec really runs, and the Shop and art specs skip when the fixture answers 404 without the variable (a gate that serves a production build without it has nothing to test). | `62f5fac4`. Art spec 18/18 against `next dev` (Chromium). |
| 3 | Picture alt exposed, title announced twice | `aria-hidden` on the media wrapper in `MarketingWorkCard`, `MarketingArtistCard` and the lot card's inner span. Pills and badges are siblings and stay exposed. Fixtures keep `imageAlt: ""`; the unit tests pass a real alt. | `902f2144`. New tests: `marketing-work-card.test.tsx` (no `img` role, pill and badge exposed), `marketing-artist-card.test.tsx`, `lot-card-clean-image.test.tsx`. Reverting the sources fails them (marketing-ui 2, web lot-card 7). Chromium: no exposed `img` in the Bid card. |
| 4 | Spotlight draws two focus rings | Dropped `art-focus-ring` from the spotlight `CardLink`. Better than the review's alt-only nit: also `alt=""` on the portrait (the nit's suggestion), so the name is read once. | `902f2144`. `art-hub-spotlight.test.tsx` fails without the fix (2 of 3). Chromium computed outlines after Tab: link `none`, card `solid`. |
| 5 | "Bid" is a second link to the lot | Different from the review's sketch: instead of lot-card.tsx choosing between a cue and a raised wrapper, `LotCardAction` owns it (`kind === "bid"` → `CardLinkCue`, otherwise `CardLinkRaised` + `ButtonLink`), and `LotCard` just renders the `lot-card-action` slot. One place decides, and both callers (sale page and the grids) get it. Because a raised wrapper would swallow the click, the cue is outside any raised element. | `902f2144`. New `lot-card-action.test.tsx`, updated search, artist and saleroom tests. Fails without the fix. e2e asserts one link to the lot per card. |
| 6 | Missing evidence | 768 and 320 added; hover retaken without reduced motion (computed `translate 0 -1px`, media `scale 1.02`) plus one reduced-motion hover (`translate none`); rest and focus shots for the department, artist, press and spotlight cards at 1440 and 375; dev overlay and devtools button hidden. I opened every image. | `ce22a801`, `docs/design/screenshots/card-link-family-fixes/` (29 images). Tab order of the Bid card: heart, title. |

Nits:

- **Tests for four cards:** added for department (`home-departments.test.tsx`), press (`home-press.test.tsx`), artist and spotlight. The department and press tests pass on the PR's source with or without this round's fixes, as they lock the PR's earlier change in.
- **`card-link-source.test.ts`:** left as a guard; the PR body no longer presents it as evidence for this change.
- **Rows, Results, Watching, hover underline:** written into the PR body's Scope section rather than converted.
- **Spotlight alt:** done (finding 4). `imageAlt` in the VM is now unused by the component; I left the VM alone.

Checks: `tsc --noEmit` clean in marketing-ui, web, art, shop; `biome check .` clean (3 existing warnings); all `lint:*` guards pass, including `lint:deps` (I first used `@testing-library/react` in an art test, which art does not declare, and switched to `renderToStaticMarkup`) and `lint:e2e-tags`; marketing-ui 799 passed; web lot-card, sections, marketing 629 passed (`--maxWorkers=2`).

New observation, not fixed: on the phone department rail (375), the focus ring of a tile is clipped on three sides by the rail's `overflow`, so only the left edge shows (`department-focus-375.png`). The rail comes from the home page design, not this PR; it needs vertical padding or a negative-margin pair on `ScrollRegion`. Worth its own change.

## Final recheck (head c264a423)

I rechecked from scratch at `ce22a801` (fix commits `62f5fac4`, `902f2144`, `ce22a801` on top of the `origin/main` merge `b8e85aab`). One trivial, test-only issue remained, and I fixed it in `c264a423` (details under finding 1). The product code is the same as at `ce22a801`. The branch merges cleanly into the current `origin/main` (`4f6c03e4`, 5 commits ahead).

### Each finding

| # | Status | How I checked |
|---|---|---|
| 1 | **Fixed by me in `c264a423`** (test only) | CI `browser-gates` on `ce22a801` was still red: 2 failed, 105 passed, 6 skipped.<br><br>**(a) The phone tap.** `locator.tap()` on `lot-card-media` timed out. Playwright's actionability check reports that the title's `<a data-card-link>` "intercepts pointer events". That is the H3 layer doing its job, but `locator.tap()` refuses a covered box.<br><br>**(b) "Every card button".** It ended with `seen === 0`. On the seeded sale every open lot's action is now the "Bid" cue, so no card has an action link left to count.<br><br>**Fix.** The phone test taps the picture box's centre with `page.touchscreen.tap`. The button test also counts a link-less action slot, and asserts that it reads "Bid" and holds exactly one `aria-hidden` span (the cue).<br><br>**Proof.** On a scratch Bid page (not committed), `locator.tap()` on the picture times out exactly as in CI, and `touchscreen.tap` at its centre opens the lot. The slot of an open lot reads "Bid", has 0 links and 1 `aria-hidden` span. The seeded e2e stack needs the database, so I did not run it locally. `browser-gates` on `c264a423` is the confirmation. |
| 2 | Fixed | CI `art-browser-gates` is green on `ce22a801`. The art gate sets `CARD_FIXTURE_REVIEW=1`, so the spec really runs there. Shop and art specs pass locally against `next dev`: Shop 16/16, art 18/18. |
| 3 | Fixed | With the five source files reverted to `b8e85aab` (tests kept):<br>• marketing-ui: 2 fail (work card and artist card "hidden from assistive technology");<br>• web: 1 fails (the sale page lot card picture).<br><br>Chromium aria snapshots of an open card and a Leave-a-bid card show no `img`. Each card exposes only the heading link, the heart and, where present, "Leave a bid". |
| 4 | Fixed | Reverting the spotlight fails 2 of 3 tests (one focus ring; portrait `alt=""`). The PR's `spotlight-focus-1440.png` shows one ring around the card and none on the name. |
| 5 | Fixed | Reverted, web fails 7 tests: `LotCardAction` ×3, search grid and card view, artist grid, and the saleroom "Bid" label.<br><br>**Chromium, scratch page with an `active` lot and a "Leave a bid" lot:**<br>• Every click on the open card lands on `a[data-card-link]` and opens the lot: picture, estimate, padding (3px inside the corner) and the "Bid" cue.<br>• The heart is topmost at its centre and does not navigate.<br>• "Leave a bid" is topmost and goes to `&bid=open`, not to the card.<br>• Each card has one link to its lot.<br><br>**Tab order:** heart (own ring) → "Flow Field No. 7" (card ring, link outline `none`) → "Still Life" → "Leave a bid" (own ring). |
| 6 | Fixed | I opened the spotlight focus, lot hover and department focus 375 shots. The 768/320 widths, real hover plus reduced motion, and department/artist/press/spotlight rest and focus shots are all present. The dev overlay is hidden. |

**Browser.** The PR's own card-link specs pass against `next dev` in Chromium:
- Bid: 8/8 (`public-chromium --no-deps`);
- Shop: 16/16 (desktop and mobile);
- lax.art: 18/18.

Picture, meta and padding open the card on all three. The heart, artist link, Enquire and Follow keep their own jobs.

**One-frame rule and 16 Nov decisions.** Unchanged since the first review. At rest the picture carries only the status pill, the heart sits on the "Lot N" line, and `lotCardMediaClasses` and `MediaBox` are untouched in the fix commits.

### Checks at `ce22a801` (plus the spec at `c264a423`)

- **`tsc --noEmit`:** 0 in marketing-ui, web, shop and art.
- **Biome:** `biome check .` is 0.
- **Static-checks guards:** every guard in `ci.yml` exits 0:
  - `lint-queue-registry`, `ui-guardrails`, `client-boundary`, `admin-capability-drift`;
  - `web-guardrails` and `web-hop-links`, `lib-admin-boundaries`;
  - `staff-legacy-shell`, `bid-public-kit`, `web-barrel-imports`, `staff-route-composition`, `staff-list-template`;
  - `datetime`, `e2e-portfolio`, `e2e-tags`, `z-schema-transform`, `test-mocks`, `client-copy`, `brand-name`, `seller-commission`, `compositor`, `route-js-budget`, `legal-names`, `deps`;
  - `turbo run lint --affected`, `check-layers`, `check-shop-api-layers`.
- **Not run locally:** gitleaks (no binary here). CI `static-checks` is green.
- **Vitest (`--maxWorkers=2`):**

  | Suite | Result |
  |---|---|
  | marketing-ui | 799 passed |
  | art | 885 passed |
  | shop | 833 passed |
  | web (full) | 10,763 passed, 10 skipped |
- **Integration:** the diff touches no API, worker or DB code, so there is no local integration suite to run. CI `shop-v1-phase-smoke (integration)` and every `vitest` job are green on `ce22a801`.

### Remaining

- **Must hold before merge:** `browser-gates` green on `c264a423`. It is the only red check, and the fix above is test-only.
- **Nit:** on desktop the "Bid" cue is 36px tall, while a raised action such as "Leave a bid" or a register step is 44px (`CardLinkRaised`'s minimum). A sale grid that mixes open lots and lots taking advance bids gets uneven card feet. Optionally give the cue `min-h-11`. It is not a defect under H4, because the cue is not a tap target of its own.
- **Nit:** the PR's screenshots never show an open lot, so the "Bid" cue is not pictured (the fixture lot is `scheduled`).
- **Nit:** the Shop spec's new skip comment says "the art PR gate sets it". That is copy-paste; no Shop gate sets `CARD_FIXTURE_REVIEW` yet, so in a Shop production gate the spec would skip rather than run.
- **Already noted:** the department rail clips the focus ring at 375. It comes from `ScrollRegion`, so it needs its own change.

Verdict: SHIP (once `browser-gates` on `c264a423` is green; the nits above do not block)
