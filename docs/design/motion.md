# LAX motion system (approved design)

All LAX products: LAX Bid, LAX Shop, lax.art, LAX Account, LAX Admin, Bid admin. Approved 15 Nov 2026 as recommended (MO1–MO15), open questions on their defaults (Q1–Q5).

## Principles
- Quick: every press answers within 100 ms. Leaving is always faster than arriving. No bounce or spring.
- Quiet: motion explains what happened. Only loaders and the live dot loop. Staff tools move less.
- One family: one token set in the shared LAX system; each product keeps its own accent.
- Free: CSS only. 0 KB of new JavaScript on any route. Route JS budgets/baselines are never raised. Lenis smooth scrolling is never touched (config lerp 0.1, smoothWheel, syncTouch false, anchors as today).
- Compositor only: animate transform and opacity (and clip-path for existing reveals). Never `transition: all`; no new animation of width, height, top, left, margin, box-shadow, filter, backdrop-filter or grid tracks (`grid-template-rows`/`-columns`).
- Nothing hidden at rest: server HTML and first paint show all indexable content. Hover never hides facts.

## Tokens (MO1)
Defined once in `packages/branding/public/lax-system.css`; staff values under the staff kit scope (`packages/staff-ui`). The older `--motion-duration-*` and `--motion-ease-*` names in Bid, Shop and lax.art were aliases of these and are retired: every use reads the `--lax-*` token directly (no visible change).

| Token | Public | Staff | Use |
|---|---|---|---|
| `--lax-motion-press` | 100ms | 0ms | button/card press |
| `--lax-motion-hover` | 150ms | 100ms | colour, underline, border, background on hover/focus |
| `--lax-motion-enter` / `--lax-motion-exit` | 200ms / 140ms | 150ms / 100ms | menus, popovers, tooltips, toasts, tab content |
| `--lax-motion-fade` | 120ms | 100ms | tooltips; the fade under reduced motion |
| `--lax-motion-panel` / `--lax-motion-panel-exit` | 260ms / 180ms | 200ms / 150ms | dialogs, sheets, drawers, phone menu |
| `--lax-motion-lift` | 300ms | n/a | card frame lift (staff cards do not lift) |
| `--lax-motion-page` | 140 out / 200 in | 100 out / 150 in | page cross-fade (later, MO5) |
| `--lax-motion-morph` | 360ms | n/a | artwork image card → page |
| `--lax-motion-media` | 700ms | n/a | slow card image zoom |
| `--lax-motion-highlight` | 1200ms | 2000ms | how long a "this just changed" tint holds before it fades (the staff list's returned row; later a new high bid) |
| `--lax-motion-skeleton-delay` | 150ms | same | how long a skeleton stays hidden (MO12) |
| `--lax-motion-pulse` | 1600ms | same | one skeleton pulse (MO12) |
| `--lax-motion-settle` | 320ms | n/a | editorial: watch tick, outbid shake, a reveal's second step |
| `--lax-motion-reveal` | 520ms | n/a | editorial: scroll fade-up, wipe reveals, sold stamp |
| `--lax-motion-reveal-slow` | 900ms | n/a | editorial: lax.art hero panel, theme-switch circle, long wipes (Q3) |
| `--lax-ease-out` | cubic-bezier(0.2, 0, 0, 1) | same | arriving, hover |
| `--lax-ease-in` | cubic-bezier(0.3, 0, 1, 1) | same | leaving |
| `--lax-ease-emphasize` | cubic-bezier(0.16, 1, 0.3, 1) | same | dialogs, image morph |
| `--lax-ease-pulse` | cubic-bezier(0.4, 0, 0.6, 1) | same | skeleton pulse |
| `--lax-ease-decelerate` | cubic-bezier(0, 0, 0, 1) | same | editorial reveals |

Editorial tokens are for marketing reveals only, never for controls, menus or dialogs. Use them by their `--lax-*` names; the old `--motion-*` aliases no longer exist.

Reduced motion at token level (MO13): under `prefers-reduced-motion: reduce`, or the in-app `data-reduce-motion="force-reduce"`, every movement duration above is `0ms`. `--lax-motion-fade`, the skeleton timings and the easings stay; `data-reduce-motion="force-allow"` keeps every timing.

Tailwind's bare `transition-*` default reads these tokens (`packages/ui/src/lax/theme.css`: `--default-transition-duration: var(--lax-motion-hover)`, `--default-transition-timing-function: var(--lax-ease-out)`). Tailwind declares that default on `:root`, so it resolves to the public 150ms there and is inherited as a value: inside the staff scope a bare `transition-*` still runs at 150ms, not the staff 100ms. Giving staff its own default means re-declaring `--default-transition-duration: var(--lax-motion-hover)` in the staff scope, which is a visible change of its own (TCM-20).

Tailwind's own `duration-*` and `ease-*` utilities read the same tokens (`packages/ui/src/lax/theme.css`): `duration-100/150/200/300/500/700` are press, hover, enter, lift, reveal and media; `ease-out` and `ease-in` are `--lax-ease-out` and `--lax-ease-in`; `ease-in-out` is `--lax-ease-pulse`, the nearest symmetric curve. These exist so a leftover class follows the scale (and is instant under reduced motion) until it is renamed; new code names the token utility, `duration-lax-<token>` (press, hover, enter, exit, fade, panel, panel-exit, lift, morph, media, settle, reveal, reveal-slow) and `ease-lax-<out|in|emphasize|decelerate>`. `pnpm lint:kit-motion` (`scripts/check-kit-motion-literals.mjs`) fails on a literal duration, easing or `cubic-bezier` in `packages/ui`, `packages/marketing-ui` and `packages/staff-ui`; motion with no token (the cover's 14s drift) carries a `motion-literal:` comment with the reason.

