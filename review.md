# Review: PR #1701, `CardLink` + Coming up (bid-home-ux H1, H2, H4, H5)

Reviewed head `d7a6db00` against `docs/design/bid-home-ux.md` on `main` (sections 2 and 3b, and PR 1 in section 8). I checked the code, re-ran the tests and lints myself and opened the screenshots. I did not rely on the PR body.

## Summary

The scope is right. The diff touches only `home-sale-card.tsx` and its test, and adds `card-link.tsx`, its test, the barrel export and the `./card-link` subpath. `MarketingWorkCard`, `lot-card.tsx`, the department, artist and press cards and `art-hub-spotlight.tsx` are untouched. The pattern is mostly sound:

- one real link (the title), stretched with `::after`;
- Consign a work and Remind me raised to `z-10`;
- the focus ring drawn on the card through `:has([data-card-link]:focus-visible)`;
- hover, zoom and reduced motion all come from the kit's existing tokens and `hover-press.css`.

The tests fail without the change, and Tailwind `@source` covers marketing-ui in every consuming app.

Two defects block it:

1. **The drawn "Preview" / "View sale" button cannot be clicked.** `buttonVariants` includes `relative`, so the cue paints above the link layer and swallows every click, cmd-click and middle-click on the most prominent target on the card. The jsdom tests cannot see this.
2. **The `CardLink` API cannot be adopted by the Bid lot card without changing `CardLink`.** It hard-codes `next/link`, and `lot-card.tsx` needs its pluggable `LinkComponent` (search's view-transition link). This breaks the "build once, adopt without change" requirement of H3 and F1 before PR 2 starts.

The focus-on-Remind-me screenshot also does not show what its name says, and the cue and Remind me now have different heights in the same row.

## Findings

### 1. Clicking the drawn Preview / View sale button does nothing (blocker)

- **Where:** `packages/marketing-ui/src/card-link.tsx:88-93` (`CardLinkCue`), used at `apps/web/src/components/sections/home/sections/home-sale-card.tsx:122`.
- **Cause:** the cue's class comes from `buttonVariants({ variant: "primary" })`, which starts with `relative`. I rendered the real component and printed it: `relative inline-flex shrink-0 select-none … lax-focus lax-target lax-press … hover:bg-lax-ink-hover …`. A positioned element with `z-index: auto` that comes later in the DOM paints above the title link's `::after` (inset 0, `z-index: auto`), so it is the hit-test target.
- **Failure scenario:** a visitor clicks "Preview" on a Coming up card and nothing happens. Cmd-click, middle-click and "Copy link" on the button do nothing either. The button also shows its own hover colour and the `lax-press` scale while held, so it looks live. This is the card's primary call to action, so the most likely click fails, which defeats H1 and H2.
- **Proof:** a minimal Chromium reproduction of the same structure (scratch script, not committed). `document.elementFromPoint` at the centre of the cue returns the `<a>` when the cue is static, and the `<span>` once it has `position: relative`. Remind me (`relative z-10`) correctly returns the `<button>`.
- **Why the tests miss it:** jsdom does no layout or hit-testing. `expect(cue.closest("a")).toBeNull()` passes while the click is dead.
- **Fix:**
  - In `CardLinkCue`, merge `pointer-events-none` into the class with `cn(className, "pointer-events-none")`, so every future consumer is safe whatever look it passes. Optionally also add `static`.
  - Add a browser test (Playwright, against the Coming up section or a small fixture page) that clicks the centre of the cue, the cover, the meta text and the card padding, and asserts navigation to the sale href. It should also click Remind me and Consign a work and assert they do not open the sale.
  - Once the cue cannot be hovered, give it its hover look from the card (`.lax-card:hover` / `group-hover:`) if a hover state is wanted. Otherwise leave it at rest.

### 2. `CardLink` cannot render through the Bid lot card's link component (H3/F1 adoptability)

- **Where:** `packages/marketing-ui/src/card-link.tsx:2` and `:40-53`. `CardLink` always renders `next/link`'s `Link`.
- **Failure scenario:** PR 2 moves `apps/web/src/components/lot-card/lot-card.tsx` onto `CardLink`. That card draws its title through a pluggable `LinkComponent?: ComponentType<LotCardLinkProps>`. Search passes `CatalogLotLink`, which renders `LotViewTransitionLink` so the lot's picture and title morph into the lot page (`apps/web/src/components/marketing/catalog-lot-views.tsx:99-101`, `:137`). `CardLink` has no way to accept that component. PR 2 would have to either change `CardLink` or drop the view transition on search, and the spec requires the API to be adoptable "without change". `MarketingWorkCard` and `art-hub-spotlight.tsx` (plain `next/link`) do fit as written.
- **Fix:** let `CardLink` take the link component, as the kit's `ButtonLink` already does (`Link={Link}`). For example, add `Link?: ComponentType<…>` defaulting to `next/link`. Alternatively, also export the class string (`CARD_LINK_CLASS`) plus the `data-card-link` attribute, so any link component can be stretched. Add a test that renders `CardLink` with a custom link component and asserts the component received `href`, the stretch classes and `data-card-link`.

### 3. The "focus on Remind me" screenshot does not show Remind me focused; no keyboard or reduced-motion evidence

- **Where:** `docs/pr-screenshots/card-link-coming-up/coming-up-3-focus-remind-1440-{light,dark}.png`, and `coming-up-3-hover-1440-*.png`.
- **What I saw:**
  - In `focus-remind`, the second card has the whole-card ring, which means its title link is focused. The first card's Remind me shows no focus ring of its own.
  - In `focus-link`, the first card is ringed.
  - So the "remind" shot was taken one stop too far (or Tab skipped Remind me).
  - The hover shot also still carries the card-2 focus ring, so hover and focus are mixed in one image.
- **Why it matters:** the two things that most need proof are unproven:
  - a raised control keeps its own ring while the card ring stays off;
  - Remind me is in the tab order between card 1's link and card 2's link.

  Section 7 also asks for reduced motion and keyboard only, and section 8 asks for a keyboard and screen reader walk. None of that is in the PR.
- **Fix:**
  - Retake `focus-remind` by tabbing from card 1's title to its Remind me. Before capturing, assert `document.activeElement` is the Remind me control and that card 1 shows no whole-card ring.
  - Retake the hover shot with focus cleared (`blur()` / click on the page background first).
  - Add one reduced-motion hover shot (no lift or zoom, underline kept).
  - Record the Tab order (title → Consign a work if present → Remind me → next card) and the screen reader name ("Winter Evening Sale", link, with no "Preview" announced) in the PR.

### 4. Preview (36px) and Remind me / Consign a work (44px) now differ in height in the same row

- **Where:** `apps/web/src/components/sections/home/sections/home-sale-card.tsx:122` (the cue uses the default `size: "md"`) against `packages/marketing-ui/src/card-link.tsx:69` (`[&_:is(a,button)]:min-h-11` on raised controls).
- **Failure scenario:** on any fine-pointer device, the black Preview button is visibly shorter than the Remind me button beside it. This shows in `coming-up-3-1440-light.png`, `coming-up-1-768-dark.png` and `coming-up-mix-375-dark.png`. Before the PR they were the same height. It is a visible regression in the row's alignment.
- **Fix:** draw the cue at the same height as the raised controls, with `buttonVariants({ variant: "primary", size: "lg" })` (44px at every pointer). Raised controls must be at least 44px under H4, so the row should be 44px throughout.

## Nits

- `card-link.tsx:45`: the link sets `focus-visible:outline-none` and relies entirely on the card's `:has()` ring. If a consumer forgets `CARD_LINK_CARD`, or in a browser without `:has()`, keyboard focus is invisible. Consider moving the `outline-none` into `CARD_LINK_CARD` as `[&_[data-card-link]]:focus-visible:outline-none`, so the link keeps its own ring unless it sits in a proper card. Wrapping that in `@supports selector(:has(*))` would also cover old browsers.
- `card-link.tsx:43` and `:49`: `data-card-link=""` comes before `{...link}`, so a stray prop could overwrite the attribute the focus ring depends on. Put it after the spread.
- `home-sale-card.test.tsx:4-12` and `:102`: the `HomeSaleRemind` mock is always a `<button>`, so the signed-out branch (a sign-in `ButtonLink`, which adds a second link to the card) is never rendered. "A click on it opens nothing" only proves the click was not `preventDefault`ed, not that it lands on the control rather than the layer. That needs the browser test in finding 1.
- `home-sale-card.test.tsx:118`: the regex `(^|\s)hover:` passes while the card carries `motion-safe:hover:ring-1`. That is fine (Tailwind v4 gates `hover:` behind `(hover: hover)`), but the test name implies there are no `hover:` utilities at all.
- The `coming-up-mix-*` set is a mix of Preview and Consign cards, not the section 7 "mixed row (portrait painting, watch, car, handbag)". That case belongs to PR 4 (strip), but the name may mislead whoever reviews PR 4.

## Checked and correct

- **Scope (H1, H2, H4, H5 only):** the diff changes `home-sale-card.tsx` and its test, and adds `card-link.tsx`, its test, the index export and the `./card-link` package export, plus screenshots. These are unchanged: `MarketingWorkCard`, `lot-card.tsx`, the department, artist and press cards, `art-hub-spotlight.tsx`, `home-sale-remind.tsx`, `home-coming-up.tsx`.
- **H1:**
  - the existing title link is stretched (`after:absolute after:inset-0 after:content-['']`), and the article is `relative`;
  - nothing positioned sits between the article and the link (`h3` and the content `div` are static);
  - the title's `line-clamp` would not clip the layer, because the containing block is the article;
  - the cover keeps `alt=""`;
  - the no-cover card is still one link (test, plus the `nocover` screenshots).
- **H2:**
  - for an action going to the sale href, the action is drawn as an `aria-hidden` span with no second link, and the accessible name is the title only;
  - Consign a work stays a real `ButtonLink` inside `relative z-10`, keeping its `sr-only` title;
  - Remind me (`SaleroomFollowToggle`: a button when signed in, a sign-in link when signed out) is wrapped in `relative z-10`;
  - my hit-test reproduction confirms a `z-10` control receives its own click.
- **H4:**
  - the card ring uses the same outline and `ring` colour as `FOCUS_RING`, on the card via `:has([data-card-link]:focus-visible)`, so it does not fire when Remind me or Consign has focus (from the selector; see finding 3 for the screenshot);
  - `--color-ring` is defined for Shop and lax.art in light and dark, so the ring fits the family;
  - hover uses `MARKETING_CARD_LIFT` and `lax-card-media` (`MarketingCardMedia`), gated in `hover-press.css` by `(hover: hover) and (pointer: fine)`;
  - reduced motion (the OS setting plus `data-reduce-motion`) turns off the lift and zoom;
  - raised controls get `min-h-11 min-w-11`, with a 12px gap (`gap-3`) between controls.
- **H5:** text inside the card cannot be drag-selected. This is accepted and documented in the `CardLink` comment.
- **Motion and colour:** no new motion tokens or colours. `check-colour-utilities` and `check-compositor-only` pass.
- **Dark mode:** the cards, ring and buttons read correctly in every `*-dark.png` I opened (1-768, 3-1440 focus-link, mix-375).
- **Tailwind `@source` (lesson #635):** `packages/marketing-ui/src/**/*.{ts,tsx}` is in `apps/web/src/app/globals.css`, `apps/shop/src/app/base.css`, `apps/art/src/app/base.css` and `apps/account/src/app/globals.css`. Those are all four apps that depend on `@auction/marketing-ui`.
- **API fit, other than finding 2:**
  - `MarketingWorkCard` has an article and static title, its overlay action is already `z-[2]`, and its `action` and subtitle slots are `div`s that `CardLinkRaised` can wrap;
  - `art-hub-spotlight.tsx` already uses the same `::after` pattern with an `aria-hidden` cue that is not positioned, and `art-focus-ring` uses the same `--color-ring`.
- **Tests fail without the change:** with `home-sale-card.tsx` reset to `main` and the PR's test kept, 7 of 10 tests fail (all of the new "whole-card link" block).
- **Screenshots present:** all 56 base shots: {1, 2, 3, consign, mix, nocover, nocover3} × {1440, 768, 375, 320} × {light, dark}, plus focus and hover at 1440. The ones I opened show the states their names say, except `focus-remind` (finding 3).

## Commands run

```
git fetch origin main pull/1701/head:pr1701 && git checkout pr1701
pnpm install --frozen-lockfile --ignore-scripts
npx turbo run build --filter=@auction/marketing-ui^... --concurrency=2
npx turbo run build --filter=@auction/web^... --concurrency=2
(packages/marketing-ui) npx vitest run src/card-link.test.tsx --maxWorkers=2                 # 6 passed
(packages/marketing-ui) npx vitest run --maxWorkers=2                                        # 120 files, 781 passed
(apps/web) npx vitest run src/components/sections/home/sections/home-sale-card.test.tsx --maxWorkers=2   # 10 passed
(apps/web) npx vitest run src/components/sections/home src/lib/home-sections --maxWorkers=2  # 20 files, 104 passed
# test-fails-without-change: main's home-sale-card.tsx + PR test -> 7 failed / 3 passed, then restored
# rendered HomeSaleCard in vitest and printed the cue's className (contains `relative`)
node <scratch>/hit-repro.cjs   # Chromium elementFromPoint: static cue -> <a>, relative cue -> <span>, z-10 Remind -> <button>
npx biome check <6 changed source files>                       # clean
pnpm --filter @auction/web lint                                # clean (biome + 6 scripts)
pnpm --filter @auction/marketing-ui lint                       # clean
node scripts/check-bid-public-kit.mjs                          # ok
node scripts/check-undeclared-imports.mjs                      # passed
node scripts/check-compositor-only.mjs                         # ok
node scripts/check-web-guardrails.mjs                          # ok
bash scripts/check-ui-guardrails.sh                            # ok
(packages/marketing-ui) npx tsc -p tsconfig.json --noEmit      # 0
(apps/web) npx tsc -p tsconfig.json --noEmit                   # 0
```

Verdict: FIX FIRST

## Fixes after review

Fixed on `feat/card-link-coming-up` (PR #1701): `origin/main` merged first (no conflicts, `e5907341`), then one commit per finding.

| # | Finding | Fix commit | Evidence |
|---|---|---|---|
| 1 | Drawn Preview / View sale button swallowed clicks (blocker) | `cfd28151` | `CardLinkCue` merges `pointer-events-none`; I used that rather than `static`, since the cue then also stops reacting to hover and press, and the button look stays whatever the consumer passes. New Chromium spec `apps/web/e2e/coming-up-card-link.spec.ts` on a new `/dev/coming-up` fixture page (gated like `/dev/cover`): clicks cue, cover, meta text, padding and title and asserts navigation to the sale; middle-click on the cue opens a tab; Consign a work goes to `/sell`; Remind me signed out requests `/api/auth/login?next=<sale>` and signed in stays on the page. Without the fix, the cue click and middle-click time out; with it 10/10 pass. The cue got no card hover look (left at rest, as the review allows). |
| 2 | `CardLink` could not render through the Bid lot card's link component | `688356e9` | `CardLink` takes `Link` (default `next/link`), as `ButtonLink` does. Unit test: custom component receives `href`, stretch classes and `data-card-link`. |
| 3 | Focus-on-Remind-me screenshot wrong; no keyboard or reduced-motion evidence | `f27e5495` | All shots retaken from the fixture page. `focus-remind` is taken after asserting the active element is card 1's Remind me button, card 1 outline `none`, button ring 2px solid. Measured tab order: See all, card 1 title (card ring solid, link outline none), card 1 Remind me, next. Hover retaken with focus on `BODY`; computed `translate 0 -1px`, `scale 1.02`. New `coming-up-3-hover-reduced-motion-*` (computed `none`, underline kept) and `coming-up-long-title-320-*`. I opened the focus, hover, reduced-motion, 320, 375 and 768 shots myself. Dev badge and cookie banner were hiding parts of the small-viewport shots, so they are hidden in the capture. Not done: a walk with a real screen reader; the name is "Winter Evening Sale", link, with Preview `aria-hidden`. |
| 4 | Preview 36px against Remind me 44px | `5d15fb38` | Cue uses `buttonVariants({ variant: "primary", size: "lg" })`. Unit test for `h-lax-control-lg`; Chromium test asserts equal heights; the retaken shots show matching buttons. |
| Nit 1 | Link relies on `:has()` ring | `688356e9` | `outline-none` moved into `CARD_LINK_CARD`, gated on `supports-[selector(:has(*))]`; the link keeps its own outline elsewhere. Unit test; measured in Chromium: link outline `none` inside the card, ring on the card. |
| Nit 2 | `data-card-link` before the spread | `688356e9` | Now after the spread; unit test passes a conflicting prop. |
| Nit 3 | Remind me mock never rendered signed-out branch | `cfd28151` | Covered by the browser test (signed-out link and signed-in button). |
| Nit 4 | Hover test name | `5d15fb38` | Renamed to "adds no hover: utility of its own". |
| Nit 5 | `coming-up-mix-*` naming | `f27e5495` | Renamed `coming-up-preview-consign-*` (git mv). |

Checks after the fixes: `tsc --noEmit` clean in `marketing-ui` and `apps/web`; `biome check` clean; `marketing-ui` vitest 120 files / 785 passed; `apps/web` home sections 20 files / 105 passed; web and marketing-ui lint, `check-compositor-only`, `check-ui-guardrails`, `check-bid-public-kit`, `check-undeclared-imports` pass. PR body updated.

## Final recheck (head f27e5495)

Rechecked `feat/card-link-coming-up` at `f27e5495` against this review and `docs/design/bid-home-ux.md` on `main` (`87515672`). The branch is 0 commits behind `origin/main`, and `git merge-tree` against `origin/main` is clean, so no merge was needed. To check each fix, I reverted only that fix's source hunk in my local checkout, ran the tests, and then restored the file. Nothing was pushed to the PR branch.

### Per finding

| # | Fix real? | Scenario re-run | Reverse-apply of the fix hunk |
|---|---|---|---|
| 1 | Yes | Real Chromium against `next dev` on `/dev/coming-up`, using `page.mouse.click` at the centre of each target and checking `elementFromPoint` there. **Preview cue, cover, meta text and card padding (5px in from the bottom-right corner) all hit the title `<a>` and navigate to `/sales/fixture-sale-N`.** Covered layouts: `preview-consign`@1440 (cards 0 and 2), `1` (feature)@1440 and @375, `nocover`@768, `3`@320 signed in (all 3 cards). **Consign a work** goes to `/sell` and never opens the sale. **Remind me** signed out is its own link to `/api/auth/login?next=…` (not the sale). Signed in it is a `<button>`, and the URL stays on `/dev/coming-up`. The PR's own spec `e2e/coming-up-card-link.spec.ts` passes 10/10. | With `cn(className, "pointer-events-none")` reverted to `className` in `CardLinkCue`: `card-link.test.tsx` fails 1/10 ("takes no pointer events…"), `home-sale-card.test.tsx` fails 1/11. After rebuilding `marketing-ui` dist, the e2e spec fails "a click on the Preview button opens the sale" and "a middle-click on the Preview button…" (`toHaveURL` timeout), and the other 8 pass. |
| 2 | Yes (the `CardLink` API) | `CardLink` takes `Link` (default `next/link`). `LotViewTransitionLink` forwards the rest of its props, so `data-card-link` and the stretch classes reach the `<a>`. | With `Link` ignored (always `NextLink`): the "renders through it, giving it the href, the stretch classes and data-card-link" test fails. |
| 3 | **Partly** | I measured the tab order live in Chromium (light and dark): Skip link → See all → card 1 title (card outline solid 2px, link outline none) → card 1 Remind me (own outline solid 2px, card outline none) → card 2 title → and so on. Aria snapshot of the card: link "Winter Evening Sale", link "Remind me", with no "Preview". `focus-link`, `hover` (focus cleared), `hover-reduced-motion` (underline, no lift or zoom), `long-title-320`, `preview-consign-375-dark` and `3-1440` show what their names say. **But `coming-up-3-focus-remind-1440-light.png` still shows no focus ring on card 1's Remind me** (zoomed crop: plain 1px border, the same as cards 2 and 3). The dark twin does show the 2px ring, and so does a live capture in light mode. The light shot was captured without focus on the button. | n/a (screenshots) |
| 4 | Yes | `Preview is as tall as Remind me` passes in Chromium. The retaken shots show matching 44px buttons. | With `size: "lg"` removed: `home-sale-card.test.tsx` fails "draws Preview as tall as the raised controls beside it (44px)", and the Chromium height test fails with `Expected: 44, Received: 36`. |
| Nit 1 | Yes | — | Deleting the `supports-[selector(:has(*))]:…:outline-none` line fails "takes the link's own outline away only where the card draws the ring instead". |
| Nit 2 | Yes | — | Moving `data-card-link` back before the spread fails "keeps data-card-link … whatever else is passed". |
| Nits 3–5 | Yes | Signed-in and signed-out Remind me are covered by the browser test (above). The hover test is renamed, and `preview-consign` is renamed. | — |

### New problems

1. **CI is red: `static-checks` fails at "E2E tag guard"**, and `ci-result` fails because of it. `pnpm lint:e2e-tags` reports: `coming-up-card-link.spec.ts:29: missing tier tag in "Coming up card link"`. Every new `test.describe` needs one of `@smoke @journey @a11y @roles @visual @optin`. The spec only runs with `PLAYWRIGHT_E2E=1` against a server started with `COVER_FIXTURE_REVIEW=1`, so `@optin` fits. With `"Coming up card link @optin"` applied locally (not pushed), `check-e2e-tags` and `check-e2e-project-routing` both pass. The fixer's evidence never ran this guard. Because the job stops at the first failure, I ran the static-checks steps after it locally: root `biome check .`, z-schema-transform, test-mocks, client-copy, brand-name, compositor, route-js-budget, legal-names, deps, datetime, client-boundary, web-hop-links, web-barrel-imports and `check-layers`. All pass. Every other CI job is green: build, web vitest 1–8, test, browser-gates, art/account browser gates, docker images and the rest.
2. **(Not blocking, for PR 2.)** The search link component cannot be passed straight to `CardLink`. `<CardLink Link={CatalogLotLink}>` fails `tsc`: `href` is `Url` in `CardLinkComponent` but `string` in `LotCardLinkProps`, and `exactOptionalPropertyTypes` rejects `className?: string | undefined`. A small adapter does compile: one that narrows `href` with `String(href)`, drops an undefined `className` and closes over `lotId`. So `CardLink` itself does not need to change. PR 2 should build that adapter once per lot, for example with `useMemo`, and not inline on every render, or the link would remount each time. Widening `CardLinkComponent` would also work.

### Checks run at f27e5495

```
(packages/marketing-ui) npx vitest run --maxWorkers=2                                     # 120 files, 785 passed
(apps/web) npx vitest run src/components/sections/home src/lib/home-sections --maxWorkers=2  # 20 files, 105 passed
(apps/web) PLAYWRIGHT_E2E=1 playwright test e2e/coming-up-card-link.spec.ts --project=public-chromium --no-deps  # 10 passed (next dev, local chromium)
own Chromium hit-test + click script (scratch)       # all cue/cover/meta/padding clicks -> sale; Consign -> /sell; Remind me never the sale
own Chromium tab-order / computed-outline / aria snapshot script (scratch), light and dark
tsc --noEmit: marketing-ui 0, apps/web 0;  biome check (6 changed files) clean;  pnpm exec biome check . clean
pnpm --filter @auction/web lint 0;  pnpm --filter @auction/marketing-ui lint 0
check-bid-public-kit, check-undeclared-imports, check-compositor-only, check-web-guardrails, check-ui-guardrails: ok
pnpm lint:e2e-tags                                    # FAIL: missing tier tag (as in CI)
GitHub checks on f27e5495: static-checks failure, ci-result failure; all others success (shop-v1-phase-smoke skipped)
git merge-tree origin/feat/card-link-coming-up origin/main   # clean; 0 behind
```

### What is left before shipping

1. Add a tier tag (`@optin`) to the `test.describe` title in `apps/web/e2e/coming-up-card-link.spec.ts`, and get `static-checks` and `ci-result` green.
2. Retake `coming-up-3-focus-remind-1440-light.png` with focus actually on card 1's Remind me (the 2px ring visible, as in the dark twin).

The code fixes for findings 1, 2 and 4 and the nits are real, and each one is protected by a test that fails without it.

Verdict: FIX FIRST