Distances: card lift 1px, menu 4px, dialog 8px, press scale 0.98, image zoom 1.02. Staff: no lift, no press scale, no zoom, no slide on menus.

## What moves
- Links/text buttons: underline + colour, hover token, ease-out. Staff 100ms. Reduced: instant.
- Buttons: hover colour; press darker + scale 0.98 for 100ms (public + Account, MO10). Staff colour only. The press is a 100ms `lax-press` animation held while the button is pressed (an animation, so each button keeps its own colour transitions) and lets go at once; text-shaped variants (link, tertiary, ctaLink, underline, chevron), disabled and `aria-disabled` buttons do not press.
- Focus ring: never animated.
- Cards (MO9): image zoom 1.02 over 700ms, frame lift 1px over 300ms, title underline, only under `@media (hover: hover) and (pointer: fine)`. Bid lot tile 1.05 and sale card 1.03 come down to 1.02. Shop's 4px print lift stays, timed with tokens. Staff: row tint only. Built as one set of kit classes in `packages/ui/src/lax/hover-press.css` (`lax-card`, `lax-card-lift`, `lax-card-zoom`, `lax-card-media`, `lax-card-title`) that drives every card: zoom over `--lax-motion-media`, lift over `--lax-motion-lift`. Lift and zoom use the individual `translate` and `scale` properties so they never fight a transform a card already has, and an image's own load fade keeps running alongside its zoom. The grid lot card, which zoomed both its media box and its image to about 1.04, now zooms once; the staff list rows' chevron nudge is removed.
- Page change now (MO4, MO7): no new whole-page animation on Next 15. Limit the light/dark circle wipe (900ms, `packages/marketing-ui/src/marketing-header.css`) to the theme switch only, so the Bid lot-image morph (360ms) and the admin cross-fade (staff timing) look as intended. Transition layer gets `pointer-events: none`; skip transitions under reduced motion.
- Page change later (MO5): React `<ViewTransition>` after a Next 16.3+ upgrade only; ships only with zero route JS growth. MO6: no cross-document view transitions.
- Menus, dropdowns, popovers, select, hover card: fade + scale from 0.97, 4px from trigger, enter 200 / exit 140. Staff fade only 150/100. Reduced: fade only 120ms. Radix Select unmounts at once on close (it has no presence layer), so Select animates on entry only; its exit is instant.
- Tooltips: 400ms open delay (`delayDuration={400}` on every `TooltipProvider`, written in place: a delay rather than a duration, so not a token, and a shared constant module would be copied into every chunk that renders a button), 120ms fade, instant between tooltips.
- Dialogs: scrim fades; panel rises 8px from 0.98, 260 in / 180 out, emphasize ease. Staff fade 200/150. Reduced: fade 120ms (`--lax-motion-fade`, within the ≤150ms ceiling).
- Sheets/drawers/phone menu: slide from edge 260/180 (keep vaul drag on phone bottom sheet). Staff 200/150. Reduced: fade only, 120ms (`--lax-motion-fade`, within the ≤150ms ceiling).
- Toasts (Sonner): rise 8px + fade, 200 in / 140 out, via Sonner CSS variables. Only the front toast's own exit is changed; toasts behind it and swiped toasts keep Sonner's positions.
- Tabs: content fades 150ms; underline moves instantly.
- Lists/tables: no animation on load/sort/filter. MO11: remove admin table row stagger; keep the returned-row tint.
- Images: the stored preview (else a plate in the picture's main colour, else the hatched placeholder) drawn as a plain background under the picture, then a `--lax-motion-media` (700ms, `--lax-ease-decelerate`) fade only for below-the-fold (`loading="lazy"`) images; staff surfaces (Bid admin, LAX Admin, staff-ui density) keep the enter token (150ms, `--lax-ease-out`) as before the preview. Once the picture is visible (after its fade) the frame's preview or plate is removed so it cannot show through a transparent picture or an `object-contain` letterbox. A priority picture has no preview and no fade; an eager one shows the preview and swaps without a fade. A missing or failed picture shows the hatch. First-screen images appear at once (no fade, protects LCP). Built as one kit class, `.lax-image-fade` (`packages/ui/src/lax/image-fade.css`), that `MediaImage` and the cover picture draw: it holds back only an image with `loading="lazy"` and fades it in over `--lax-motion-media` once the component marks it loaded (`opacity-100`); priority and eager images are never hidden. With JavaScript off (`scripting: none`) a lazy image shows as it arrives. Reduced motion: `--lax-motion-fade` for public products, instant for staff tools and LAX Account. Shop no longer fades work-mat images itself, and the card zoom keeps the kit fade running alongside it.
- Skeletons (MO12): one shared skeleton shaped like its page; fades in only after 150ms; then opacity pulse every 1.6s (opacity only, no background-position shimmer). Static under reduced motion. Spinners only inside buttons, keeping the label. No page-level spinners. Built as one class, `.lax-skeleton` (`packages/ui/src/lax/skeleton.css`), rendered by the kit `Skeleton` components and used directly by Shop's bars: hidden for `--lax-motion-skeleton-delay` (an animation with a backwards fill, so it takes no JavaScript), a `--lax-motion-fade` fade-in, then the pulse (opacity 1 → 0.55 → 1). Each loading screen lays the blocks out in the shape of its page. Under reduced motion the delay stays and the pulse goes; public products keep the fade-in, staff tools and LAX Account appear at once (Bid's global reduce rule makes it instant there too).
- Progress bars (TCM-22): one kit component, `ProgressBar` (`packages/ui/src/lax/progress-bar.tsx`, `@auction/ui/lax`), that every progress and upload bar draws: the wizard, the staff `ProgressBar`, `Checklist` and `UploadQueue`, LAX Admin's artwork media uploads, lax.art's application uploads, Bid's enquiry uploads and load-more bar, and the marketing rail's scroll bar. A full-width fill slides with `transform: translateX` over `--lax-motion-enter` on `--lax-ease-out`, never `width`; a started bar shows at least as much fill as it is tall, and reduced motion moves it at once.
- Staff sidebar collapse (TCM-22): the width switches at once and never animates; after a collapse or expand, the names that appear fade in over the staff enter token (`[data-staff-nav-motion] [data-staff-nav-reveal]` in `packages/staff-ui/src/theme.css`), never on first paint. Reduced: instant.
- Mega-menu of Bid, Shop and lax.art (TCM-22): opens and closes with opacity and a 4px `translateY` only (`.header-megamenu` in `packages/marketing-ui/src/marketing-header.css`); its height is its content's from the first frame, with no `grid-template-rows` reveal. Reduced: it appears and goes at once.
- Scroll reveals, cover settle, count-up: unchanged.
- Live dot / countdown: unchanged; countdown digits never animate.

## Implementation (MO8)
Write ~10 small keyframes in the shared kit (`packages/ui`) driven by the components' existing `data-state` open/closed attributes, using the tokens. Remove the dead `animate-in`/`fade-in`/`zoom-in-95` classes (tw-animate-css is not installed and will not be). Use `@starting-style` + `transition-behavior: allow-discrete` where elements enter from `display:none`. Menus, dialogs, sheets, tooltips and toasts render at the end of `<body>`, outside the staff shell, so they take the staff timings from a page scope in CSS, `:root:has([data-lax-density="staff"])`, which the staff shell sets once; no overlay reads the density in JavaScript, and the overlay motion adds no route JavaScript. Limitation: the scope is the page, not the region, so a layer opened from a client-density region on a staff page (today only the admin kit reference, `sheet-frame.tsx`) also takes staff timings; the kit page's "client" column does not show client motion. A closing layer gets `pointer-events: none` for its exit, so it takes no clicks, but it stays in the accessibility tree until it unmounts.

## Reduced motion (MO13)
Under `prefers-reduced-motion: reduce` or Bid's in-app motion switch: public products keep fades ≤150ms and remove all movement, zoom and loops; staff tools and LAX Account go fully instant. Bid's `force-allow` keeps motion on over the OS setting. Lenis follows today's rule unchanged.

Two existing rules sit above the kit's fades. Sonner's own `prefers-reduced-motion` rule makes toasts instant under the OS setting (`transition: none !important`), so a toast fade shows only under Bid's `force-reduce`. In Bid, `apps/web/src/app/globals.css` forces every animation and transition to 0.01ms under both reduce paths, so overlays there are effectively instant; Shop and lax.art show the kit's 120ms fade.

## Clean-ups (MO15)
Fix the sign-in blink (layout hides server content then fades it back; done in PR 6: Bid's `AuthLayout` draws its content as the server sends it, with no mount reveal). Stop fading first-screen images on Shop (done in PR 6, see Images). Start lax.art's home hero visible (done in PR 6: the hero panel's entrance is transform only, from a visible start; the drift stays, Q3). Remove permanent `will-change` on reveals (only while running; done in PR 6: `.reveal__inner` sets none, and the browser layers a running transform animation for as long as it runs). Stop animating header `backdrop-filter` (the header surface, `marketing-header-surface` in `packages/marketing-ui/src/marketing-header.css`, fades only its background and border, on `--lax-motion-panel` and `--lax-ease-out`; its shadow and blur switch at once). Swap the hang's box-shadow hover for a fading pseudo-element layer (`marketing-hang-art` in `packages/marketing-ui/src/marketing-ui.css`: the hover shadow is an `::after` layer that fades in over `--lax-motion-hover` on top of the resting shadow, mouse only like the card hover, with alphas chosen so rest plus layer is as deep as the old hover shadow). Replace all 11 `transition-all` (done in PR 4 for the 10 left on main: explicit properties where a colour, opacity or scale changes; none where only layout changed, so the floating field labels and the source-of-funds upload bar now switch at once; the compositor allowlist holds no `transition-all` and a test keeps it so).

## Proof for every motion PR (MO14)
- Route JS: no growth on any route (`scripts/check-route-js-budget.mjs`; never raise budgets/baselines; motion PRs must not use the 1 KB noise allowance; the build job's **Route JS: base vs head** table must show no route growth and no new route, and fails the job for a PR labelled or titled motion or perf, or one that changes a motion source file, see `docs/engineering/route-js-budgets.md`, "Base vs head").
  - Owner-approved exception: real growth may be waived only by an entry in `scripts/route-js-no-growth-exceptions.json`, per PR and per route with a gzip byte cap (see `docs/engineering/route-js-budgets.md`, "Base vs head"). Entries are never a general bypass.
  - Gzip-only noise: when a PR changes no shipped code on a route but module ids, chunk hashes or the Sentry debug-id UUID move gzip by a few bytes, a maintainer may apply the label `route-js-gzip-noise` to that one PR. It waives only routes whose raw (uncompressed) start-up bytes did not grow and whose gzip grew by at most 16 bytes (`GZIP_NOISE_MAX_BYTES`); any route whose raw bytes grew, and any new route, still fails, so real growth can never be waived. The label is per PR and never a general bypass.
- Lighthouse mobile (4x CPU, slow 4G), median of 5 runs, before and after deploy on test: Bid home, sales list, sale, lot; Shop home, print; lax.art home, artwork; Account overview. LCP not worse (within 100ms/5%), CLS ≤ 0.1 and not higher.
- INP: scripted menu open, dialog open, card press, page change paint within 200ms at 4x CPU slowdown; no new long frames > 50ms.
- Compositor-only lint: rejects `transition-all` and new keyframes on layout/paint properties; Chrome non-composited animation list must not grow.
- Reduced motion: screenshots + scripts with reduced motion on; no movement.
- SEO: server HTML text and `<a href>` list identical before/after; JS-off screenshot at rest equals JS-on; every card fact visible without hover; no `blocking="render"`; no Speculation Rules added.
- Looks: still screenshots at rest at 1440 and 375, light and dark, unchanged except moving states. Short recordings of moving states in the PR.
- Lenis config file not in any diff; wheel + anchor scrolling checked on Bid, Shop, lax.art.
- MO14 also adds a hand-started CI workflow running Lighthouse (mobile, 5 runs) against the test sites after deploy.

## Open questions (defaults apply)
- Q1 Lenis anchor offset (`--marketing-header-height` never set): leave as is.
- Q2 Next.js upgrade for page transitions: wait.
- Q3 lax.art keeps its slower editorial reveals and hero drift: yes.
- Q4 LAX Account gets public timings, instant under reduced motion: yes.
- Q5 Live saleroom / clerk console: no change beyond shared menus/dialogs.

## Build (8 PRs)
1. Tokens + motion check: tokens in lax-system.css and staff scope, `--motion-*` aliases, token drift test, Playwright motion check (layout shift, interaction timing, reduced motion, JS-off parity), compositor lint, docs (DESIGN_SYSTEM + staff standard CRF-14). No visible change.
2. Page changes on Bid: circle wipe theme-only; lot morph 360ms; admin cross-fade staff timing; pointer-events none on transition layer; skip under reduced motion.
3. Menus, dialogs, sheets, toasts: kit keyframes in packages/ui on data-state; staff timings via staff scope; Sonner timings from tokens; remove dead classes.
4. Hover and press: shared card hover (mouse only); Bid tiles to 1.02; Shop print lift on tokens; press scale public + Account; replace transition-all; header blur not animated; hang shadow as fading layer.
5. Loading: one skeleton, delayed fade-in + opacity pulse; Bid/Shop/lax.art loading screens; Bid home loading shaped like home; fixes lax.art frozen shimmer and reduced-motion pulse.
6. First screen: Shop first-screen images no fade; lax.art hero visible at start; sign-in blink fixed; will-change only while running.
7. Staff tools: remove row stagger; staff timings on tabs/panels in LAX Admin and Bid admin; staff e2e screenshots.
8. Later: page transitions after the Next upgrade (Q2).

Engineering bar for all PRs: SOLID and clean; tokens are the single source of truth (no literal durations/easings in components); shared behaviour lives in shared packages, products only apply accents; small focused PRs; tests that fail without the change; copy in copy files.
