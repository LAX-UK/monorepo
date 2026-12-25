# Motion coverage, phase 2 (proposal)

Status: design proposal, waiting for approval. Builds on the approved motion system in [motion.md](motion.md) and changes none of its rules.

## In short

The motion system is in place: one token set, motion on the shared overlays (menus, dialogs, sheets, tooltips, toasts), card hover and press, skeletons, image fades and progress bars. What is left is mostly what sits **outside the kit components that carry the motion**. These parts still open, change or appear at once, or run on their own hard-coded timings:

- disclosures and accordions;
- tab content;
- notices and form errors;
- hand-styled links and hover states;
- the phone bottom sheet;
- a few lot-page details.

This proposal covers them with ten moves (MC1–MC10). Each move is a shared-kit change first, so every product that uses the component picks it up, then a short per-product sweep for the hand-built parts.

Nothing in it adds route JavaScript, touches Lenis, animates layout, or changes the live saleroom.

Page transitions stay off for now. View transitions are now stable in React 19.3, and Next.js 16.5 uses them with no configuration, but lax runs Next 15.5.29, where they are an experimental flag that the Next.js docs say is not for production. They wait for a separate Next 16 upgrade (MC10).

Two findings break approved rules:

- **Focus rings fade in (fixed in PR 1, MC1).** Tailwind's `transition-colors` includes `outline-color`, so on an element whose text colour differs from the ring colour, the ring fades from the text colour to the ring colour over 150ms. The approved rule is that focus rings never animate. Measured on test by tabbing through each page: lax bid `/contact` 9 of 39 focused elements (light and dark), lax shop home 10 of 40, lax art home 20 of 40. The other products use the same kit classes but were not measured.
- **Closed FAQ answers are missing from the page HTML (fixed in PR 2, MC3).** On test `/sell` there are six closed FAQ items, and the server HTML has an empty `hidden` region for each one. That page carries no FAQ structured data, so crawlers and find-in-page do not see those answers there. `/faq` carries them in `FAQPage` data.

The moves are of two kinds:

- **Finishing approved work** (motion.md already asks for it): MC1, MC2, MC5, MC6, MC9.
- **New motion for approval** (motion.md does not cover these families): MC3 (disclosures), MC4 (notices and errors), MC7 (loading screens where none exist) and parts of MC8 (lot page).

## 1. What shipped (motion phase 1)

| PR | Title | Shipped |
|---|---|---|
| #1470 | 1/8 tokens, compositor-only check, motion-check helper | Tokens in `packages/branding/public/lax-system.css`, staff scope, `--motion-*` aliases, compositor lint, Playwright motion helpers |
| #1475 | 2/8 view transitions scoped by kind | Theme circle wipe theme-only; Bid lot image morph 360ms; Bid admin cross-fade at staff timing; reduced motion skips |
| #1476 | 3/8 menus, dialogs, sheets, tooltips, toasts | `packages/ui/src/lax/motion.css`, driven by `data-lax-motion` + Radix `data-state`; Sonner on tokens; staff fade-only via `:root:has([data-lax-density="staff"])` |
| #1486 | 4/8 hover and press | `hover-press.css` (`lax-card*`, `lax-press`), mouse-only card lift/zoom, press 0.98, `transition-all` removed |
| #1485 | 5/8 loading | `.lax-skeleton` (150ms delay, opacity pulse), shaped loading screens |
| #1502 | 6/8 first screen | No first-screen image fades; lax art hero visible at start; sign-in blink fixed; `will-change` only while running |
| #1501 | 7/8 staff tools | Row stagger removed; staff timings on tabs and panels |
| #1641 | Tailwind default reads the tokens | Bare `transition-*` = `--lax-motion-hover` + `--lax-ease-out` |
| #1643 | Editorial tokens, reduced motion at token level | `--lax-motion-settle/reveal/reveal-slow`, `--lax-ease-decelerate` |
| #1644 | One kit `ProgressBar` | Fill slides with `transform` |
| 8/8 | Page transitions | **Not shipped.** Waits for a Next upgrade (Q2) |

### Planned in motion.md but not shipped

- **Tab content fade.** The spec says "Tabs: content fades 150ms". Only one place has it: Bid admin's sale cover slots (`apps/web/src/components/admin/sale-cover/sale-cover-tab.tsx`). The kit `Tabs` (`packages/ui/src/lax/tab-panels.tsx:148`), `TabsContent` (`packages/ui/src/components/ui/tabs.tsx`) and the marketing underline tabs panel carry no `tabpanel` marker.
- **The literal-duration guard covers only part of the repo.** `motion-literals.test.ts` runs on `packages/ui` alone. There are 49 Tailwind literals (`duration-150`, `duration-[1200ms]`, `ease-out`) in apps/web, marketing-ui and staff-ui, and about 15 CSS literals in marketing-ui, legal, Shop and the hosted sign-in.
- **Staff default timing.** The TCM-20 note in motion.md says a bare `transition-*` in staff tools runs at 150ms, not the staff 100ms, and that this is still open.

## 2. Coverage audit

Method:

- Code search over every app and shared package. Tests, specs and e2e are excluded.
- `T` uses the motion tokens, either directly or through the kit or the Tailwind default.
- `A` is ad hoc: its own literal timing, or a library's built-in timing.
- `N` has none: the element switches at once. For families motion.md covers, that is a gap. For families it does not cover (disclosures, notices, form errors), it becomes a gap only if the move here is approved.
- `rule` means no motion, by an approved rule.

Regex counts are counts of occurrences, not elements. Section 2.3 explains how to read them, and the appendix lists every file.

### 2.1 Kit components (what each product inherits)

| Component | Status | Where |
|---|---|---|
| Dialog, Sheet, Drawer, scrim | T | `packages/ui/src/lax/dialog.tsx:105`, `components/ui/sheet.tsx:18,51`, `lax/drawer.tsx:82` |
| DropdownMenu, Menu, SelectMenu, Select, Popover, HoverCard | T | `components/ui/dropdown-menu.tsx:43,61` (Menu wraps it), `components/ui/select.tsx:75` |
| Tooltip | T | `components/ui/tooltip.tsx:21` |
| Search palette, staff command palette | T | `lax/search-palette.tsx` |
| Toasts (Sonner) | T | `lax/motion.css` Sonner block |
| Button hover + press | T | `lax/button-variants.ts`, `lax/hover-press.css` |
| Cards (`lax-card*`) | T | `lax/hover-press.css` |
| Skeleton, MediaImage fade, ProgressBar, live dot | T | `skeleton.css`, `image-fade.css`, `progress-bar.tsx`, `live-dot.css` |
| Switch, Checkbox, FilterChip, pagination, list and record rows | T (Tailwind default) | `components/ui/switch.tsx:16,24`, `lax/checkbox.tsx:26`, `lax/filter-chip-class.ts` |
| Staff sidebar names, header surface, mega-menu | T | `staff-ui/src/theme.css:418`, `marketing-header.css:89,137` |
| **Accordion** | **N** (dead classes) | `components/ui/accordion.tsx:68` uses `animate-accordion-up/down`. No keyframes exist (tw-animate-css is not installed), so it opens at once. Only the chevron moves (`:53`, token). |
| **Collapsible** | **N** | `components/ui/collapsible.tsx` |
| **Tab panels** | **N** (planned) | `lax/tab-panels.tsx:148`, `components/ui/tabs.tsx`, `marketing-ui/src/marketing-underline-tabs-panel.tsx`. Few in-page panel tabs exist today: lax art's artwork details uses the underline panel, and Bid admin's sale cover has its own. Most tabs (`TabNav` 14 uses, `OverflowTabs`, `SecondaryTabNav`) are route links, so their content change is a page change (MC10). |
| **Notice, Alert** | **N** | `lax/notice.tsx`, `components/ui/alert.tsx` |
| **Error summary, field errors** | **N** | `lax/error-summary.tsx`, `lax/field-row.tsx` |
| **Phone bottom sheet** | **A** (library) | `components/ui/bottom-sheet.tsx:5`. vaul 1.1.2 has a fixed 500ms `cubic-bezier(.32,.72,0,1)`, a permanent `will-change: transform` and no reduced-motion rule. It also fires `onAnimationEnd`, the snap-point reset and the background restore on 500ms JavaScript timers. Wrapped by `responsive-picker-shell.tsx` (combobox, date pickers), `wizard-progress.tsx`, marketing-ui `marketing-side-sheet.tsx` and `split-filter-sheet.tsx`. |
| Carousel | A (library) | `components/ui/carousel.tsx:3`. Embla scrolls in JavaScript (its own `duration: 25`). |
| Countdown colour | A | `components/ui/countdown.tsx:110-112` times a colour change with the editorial `--motion-duration-lg` (520ms). Editorial tokens are for reveals only. |
| Staff data table row hover | A | `staff-ui/src/data/data-table.tsx:917` (`duration-100` literal) |
| Underline tab, read more, product door, footer chevron | A | `marketing-underline-tab.ts:3`, `marketing-read-more.tsx`, `product-doors/marketing-product-door.tsx:66,92,109`, `marketing-footer-section.tsx` (200ms literals) |
| Marketing buttons and legal pages CSS | A | `marketing-ui.css:328`, `legal/legal.css:55,304,370,534` (`150ms ease`) |
| Hosted sign-in (auth domain) | A / N | `packages/auth/src/hosted-auth/styles.ts:452`: one `150ms ease` on the input border. Its other 9 `:hover` rules switch at once, and buttons have no press. |
| **Focus ring** | **bug** | `lax/theme.css:156-168` draws the ring as an outline. A `transition-colors` element also transitions `outline-color`, so where the text colour differs from the ring colour the ring fades from one to the other over 150ms (measured, section 5). |

### 2.2 Element families by product

Key: T tokens · A ad hoc · N none · rule = no motion by an approved rule · – not present.

| Family | lax bid public | Bid client workspace | Bid admin | lax account | Sign-in (hosted + Bid task pages) | lax shop | lax art | LAX Admin |
|---|---|---|---|---|---|---|---|---|
| Buttons (kit) | T | T | T (colour only) | T | T / hosted A | T, plus 14 raw `<button>` N | T | T (colour only) |
| Hand-styled links, hover (files with no transition) | N 32 | N 11 | N 13 | N 3 | N 2 + hosted 9 rules | N 4 | N 22 | N 5 |
| Menus, popovers, tooltips (kit) | T 115 uses | T 24 | T 11 | T 10 | T 4 | T 18 | T 6 | T 17 |
| Hand-rolled disclosures (`aria-expanded`) | N 9 | N 3 | N 3 | N 3 | – | N 4 | N 4 | N 2 |
| Dialogs, sheets | T | T | T (fade) | T | T | T | T | T (fade) |
| Phone bottom sheet (vaul) | A (quick look, gallery, filter sheet, combobox and date pickers) | A (wizard, pickers) | A where kit pickers are used | – | – | – | A (side sheet, filter sheet) | – |
| Tab content (in-page panels) | route tabs (page change) | route tabs | T (1 slot), rest route tabs | route tabs | – | – | N (artwork details) | route tabs |
| Tab underline | rule (instant) | rule | rule | rule | – | – | rule | rule |
| Accordions, `<details>` | N 11 | N 4 | – | – | – | N 2 | N 7 | – |
| Toasts | T | T | T | T | – | T | T | T |
| Notices, inline banners (MC4 fades them in) | N 58 | N 62 | N 353 | N 24 | N 10 | – | N 8 | N 117 |
| Form errors, error summary | N 21 | N 7 | N 13 | N 1 | N 5 | N 2 | N 5 | – |
| Cards, lot cards | T (`lax-card`, 101) | T | rule (tint) | T | – | T (own 4px lift on tokens) | T / editorial | rule |
| Images | T (`MediaImage`, 42) | T 17 | rule | – | T 3 | T (own) | T (own) | rule |
| Carousels, rails | A (embla) / native scroll | – | – | – | – | native scroll | native scroll | – |
| Filter chips and rows | T 11 | – | – | T | – | N (link groups) | N (link groups) | – |
| Pagination, load more | T | – | – | – | – | T | – | – |
| Skeleton, then content | T, content at once (rule) | T | T | T | T | T | T | T |
| Pages under a `loading.tsx` | 209 / 235 (all of Bid) | (in Bid) | (in Bid) | **0 / 20** | (in Bid) | 17 / 39 | 12 / 44 | **3 / 51** |
| Route change | T (lot morph, admin fade) | – | T (fade) | N | N | N | N | N |
| Header on scroll | T | – | – | – | – | T | T | – |
| Phone tab bar | T + A (`duration-150`) | T | – | T | – | T | T | – |
| Account menu, switcher | T menu, A switcher (`duration-150`) | A | – | T | – | T | T | T |
| Quick look | T dialog, A phone sheet, A thumbs `duration-300`, A meta stagger 60–300ms | – | – | – | – | – | – | – |
| Countdown | rule (digits), A colour 520ms, A extension tint 1200ms, A `max-width` slot | – | – | – | – | – | – | – |
| Bid confirmation | T dialog, N state change | – | – | – | – | – | – | – |
| Live states | T dot; N price change; saleroom rule | – | – | – | – | – | – | – |
| Row hover | T | T | A (literal 100) + T (150, should be 100) | T | – | – | – | A + T |
| Focus ring | bug (measured: 9 of 39 elements) | same kit classes, not measured | same, not measured | same, not measured | same, not measured | bug (10 of 40) | bug (20 of 40) | same, not measured |
| Command palette | T | T | T | – | – | – | – | T |
| Staff tables, side panels | – | – | T (side panel fade), no row motion (rule) | – | – | – | – | T |

### 2.3 Counts and how to read them

- **Hover states.** We counted class strings that contain `hover:`. In Bid public, 42 of 121 include a transition. At file level, 141 files have hover styles and no transition anywhere in the file. These are candidates, listed per product in the table.
  - Many of these really do switch at once: hover underlines and colour changes on hand-styled links.
  - Some are false hits: `hover:bg-transparent` cancels, or a class merged into a kit Button that already transitions.
  - Each sweep PR checks element by element.
- **Literal timings.**
  - 49 Tailwind literals: apps/web 32, marketing-ui 12, staff-ui 5.
  - About 15 CSS literals outside the token files: marketing-ui.css, legal.css, Shop `commerce.css:1309`, the hosted sign-in, and staff `theme.css:410` (`2s ease-out`).
  - The reduced-motion `0.01ms` and `0s` overrides are legitimate and stay.
- **Layout animations that break the compositor rule.**
  - `apps/web/src/components/marketing/countdown-fade-slot.tsx` animates `max-width`. It is used in 4 places.
  - `apps/web/src/components/lot-page/lot-fact.tsx:73` fades `background-color` over a literal 1200ms. This is the danger tint on the closing-time fact when the clock is extended (`lot-countdown-fact.tsx:132`).
- **Dead motion code (defined, never used).** Bid's `tokens-utilities.css` and `tokens-motion.css` hold:
  - `outbid-shake`, `sold-stamp-in`, `accent-pulse`, `artwork-bid-flash`, `dashboard-fade-in`;
  - `.tick-value`, `.section-enter`, `.quick-look-deck-enter-*`;
  - the kit's `animate-accordion-*` classes.
- **Wait screens.** Only 3 of LAX Admin's 51 pages sit under a `loading.tsx` (framing, delivery regions, featured editorial), and none of lax account's 20 do. LAX Admin has 2 in-page `<Suspense>` boundaries and lax account has 6. A slow page without either keeps the old page on screen until the server answers, so a press can look unanswered.

## 3. Best practice we follow

1. **Purpose, brevity, restraint.**
   - Apple's guidance: "Add motion purposefully… Don't add motion for the sake of adding motion."
   - "Aim for brevity and precision in feedback animations."
   - "In apps, generally avoid adding motion to UI interactions that occur frequently."
   - "Let people cancel motion."

   This is why staff tools stay calm and every move here is feedback, not decoration.
2. **Tokens with enter slower than exit.** Material's duration and easing guidance uses a deceleration curve for incoming elements and an acceleration curve for outgoing ones, from a small duration scale. LAX already does this (`--lax-ease-out` arriving, `--lax-ease-in` leaving, exit shorter than enter).
3. **Compositor only.** Animate `transform` and `opacity`. Lighthouse flags animations that trigger style, layout or paint as non-composited; they can jank and can add to CLS. Layout properties also put work on the main thread, which hurts INP. So no `height`, `max-width` or `grid-template-rows` animation, and the disclosures below fade content in while the height switches at once.
4. **INP.** A press must paint within 200ms. CSS motion starts on the compositor after the state change paints, so it adds no long task. We add no JavaScript to start or watch animations.
5. **CLS.** Motion never moves neighbours after first paint. Entry movement is a 4px `transform`, which does not count as a layout shift.
6. **SEO.**
   - Everything indexable is in the server HTML at rest. Motion is CSS only, so crawlers and JS-off visitors get the final state.
   - No animation on the LCP element or first-screen images.
   - Closed disclosure content must still be in the HTML. Use native `details` / `summary`: the browser opens the item that holds a page-search match, and no script runs.
7. **Reduced motion.** `prefers-reduced-motion: reduce`, and Bid's in-app switch:
   - public products keep fades of 150ms or less and lose all movement;
   - staff tools and lax account go instant (MO13).
8. **Lists.** Baymard's research on product lists favours a hover state that covers the whole item, and "Load more" with lazy loading over pagination. We keep the approved rules: hover on the whole card, no animation on list load, sort or filter, and Load more shows progress only.
9. **Entry and exit for top-layer elements.**
   - `@starting-style` and `transition-behavior: allow-discrete` have been Baseline since August 2024: Chrome and Edge 117, Firefox 129, Safari 17.4/17.5.
   - The shorthand form `transition: … allow-discrete` is the one to use.
   - We use them only for elements that enter from `display: none` and that the kit does not already animate through Radix `data-state` (hand-rolled disclosures, native `<dialog>` or `popover` if they appear).
   - Older browsers simply show the element at once, which is the right fallback.
10. **View transitions.**
    - Same-document view transitions are Baseline Newly available since October 2025 (Firefox 144). Cross-document transitions are still partial in Firefox.
    - React 19.3 made `<ViewTransition>` stable. Next.js 16.5's guide says it works in the App Router with no configuration, and `<Link transitionTypes>` tags navigations.
    - On Next 15.5 it needs `experimental.viewTransition` and `unstable_ViewTransition`, and the Next.js docs call it "not recommended for production".
    - Limits from the Next.js guide:
      - browser Back and Forward do not animate;
      - a morph forms only when the destination is prefetched;
      - the transition overlay captures pointer events unless set to `pointer-events: none`.

References:

- Apple HIG, Motion: https://developer.apple.com/design/human-interface-guidelines/motion
- Material motion, duration and easing: https://m1.material.io/motion/duration-easing.html
- Lighthouse, non-composited animations: https://developer.chrome.com/docs/lighthouse/performance/non-composited-animations
- web.dev, entry animations in Baseline: https://web.dev/blog/baseline-entry-animations
- web.dev, same-document view transitions Baseline: https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available
- caniuse, cross-document view transitions: https://caniuse.com/cross-document-view-transitions
- React 19.3: https://react.dev/blog/2026/09/09/react-19-3
- Next.js view transitions guide (16.5): https://nextjs.org/docs/app/guides/view-transitions
- Next.js 15 `viewTransition` flag: https://nextjs.org/docs/15/app/api-reference/config/next-config-js/viewTransition
- Baymard, list item hover: https://baymard.com/blog/list-items-hover-and-hit-area
- Baymard, load more: https://baymard.com/guidelines/501-load-more-product-loading-schema

## 4. The moves

Every move:

- uses only existing tokens (question 3 asks about one new one);
- adds no route JavaScript;
- leaves Lenis, the live saleroom and the clerk console alone;
- carries the MO14 proof (section 7).

"Public" means lax bid, lax shop, lax art and lax account. lax account follows public timings but goes instant under reduced motion. "Staff" means Bid admin and LAX Admin.

### MC1. Guardrails and two rule fixes (recommended)

- **Covers:**
  - Focus rings, which stop animating. Keep `outline-color: var(--lax-focus)` set at rest on focusable elements, so focusing switches only the outline style, which is discrete and does not transition.
  - Closed disclosure content goes into the HTML (see MC3).
  - The literal-duration test runs across `apps/*/src`, marketing-ui, staff-ui, shop-portal and the hosted sign-in. It starts with an allowlist of today's offenders, and the allowlist may only shrink.
  - The compositor lint also rejects `max-width`, `max-height`, `height`, `width` and `background-color` transitions with literal timings.
  - Dead motion code is deleted (section 2.3).
- **Tokens:** none new.
- **Per product:** all; no visible change except the focus ring, which now appears at once everywhere.
- **Risk:** low. The focus change needs a screenshot check of every focus style (rings, inset rows, cells).
- **Proof:** a resting screenshot diff equal to before, a focus-visible screenshot set, and `document.getAnimations()` empty on focus.

### MC2. Hover and press everywhere (recommended)

- **Covers:**
  - Links and text buttons: colour and `text-decoration-color` on `--lax-motion-hover`. Underline lines themselves cannot transition and stay instant.
  - Nav items, rows, filter link groups, the account switcher, the phone tab bar.
  - lax shop's 14 hand-built buttons (quantity stepper, basket, checkout, framing, search) use the kit Button, or `lax-press` where they are button-shaped. Text-shaped ones do not press.
  - Hosted sign-in buttons and links.
  - Every literal in section 2.3 becomes a token.
- **Tokens:** `--lax-motion-hover`, `--lax-motion-press`, `--lax-ease-out`. Staff use 100ms colour only, with no press or lift.
- **Per product:**
  - public: colour + press;
  - lax art: the same on controls, with editorial reveals untouched;
  - hosted sign-in: tokens copied into its standalone stylesheet from `lax-system.css` (a drift test keeps them equal);
  - staff: colour only.
- **Risk:** low. Many files are touched, but each change is one class.
- **Proof:** hover recordings per product; no change at rest; the literal list shrinks to zero.

### MC3. Disclosures and accordions (recommended)

- **Covers:**
  - The kit Accordion and Collapsible, marketing read-more, FAQ blocks, and hand-rolled `aria-expanded` sections (now on the kit Collapsible).
  - The content fades in and rises 4px over `--lax-motion-enter`.
  - The height switches at once, with no height animation.
  - Closing is instant.
  - The chevron keeps its token turn.
  - Closed content is rendered in the HTML inside a native `details`, so crawlers and find-in-page see it.
- **Tokens:** `--lax-motion-enter`, `--lax-ease-out`. Staff fade only at staff timing.
- **Per product:** public, as above; lax art the same; staff fade only.
- **Status:** the native `details` markup has landed; the open fade (`::details-content`) follows in a separate PR.
- **Risk:** low–medium. Rendering closed content adds HTML weight on FAQ pages (text only).
- **Proof:** an SEO HTML diff (expected: the answers are now present), CLS 0 on open, and a reduced-motion fade only.

### MC4. Notices and form errors (recommended)

- **Covers:**
  - The kit `Notice` with `role="alert"`, the `Notice` inside `NoticeLive`, `ErrorSummary` and field error lines. They fade in over `--lax-motion-enter` when they are inserted (opacity only, fill-mode `backwards`).
  - Pure CSS in `packages/ui/src/lax/motion.css`, on the roles, `data-tone`, `data-lax-live` and classes the components already set. No JavaScript is added, so route JS does not grow.
  - A notice in the page HTML fades once at load; that is accepted.
  - Static info notices (`role="status"`, `role="note"`) do not animate.
  - Nothing rises or slides, so the space for the error is taken from the first frame.
  - The field border turns red on the hover token, as it already does.
- **Tokens:** `--lax-motion-enter`, `--lax-ease-out`. Staff run the same fade at the staff timing; under reduced motion the public products keep a short linear fade and the staff tools and LAX Account are instant.
- **Per product:** all products, Bid admin and LAX Admin included.
- **Risk:** low.
- **Proof:** a frame strip (section 5), focus still moves to the summary at once, and the screen-reader announcement is unchanged.

### MC5. Tab content (recommended; finishes the approved spec)

- **Covers:**
  - The kit `Tabs` (tab panels), `TabsContent`, the marketing underline tabs panel and `ReviewSplitPane`. Each gets the existing `data-lax-motion="tabpanel"` marker, so the new panel fades over the enter token.
  - Today this reaches lax art's artwork details and any future in-page panel. Route tabs (most tabs) change with the page, and that is MC10.
  - The underline stays instant, and staff tab triggers keep `transition: none`.
  - A small PR.
- **Tokens:** `--lax-motion-enter`.
- **Per product:** lax art today; all products as panels appear. Staff run at 150ms.
- **Risk:** low. Radix's first-mount guard keeps page load still.
- **Proof:** tab-switch recording, and no animation on first paint.

### MC6. Phone bottom sheet on tokens (recommended)

- **Covers:**
  - The vaul bottom sheet everywhere it is wrapped:
    - lax bid: the quick look on phones, gallery "View all", the category picker, the filter sheet, the submission wizard, and the combobox and date pickers on phones;
    - lax art: the side sheet and the filter sheet.
  - Open and close run on `--lax-motion-panel` / `--lax-motion-panel-exit` with `--lax-ease-emphasize`, through scoped kit CSS that outranks vaul's built-in 500ms.
  - Drag-to-dismiss stays.
  - Under reduced motion it gets a fade only, which vaul does not do today outside Bid.
  - `will-change` applies only while open.
  - Starts with a short spike: vaul's own 500ms JavaScript timers (`onAnimationEnd`, snap reset, background restore) still run after a shorter animation, so callers relying on `onAnimationEnd` are checked first.
- **Built (PR 6):** `packages/ui/src/lax/bottom-sheet.css`, CSS only, no component or route change. It replaces only vaul's timing, easing and `will-change`; vaul's keyframes, drag and inline transitions are untouched. The spike found that no caller passes `onAnimationEnd`, snap points or `shouldScaleBackground`, so vaul's 500ms timers have nothing to wait for: they only restore body styles after the sheet is gone. Not in it: staff timings for the sheet (added in PR 7, below), and the drag release: a release that springs back stays on vaul's inline 500ms transition, while a swipe-dismiss that closes the sheet uses the new exit timing.
- **Tokens:** `--lax-motion-panel`, `--lax-motion-panel-exit`, `--lax-ease-emphasize`, `--lax-motion-fade`.
- **Per product:** lax bid (public, client workspace, kit pickers) and lax art.
- **Risk:** medium. vaul also sets inline transitions while dragging, so the override must not fight the drag. A device test is needed.
- **Proof:** a 375 recording open, close and drag; INP on open; reduced motion.

### MC7. Waiting for a page (recommended)

- **Covers:**
  - Segment-level `loading.tsx` screens, shaped like their page, for LAX Admin (3 of 51 pages covered today) and lax account (0 of 20). They use the kit skeleton with its 150ms delay, so fast pages never flash.
  - The skeleton-to-content handoff stays instant (approved rule MO12).
  - No route progress bar and no `useLinkStatus` hint, because both need client JavaScript.
- **Tokens:** `--lax-motion-skeleton-delay`, `--lax-motion-pulse`.
- **Per product:** LAX Admin and lax account.
- **Risk:** low. Each loading screen must match its page's layout, or CLS appears on swap.
- **Proof:** CLS 0 on swap, and Lighthouse unchanged (loading screens are server components, so no JavaScript).

### MC8. Lot page feedback (recommended, timed lots only)

- **Covers:**
  - Rule fixes (approved rules):
    - The clock-extension tint on the closing-time fact fades on an opacity layer (compositor) and a token, instead of `background-color` over a literal 1200ms (`lot-fact.tsx:73`).
    - `CountdownFadeSlot` (sale status badge, sale agenda, phone summary bar; not the saleroom) stops animating `max-width`. It fades only, and reserves or collapses its space at once.
  - New motion (needs approval):
    - Inside the bid dialog, the "placed" state fades in over the enter token.
    - A new high bid from someone else gets one calm tint on the current bid (question 9).
  - The countdown colour timing (editorial 520ms) stays as it is, because motion.md says the countdown is unchanged (question 10).
  - Digits never animate.
  - No shake, no stamp.
  - The live saleroom, the display board and the clerk console are untouched (Q5 of motion.md).
- **Tokens:** `--lax-motion-enter`, plus one highlight length (question 3).
- **Per product:** lax bid lot page and lot cards.
- **Risk:** medium, because it touches money UI. The `aria-live` text stays the source of truth.
- **Proof:** a bid recording at 4x CPU, INP, the reduced-motion static tint, and no layout shift.

### MC9. Staff calm pass (recommended)

- **Covers:**
  - The staff scope re-declares `--default-transition-duration: var(--lax-motion-hover)`, so staff hover runs at 100ms as specified (closes the TCM-20 gap).
  - The data table's `duration-100` and the 150ms literals in staff-ui become tokens.
  - The returned-row tint's `2s ease-out` reads a token.
  - Side panels and the command palette stay as they are (already on staff tokens).
- **Tokens:** staff `--lax-motion-hover`, plus the tint length from question 3.
- **Per product:** Bid admin, LAX Admin.
- **Risk:** low; a slight visible speed-up of staff hovers.
- **Proof:** staff e2e screenshots, and reduced motion instant.

### MC10. Page transitions (decision; recommended: wait for the upgrade)

Options:

- **A (recommended).** After a separate, approved Next 16.5 upgrade:
  - replace Bid's hand-rolled `startViewTransition` router (`packages/marketing-ui/src/motion/view-transition-runtime.ts`, `view-transition-link.tsx`) with React `<ViewTransition>`;
  - use `default="none"` everywhere, with one content cross-fade on `--lax-motion-page-out` / `--lax-motion-page-in` (140 out / 200 in);
  - keep the header and tab bar anchored, keep the lot image morph, and set `pointer-events: none` on the overlay;
  - nothing under reduced motion;
  - back and forward do not animate, which is browser and React behaviour.
  - It ships only if the build's route JS table shows no growth against the upgraded baseline.
- **B.** Turn on `experimental.viewTransition` on Next 15.5 now. Not recommended: the Next.js docs mark it experimental and not for production.
- **C.** Cross-document `@view-transition`. Not applicable: the App Router navigates in-page, and approved MO6 says no.
- **D.** Never add page transitions.

Why A:

- The Next 16 upgrade changes Turbopack (the default build), request APIs and middleware. That resets the route-JS baselines, and it belongs to its own project after the release.
- The simulated frames (section 5) show that a whole-page cross-fade reads muddy midway. So, if adopted, it should be fast and content-only, with the header still.

## 5. Demos

The demos were captured on test (lax bid, 10 Dec, seed data) with Playwright Chromium (`waitUntil: "load"`, motion allowed). The proposed CSS was injected at capture time. Frames were frozen with the Web Animations API at 0, 50, 100 and 260 ms. The review page holds the images; this doc lists what they show.

1. **FAQ accordion, `/sell`.**
   - Today the answer appears at once, and only the chevron turns.
   - Proposed (MC3): the answer fades and rises 4px over 200ms, and the height is taken at once.
   - Shown at 1440 light and dark, and at 375 light and dark.
2. **Form errors, `/contact`, empty submit.**
   - Today the summary and field errors appear at once.
   - Proposed (MC4): they fade in over 200ms, and the space is reserved from the first frame.
   - Shown at 1440 light and dark, and at 375 light and dark.
3. **Page change, Results to a sale (simulated).**
   - Two real pages blended at hand-picked weights that approximate the page tokens, with the header anchored.
   - This is for the MC10 decision only, not a build.
4. **Focus ring.**
   - Measured, not injected. On `/contact`, focusing "About us" fades the ring from the text grey `rgb(91,94,94)` through `rgb(42,44,44)` at 50ms to the ring ink at 150ms.
   - With the MC1 fix injected (ring colour held at rest), it is the ring ink from the first frame and no transition runs.
5. **Reduced motion.**
   - Not captured as frames. Bid's global rule already makes every animation 0.01ms under reduce, so the proposed motion is instant there. lax shop and lax art get the kit's fade only.

## 6. Open questions (defaults apply if not answered)

1. **Accordion closing:** instant, or a 140ms fade-out?
   - Default: **instant**. Height cannot animate, so a fading close would leave an empty gap that then jumps.
2. **Closed FAQ answers in the HTML** with `hidden="until-found"`?
   - Default: **yes**. This is an SEO and find-in-page gain, at the cost of a little more HTML.
3. **Tint length for "new high bid" and "returned row":** add one token `--lax-motion-highlight` (public 1200ms, staff 2000ms), or reuse `--lax-motion-reveal` (520ms)?
   - Default: **add the one token**. Today both are literals, and the rule is that only tokens give durations.
4. **Dead motion code** (outbid shake, sold stamp and others):
   - Default: **delete**. A later design can bring a cue back on purpose.
5. **Next 16.5 upgrade:**
   - Default: **raise it as its own project after the release**. Page transitions (MC10) follow it.
6. **Staff hover default from 150ms to 100ms**, as motion.md specifies?
   - Default: **yes**.
7. **Phone bottom sheet:** override vaul's timing (keeping drag), or replace it with the kit Sheet from the bottom (losing drag)?
   - Default: **override, keep drag**.
8. **Hosted sign-in:** copy the motion tokens into its standalone stylesheet, with a drift test?
   - Default: **yes**. It cannot load `lax-system.css`.
9. **New high bid cue** on timed lot pages and cards: one calm tint on the current bid when someone else outbids?
   - Default: **yes**, timed lots only. The saleroom, the display board and the clerk console are not touched, and the spoken announcement is unchanged.
10. **Countdown colour timing** (it uses the editorial 520ms today)?
    - Default: **leave it**. motion.md keeps the countdown unchanged. Moving it to the hover token would reopen that decision.

## 7. PR plan

Kit first, then products, two at a time. Every PR carries the MO14 proof:

- **Route JS:** the base-vs-head table shows no growth and no new route. Motion PRs do not use the 1 KB allowance.
- **Lighthouse mobile** (4x CPU, slow 4G, median of 5), before and after the test deploy, on the pages listed in motion.md: LCP within 100ms/5%, CLS ≤ 0.1 and not higher.
- **INP:** the scripted open, press and switch paint within 200ms, with no new frames over 50ms.
- **Reduced motion:** screenshots and scripts, no movement.
- **SEO:** server HTML text and the `<a href>` list are identical (MC3 adds the closed answers, by design). JS-off at rest equals JS-on.
- **Resting screenshots** at 1440 and 375, light and dark, are unchanged. Recordings of the moving states go in the PR.
- **Lenis config** is in no diff.

| # | PR | Moves | Runs with |
|---|---|---|---|
| 1 | Kit: guardrails, focus ring fix, dead motion code removed | MC1 | alone (first) |
| 2 | Kit: disclosures and closed content in HTML | MC3 | 3 |
| 3 | Kit: notices and form errors | MC4 | 2 |
| 4 | Kit: tab panels fade | MC5 | 5 |
| 5 | Kit: hover tokens in marketing-ui and staff-ui, staff default 100ms | MC2 (kit), MC9 | 4 |
| 6 | Phone bottom sheet on tokens | MC6 | 7 |
| 7 | lax bid public and client workspace sweep (hover, literals, hand-rolled disclosures) | MC2, MC3 | 6 |
| 8 | lax shop, lax art and hosted sign-in sweep | MC2 | 9 |
| 9 | Loading screens for LAX Admin and lax account; staff literals | MC7, MC9 | 8 |
| 10 | Lot page feedback | MC8 | alone |
| 11 | Page transitions | MC10 | after the Next 16.5 upgrade, if approved |

### 7.1 Route JS note for PR 5 (kit hover tokens)

The hover and enter timings are not named in the class strings. A bare `transition-*` already runs on `--lax-motion-hover` with `--lax-ease-out` (150ms public, 100ms in the staff scope), so the kit classes carry no `duration-*` or `ease-*` for a hover change, and the enter duration is the `duration-lax-enter` utility. The `motion-literals` and `motion-staff` tests flag `duration-[var(--lax-motion-hover)]` and `ease-[var(--lax-ease-out)]` as redundant, and `duration-[var(--lax-motion-enter)]` as needing `duration-lax-enter`.

> **Superseded by PR 7 (section 7.2).** Five literals were kept as `duration-200` in PR 5, because swapping them for `duration-lax-enter` grew route JS (the utility name is longer than `duration-200`, and MO14 allows no growth on any route). PR 7 removed them: each part reads the enter token through a rule in `marketing-ui.css`, and `KNOWN_ENTER_LITERALS` is gone from `motion-literals.test.ts`. The list below is kept for the record only.
>
> - `header/header-chrome-tone.ts`
> - `marketing-footer-section.tsx`
> - `marketing-list-toolbar.tsx`
> - `marketing-read-more.tsx`
> - `marketing-sub-nav-anchor.tsx`
>
> Everything else in the kit reads the tokens, and the net class-string change for PR 5 was a reduction, so route JS did not grow. Resting timing is unchanged: the same 150ms public and 100ms staff values apply through the default.

The staff hover default (`--default-transition-duration`) is declared on the same selector list as the staff token block, so the portalled layers (menus, tooltips, dialogs, toasts) and the admin view transition also hover at 100ms.

Follow-ups, done in PR 7:

- The five literals above no longer carry `duration-200`. Each part reads the enter token through a rule in `marketing-ui.css` that sets Tailwind's `--tw-duration` on the part (selected by the classes it already carries), so no class string grew, and `KNOWN_ENTER_LITERALS` is gone from `motion-literals.test.ts`.
- `marketing-bottom-tab-bar.tsx` fades its show and hide on the fade token, and the product door's press (`active:opacity-80`) runs on `--lax-motion-press`, both by the same kind of rule.

### 7.2 PR 7: lax bid public and client workspace sweep

Built in PR 7, with no component class added and no route growing (the CI step "Route JavaScript base vs head" is the check):

- **Hover** (`apps/web/src/styles/hover-sweep.css`): a part that carries a hover class (`hover:text-link`, `hover:bg-lax-hover` and the other colour, background and border ones in the file) and no transition of its own now fades on the hover token. One rule matches every colour class and names the four properties `transition-colors` does (`color`, `background-color`, `border-color`, `text-decoration-color`), so a part that carries two of them (a chip's clear button with `hover:text-lax-fg` and `hover:bg-lax-hover`, the date input cells, the file attachment) fades both, not only the last rule's one. `hover:opacity-80` has its own rule, and a part that carries a colour class and `hover:opacity-80` takes a combined rule that lists all five properties. The file sits in the components layer, so any `transition-*` utility on a part still wins; it is off on staff pages. `hover-sweep.test.ts` keeps every class named in the file in use, matched as a whole class token of a class string (never as a substring), and `hover-sweep-resolved.test.ts` reads what Chromium resolves for parts that carry one class, two classes, or a colour class with `hover:opacity-80`. Underline hovers (`hover:underline`, `hover:decoration-2`) stay instant, and so does a ring (`hover:ring-*` is a box-shadow).
- **Compound selectors (trade-off):** the chevron `svg` (account switcher, user menu) and the artist page's sticky follow bar are selected by several classes they already carry (`hover-sweep.css`, last two rules), checked by `hover-sweep.test.ts` against one class string. Keying them on a `data-` attribute would be sturdier, but both parts are client components (`shell-user-menu.tsx`, `artist-sticky-follow.tsx`), so an attribute is bytes in their route chunks and MO14 allows no growth. They stay on classes until a server-rendered attribute is free.
- **Bid sweep reach into the shared kit:** `hover-sweep.css` is Bid's own stylesheet, but it matches by class, so it also reaches the kit parts Bid draws that carry those classes: pagination (`lax/pagination`, `marketing-pagination`), stepper, search-palette, zone-list, time-chip, section-tabs, section-nav, section-toc, segment-toggle, view-switcher, alphabet-jump-bar, date-input, file-attachment, list-toolbar, password-input, token-input, radio-group, checkbox, tabs, inline-action-menu, the account sub-nav and view tabs, the lax-family bar and its menu links, the header chrome tone, the floating and compact footers, the category tile, the sort links and the share button. They fade on lax bid only until the shop, art and account sweeps (PRs 8-9) land; on those products they still switch at once. Moving the rule into the kit (so every product fades them) is the follow-up.
- **Header 300ms to 150ms (deliberate):** the header search and the two theme toggles (`header-search.tsx`, `theme-toggle.tsx`, `marketing-theme-toggle.tsx`) dropped `duration-300 ease-out` and now hover on the hover token, 150ms like every other hover. The quick-look hero image dropped `motion-safe:transition-opacity motion-safe:duration-300` too: it is a priority image, so the kit image fade (`.lax-image-fade`, lazy images only) never holds it back and nothing was fading; it appears as it decodes.
- **Literals:** `duration-150`, `duration-200`, `duration-300`, `ease-out` and the token spellings `duration-[var(--lax-motion-hover)]` leave the class strings of the public site and client workspace. A hover runs on the bare `transition-*` default (the hover token), and the chevrons of the account switcher and user menu and the sticky follow bar take the enter or fade token through rules in `hover-sweep.css`. What stays is listed in `hover-sweep.test.ts`: the hero cross-fade (`duration-1000`, an editorial reveal) and the lot fact tint and the countdown slot (MC8, PR 10).
- **Disclosures (MC3):** Home's role guide, the saleroom overview's terms, the sell page's photo and prepare accordions and the submission review's "What happens after you send" are drawn by the kit `Disclosure` (`@auction/ui/lax/disclosure`, native `details` with `data-slot="disclosure"`), so their closed content is in the server HTML and the kit's open fade applies. The kit component takes `summaryClassName`, `panelClassName`, `chevronClassName` and `hideChevron` (merged with `cn`) so each keeps its own look, and `name` keeps the sell steps, photo hints and the marketing detail accordion one open at a time; there is no second copy of the markup in the app or in marketing-ui. They need no client script. Left as they are: the condition report and the user's own bids (the user's data, fetched when opened), the lot bid history (a live read, and its rows are already in the page as `hidden`; the saleroom stays as it is), the venue map (a consent-gated Google Maps preview, not page content), the "enquiring as" card (a form field), Home's "View all" rows, the sales filter sidebar (its options are already in the HTML, and its Radix open stays instant: a fade from `hidden` needs a start style that would also run at load), and the menus (`aria-expanded` on a popover trigger).
- **Staff phone sheets:** the staff token scope and the `--default-transition-duration` re-declaration also name `[data-vaul-drawer]` and `[data-vaul-overlay]`, and `bottom-sheet.css` sets only the animation name (fade in, fade out) on a staff sheet, so the sheet and its scrim both run the staff panel tokens, 200ms in and 150ms out, like every other staff dialog and sheet.

### 7.3 PR 8: lax shop, lax art and hosted sign-in sweep

Built in PR 8, with no component class added and no route growing (the CI step "Route JavaScript base vs head" is the check). The class strings of lax shop and lax art carried no `duration-*` or `ease-*` literal to remove (the test in each `hover-sweep.test.ts` keeps it that way), so the sweep is CSS only. **Hover** (`apps/shop/src/app/hover-sweep.css`, `apps/art/src/app/hover-sweep.css`): a link that carries `hover:text-on-surface` and no transition of its own now fades its colour on the hover token and `--lax-ease-out`; a kit Button or any part with its own `transition-*` keeps it (the file sits in the components layer), and underlines stay instant. Each `hover-sweep.test.ts` keeps every class named in its file in use and the properties to colour ones. **Shop stylesheets:** the field, radio card, gallery control and the two card outlines hover on `--lax-motion-hover` with `--lax-ease-out` (they used the enter token with `ease`), and the checkout chevron's `150ms ease` literal is the enter token (200ms); a test fails on any literal time in a shop `transition`. **Hosted sign-in** (`packages/auth/src/hosted-auth/styles.ts`): the page declares `--lax-motion-hover` and `--lax-ease-out`, copied from `lax-system.css` (`styles.test.ts` keeps them equal and zeroes the hover token under reduced motion); the field's `150ms ease` literal is the token, and its links, buttons, password reveal and theme toggle fade colour on it. It moves and scales nothing. Left for later: lax shop's 14 hand-built buttons moving onto the kit Button or `lax-press` (a class change in client components, so route JS would grow), and `hover:text-on-surface-variant` on one lax art link that already carries `transition-colors`. The Lenis config is untouched.

### 7.4 PR 9: LAX Admin loading screens and staff timing tokens

Built in PR 9. Route JS: LAX Admin is unchanged (0 of 52 routes), and Bid was unchanged on the previous head (0 of 118) and is not touched by this one: every client script is byte-identical to the base, because no page adds a `loading.tsx` (see "Route JS" below).

- **Already covered, not redone:** lax account has had a loading screen for every route that waits since PR #2087: seven segment `loading.tsx` files (help, privacy, money, a work, the selling application, artworks and sales), and every other page streams its data under an in-page `Suspense` fallback (home, portfolio, editions, payouts), so none shows a blank screen. The audit count of "0 of 20" in MC7 is out of date. lax bid has had its loading screens since #2132, and PR 5 (#2303) already declared the staff hover default (`--default-transition-duration: var(--lax-motion-hover)` on the staff scope, so a bare `transition-*` runs at 100ms) and moved the data table, the image gallery, the file drop zone and the sidebar off their `duration-100` and 150ms literals. This PR did none of that again.
- **LAX Admin loading screens (MC7), records and lists:** 8 record pages (artist, client, order, lead, production task, artist application, enquiry, From Zoho record) and the 20 list pages draw a loading screen as the fallback of an in-page `Suspense`; none has a `loading.tsx`.
  - **Records** use one shared shape, `RecordLoading` (`apps/shop-admin/src/components/loading/record-loading.tsx`): breadcrumb and title bars (the record's name is not known yet, and no other page's name is shown), then the kit's summary card, section cards and rail, as `DetailPage` draws its own loading state. It is drawn to the loaded page's layout, so the first card does not move on the swap: `withMeta` (and `metaWraps` where the facts take two lines on a phone; the enquiry and production task facts fit one line at 375 and 390, so they do not set it) draws the facts line under the title, `withActions` the action row a phone shows under it (`h-control-md w-40`, phone only; there is no `h-control` token; it is the row of the common case: a production task has "Open order" in every state, so its row is always there, and an enquiry's "Close enquiry" or "Reopen enquiry" is there for staff who can write, so a read-only viewer's phone page is 48px shorter than its loading screen; each is one row at 375, measured with the real buttons), `withTiles` the client's four summary tiles (2 by 2 on a phone, with the first tile's hint that wraps there), and `plainBreadcrumbs` the 20px breadcrumb line the order and lead pages use. The order and lead screens take `railWidth="360px"`, the fixed rail those two pages set.
  - **Swap measurements** (loaded minus loading, first card below the header, px, `shots/motion-9` `loading-vs-loaded/measurements.json`): artist 1440 24 to 0, artist 375 96 to 0, client 1440 24 to 0, client 375 72 to 0, order 1440 12 to 0, order 375 84 to 0. The cards below the first differ in height, as a skeleton's do from a given record's. The other five records have no seeded rows locally; their props come from reading their components.
  - **Lists** use `ListBoundary` (`components/loading/list-boundary.tsx`): the page awaits only its `searchParams`, then draws its body (the fetches, redirects and failed-page branch, as an async `...Body`) under `<Suspense key={serialised searchParams} fallback={<ListLoading screen=... />}>`. `ListLoading` is the page's own title, description, summary strip, action and column headers (`@/lib/list-screens`, held to the list components by `list-screens.test.ts`) over a table card of the final height, from the kit's `ListPageSkeleton` in the `server` entry. The key means every filter, sort or "Next page" mounts a fresh boundary and shows its fallback, so no boundary stays on screen across a query-only navigation, which is the case `query-navigation-routes.test.ts` guards against on Next 15.5. That test still keeps every list free of a `loading.tsx` and now also requires the keyed boundary. `e2e/list-next-page.spec.ts` clicks Next and then First page on Artists in a production build and requires the rows to change each time and the loading screen to leave; it passed with a 1.5s API read. It runs in `shop-staging-acceptance.yml` against staging, not on PR CI, so a pull request's checks do not run it. **Not proven:** the stuck-page failure did not reproduce here with either an unkeyed in-page boundary or a `loading.tsx` on Artists (both also passed), so the spec guards against paging breaking, not against that failure specifically.
  - **List swap measurements** (first card top, loaded minus loading, px; `shots/motion-9` `loading-vs-loaded/measurements.json`): orders 375 dark 0, orders 1440 light 0, audit log 1440 light 0 (the table head too). Two lists did not match before and do now: the audit log draws no view-tab row, because its list passes no `views` (`views: false` on its screen; the row cost 41px), and the Orders and Leads lists pass an Export page button as `exportAction`, so their screens set `exportAction` and the skeleton draws a placeholder of the button's size (`h-control-sm w-30`, 120px) in the header's secondary actions, wrapping under the description on a phone as the button does (it cost 44px at 375). `list-screens.test.ts` fails when a screen's `action`, `exportAction`, `metrics`, `views`, `selectable` or `density` differs from what its list component passes. The measurements render the real `OrderList` and `AuditLogList` with fixture rows, and `ListLoading`, in one bare page in the root layout, not the signed-in staff shell (no backend runs locally): the header and the cards are the same in both, so the difference is the comparison.
  - **Accessibility:** on a record and on a list the screen is `aria-busy` once, on its wrapper (the list skeleton no longer sets it on its strip, table or phone list; `list-page-skeleton.test.tsx` requires exactly one), and its polite `Loading` output (`RecordLoading` and `ListLoading` each draw it) sits outside that element so a screen reader announces it.
- **No client script:** the screens are server components and add no JavaScript of their own: no route progress bar, no `useLinkStatus`. They draw with the `@auction/staff-ui/server` entry (`packages/staff-ui/src/server.ts`): the list and detail skeletons, the page header, the skeleton bar and `cn`. It exists because Next adds every client module a server file's import graph reaches to the route's script, used or not, and the `@auction/staff-ui` entry re-exports the whole kit. The detail skeleton in it repeats the markup of the kit's client one (in `detail-page.tsx`), which stays as it is; `loading/detail-page-skeleton.test.tsx` renders both and fails when they differ (`railWidth` and `busy` are the two props only the server one has), and `server-entry.test.ts` fails when anything reachable from the entry is a `"use client"` file.
- **Route JS:** a `loading.tsx` adds one client entry file to its route's start-up scripts even when the screen is a server component (about 253 bytes gzip), so no page here has one. Each page's fallback is React's `Suspense`, not a client module, so LAX Admin is byte-identical to the base: 0 of 52 routes changed (the CI step "Route JavaScript base vs head", measured with its size-build settings and the base built in the same checkout path). The cost: the fallback is not prefetched with the link, so it appears when the response starts, not on the click; and `redirect` and `notFound` run under the boundary, after the response has started, so they arrive as a client redirect and a 200 with the not-found page, not as a 307 and a 404. Bid (`apps/web`) is not touched: nothing in its import graph reaches the new files (they are reachable only from the `server` entry). Moving the kit's client skeletons out of the staff entry's client set was tried twice: it shrinks every LAX Admin route by about 3KB and grows 95 to 109 of 118 Bid routes, so the client skeletons are not touched.
- **Tokens (MC9):** the returned row's tint reads the new `--lax-motion-highlight` (1200ms public, 2000ms in the staff scope; question 3's default), and reduced motion keeps its static tint. `motion-staff.test.ts` no longer has a list of files allowed a literal duration: it is empty, and the `0.01ms` of the reduced-motion override is the one spelling it allows. Side panels and the command palette are untouched.

### 7.5 PR 10: lot page feedback

Built in PR 10, with no route growing (the CI step "Route JavaScript base vs head" is the check; measured with the size-build settings, base and head built in the same checkout path: every Bid route is at or below its base, the lot page by 158 bytes and the sale page by 22).

- **Rule fixes.** The clock-extension tint on the closing-time fact is an opacity layer (`::before`) over `--lax-motion-highlight`, not a `background-color` transition over a literal 1200ms. `CountdownFadeSlot` no longer transitions `max-width`: its width switches at once and only its opacity fades, on the enter token (a rule in `hover-sweep.css` sets `--tw-duration`, so the class string got shorter). Both leave the allowed-literals list in `hover-sweep.test.ts`.
- **New motion.** The bid dialog's "placed" state is a disabled "Bid placed" (or "Maximum set" or "Maximum saved") button that fades in over `--lax-motion-enter`. A new high bid from someone else on a timed lot tints the current bid once over the highlight token, opacity only.
- **Where the code is.** `lot-feedback.css` holds every cue. The two tints are started by `use-lot-feedback.ts`, which runs in the lot page's lazy time effects (`LotTimeEffects`), so none of it is in the page's first JavaScript; it sets `data-bid-tint` or `data-clock-tint` (1 or 2, switching each time, which restarts the CSS animation without a timer or a new element) on elements the page already draws, and never touches their text. Deleting the old extension-tint hook and its class strings paid for the rest.
- **Never the viewer's own bid.** The bid tint is skipped while the viewer leads the lot (`leadingBidderId` is the viewer's id, which a placed bid sets in the same update as the price), on any lot that is not timed, and for the first live price.
- **What the bid cue follows.** The cue follows the live frames, not the auction's outcome. When someone else bids and the viewer's maximum answers in two frames, the first frame tints and the second does not (the viewer leads by then). If both land in one render, the price is read once, the viewer leads, and nothing tints.
- **Lowered prices never tint.** The tint needs a price strictly higher than the last one read (compared as money, so `7250` and `7250.00` are equal), and the baseline follows every reading. A staff retraction, or a reconnect, focus or closing refresh that returns a lower `currentPrice`, only moves the baseline down; the next bid above it tints.
- **The lot card tint is deferred**, for the reason under "Not done" below: the cards' price comes from a one-minute poll, and telling a new bid from a first reading there needs state in the sale page's start-up script.
- **The bid dialog's "placed" state is mostly seen on the way out.** The dialog closes on placed in the same tick, so the "Bid placed" button is on screen for little or no time in the normal flow; it shows in full where the dialog stays open (a saved or set maximum that keeps it open). That flow is not changed in this PR.
- **Reduced motion** (the OS setting and Bid's switch): no tint. The figure and the live announcement already say it.
- **Unchanged:** the countdown colour timing (520ms), digits, the live saleroom, the display board and the clerk console.
- **Not done: the lot card cue.** Cards on the sale page read their price from a one-minute poll. Telling a new bid from a first reading there needs state in the start-up script of the sale page and a way to tell the viewer's own bid (the card's standing read can be 15 seconds old), and the version built cost about 100 bytes of gzip on that route (and on the lot page when the hook was shared). It was left out rather than ship growth; it needs a lazy mount point on the sale page first.

## Appendix

Full file lists behind the counts in section 2.

### A1. Files with hover styles and no transition at all (candidates, checked element by element in each sweep)

**lax bid public** (32)

- `apps/web/src/components/sections/artwork/redesign/condition-report-request-form.tsx`
- `apps/web/src/components/sections/sales/sales-calendar-while-you-wait.tsx`
- `apps/web/src/components/sections/press/press-day-media-rail.tsx`
- `apps/web/src/components/sections/press/press-hub-hero.tsx`
- `apps/web/src/components/sections/press/press-page-toolbar.tsx`
- `apps/web/src/components/sections/saleroom/saleroom-hero-toolbar.tsx`
- `apps/web/src/components/sections/saleroom/saleroom-how-to-bid-strip.tsx`
- `apps/web/src/components/sections/saleroom/saleroom-overview-facts.tsx`
- `apps/web/src/components/sections/saleroom/day-gallery/day-gallery-overflow-tile.tsx`
- `apps/web/src/components/sections/artists/artist-directory-lots-link.tsx`
- `apps/web/src/components/sections/artists/artist-related-directory-section.tsx`
- `apps/web/src/components/organisation-team/invite-members-dialog.tsx`
- `apps/web/src/components/forms/category-picker.tsx`
- `apps/web/src/components/layout/footer-link.tsx`
- `apps/web/src/components/layout/view-as-client/view-as-client-banner.tsx`
- `apps/web/src/components/layout/account-switcher/account-restore-hop.tsx`
- `apps/web/src/components/gallery/parts/thumb-pile-3-plus-n.tsx`
- `apps/web/src/components/pay/pay-page.tsx`
- `apps/web/src/components/pay/pay-lots-panel.tsx`
- `apps/web/src/components/lot-page/lot-identity.tsx`
- `apps/web/src/components/lot-page/lot-text-link.ts`
- `apps/web/src/components/lot-page/closing-refresh.tsx`
- `apps/web/src/components/lot-page/lot-media/angles-view.tsx`
- `apps/web/src/components/lot-page/lot-media/lot-media-parts.tsx`
- `apps/web/src/components/lot-page/lot-media/side-by-side-view.tsx`
- `apps/web/src/components/marketing/sale-type-explainer.tsx`
- `apps/web/src/components/marketing/marketing-mobile-back-link.tsx`
- `apps/web/src/components/marketing/deferred-live-iframe.tsx`
- `apps/web/src/components/marketing/marketing-detail-wayfinding.tsx`
- `apps/web/src/components/marketing/sale-stream-preview.tsx`
- `apps/web/src/components/marketing/marketing-breadcrumb.tsx`
- `apps/web/src/components/private-sales/enquiry-confidentiality.tsx`

**lax bid client workspace** (11)

- `apps/web/src/app/(client)/purchases/collect/page.tsx`
- `apps/web/src/app/(client)/organisation/page.tsx`
- `apps/web/src/components/organisation-home/home-needs-you.tsx`
- `apps/web/src/components/workspace/workspace-top-bar.tsx`
- `apps/web/src/components/workspace/workspace-back-link.tsx`
- `apps/web/src/components/dashboard/submission-lot-ready-checklist.tsx`
- `apps/web/src/components/dashboard/purchases/purchase-invoice-card.tsx`
- `apps/web/src/components/dashboard/primitives/breadcrumbs.tsx`
- `apps/web/src/components/dashboard/primitives/workspace-page-header.tsx`
- `apps/web/src/components/dashboard/list/payments-mobile-list.tsx`
- `apps/web/src/components/dashboard/submission-wizard/wizard-footer.tsx`

**Bid admin** (13)

- `apps/web/src/components/admin/sale-cover/cover-slot-tabs.tsx`
- `apps/web/src/components/admin/sale-cover/lot-photo-dialog.tsx`
- `apps/web/src/components/admin/catalog/catalog-breadcrumbs.tsx`
- `apps/web/src/components/admin/catalog/catalog-kpi-period-toggle.tsx`
- `apps/web/src/components/admin/unlinked-originals/unlinked-originals-list.tsx`
- `apps/web/src/components/admin/saleroom-hub-board/saleroom-hub-live-grid.tsx`
- `apps/web/src/components/admin/sale-detail/sale-atg-card.tsx`
- `apps/web/src/components/admin/staff/staff-editable-title.tsx`
- `apps/web/src/components/admin/purchase-problems/purchase-problem-sections.tsx`
- `apps/web/src/components/admin/event-rsvps/onsite-event-detail.tsx`
- `apps/web/src/components/admin/failed-jobs/failed-job-view.tsx`
- `apps/web/src/components/admin/onboarding/onboarding-issues-staff-list.tsx`
- `apps/web/src/components/admin/compliance-sof-board/sof-evidence-reviewer.tsx`

**lax account** (3)

- `apps/account/src/components/selling/selling-payouts.tsx`
- `apps/account/src/components/selling/selling-parts.tsx`
- `apps/account/src/components/shell/account-frame.tsx`

**Sign-in and task pages (Bid)** (2)

- `apps/web/src/components/auth/auth-layout.tsx`
- `apps/web/src/components/task/task-route-header.tsx`

**lax shop** (4)

- `apps/shop/src/app/base.css`
- `apps/shop/src/app/artists/[slug]/page.tsx`
- `apps/shop/src/components/catalogue-list.tsx`
- `apps/shop/src/components/catalogue/shop-edition-card.tsx`

**lax art** (22)

- `apps/art/src/app/for-artists/apply/page.tsx`
- `apps/art/src/app/account/page.tsx`
- `apps/art/src/app/artworks/[slug]/page.tsx`
- `apps/art/src/components/editorial/art-venue-related-links.tsx`
- `apps/art/src/components/editorial/editorial-block-renderer.tsx`
- `apps/art/src/components/artwork/art-shop-editions.tsx`
- `apps/art/src/components/artwork/art-artwork-breadcrumb.tsx`
- `apps/art/src/components/artwork/art-artwork-artist-summary.tsx`
- `apps/art/src/components/artwork/art-artwork-conversations.client.tsx`
- `apps/art/src/components/artwork/art-artwork-mobile-gallery.client.tsx`
- `apps/art/src/components/artist-application/artist-application-form.client.tsx`
- `apps/art/src/components/search/art-search-results.tsx`
- `apps/art/src/components/search/art-search-browse-card.tsx`
- `apps/art/src/components/exhibition/art-exhibition-artists.tsx`
- `apps/art/src/components/exhibition/art-exhibition-contact-links.tsx`
- `apps/art/src/components/art-hub/art-hub-film.tsx`
- `apps/art/src/components/catalogue/art-artwork-card.tsx`
- `apps/art/src/components/catalogue/art-artwork-list.tsx`
- `apps/art/src/components/artist/art-artist-sell-note.tsx`
- `apps/art/src/components/artist/art-artist-hero.tsx`
- `apps/art/src/components/help/art-help-article.tsx`
- `apps/art/src/components/help/art-help-index.tsx`

**LAX Admin** (5)

- `apps/shop-admin/src/components/leads/lead-detail-view.tsx`
- `apps/shop-admin/src/components/artwork-consignor/consignor-section.client.tsx`
- `apps/shop-admin/src/components/production/framing-due-list.client.tsx`
- `apps/shop-admin/src/components/delivery-quotes/delivery-quotes-view.client.tsx`
- `apps/shop-admin/src/components/from-zoho/link-to-zoho-dialog.client.tsx`

**Kit: packages/ui** (12)

- `packages/ui/src/lax/toaster.tsx`
- `packages/ui/src/lax/switch.tsx`
- `packages/ui/src/lax/global-error-page.tsx`
- `packages/ui/src/lax/list-toolbar.tsx`
- `packages/ui/src/lax/global-error-page-colors.ts`
- `packages/ui/src/time/zone-list.tsx`
- `packages/ui/src/components/ui/data-table.tsx`
- `packages/ui/src/components/ui/combobox.tsx`
- `packages/ui/src/components/ui/calendar.tsx`
- `packages/ui/src/components/ui/table-skeleton.tsx`
- `packages/ui/src/components/ui/page-header.tsx`
- `packages/ui/src/components/ui/selection-summary-strip.tsx`

**Kit: packages/staff-ui** (15)

- `packages/staff-ui/src/forms/entity-multi-picker.tsx`
- `packages/staff-ui/src/forms/media-grid.tsx`
- `packages/staff-ui/src/forms/form-section.tsx`
- `packages/staff-ui/src/forms/rich-text-field.tsx`
- `packages/staff-ui/src/forms/sortable-list.tsx`
- `packages/staff-ui/src/forms/date-input.tsx`
- `packages/staff-ui/src/primitives/choice.tsx`
- `packages/staff-ui/src/display/staff-chip.tsx`
- `packages/staff-ui/src/display/copy-button.tsx`
- `packages/staff-ui/src/display/text-link.tsx`
- `packages/staff-ui/src/display/status-details.tsx`
- `packages/staff-ui/src/display/checklist.tsx`
- `packages/staff-ui/src/data/cells.tsx`
- `packages/staff-ui/src/data/related-records-section.tsx`
- `packages/staff-ui/src/data/views-menu.tsx`

**Kit: packages/marketing-ui** (22)

- `packages/marketing-ui/src/marketing-faq-accordion.tsx`
- `packages/marketing-ui/src/marketing-horizontal-rail.tsx`
- `packages/marketing-ui/src/marketing-account-entry.tsx`
- `packages/marketing-ui/src/marketing-filter-link-groups.tsx`
- `packages/marketing-ui/src/marketing-compact-footer.tsx`
- `packages/marketing-ui/src/marketing-footer-link.ts`
- `packages/marketing-ui/src/marketing-page-title.tsx`
- `packages/marketing-ui/src/marketing-follow-row.tsx`
- `packages/marketing-ui/src/marketing-artist-summary.tsx`
- `packages/marketing-ui/src/split-filter-sheet.tsx`
- `packages/marketing-ui/src/marketing-gallery-team-band.tsx`
- `packages/marketing-ui/src/marketing-artist-feature.tsx`
- `packages/marketing-ui/src/marketing-step-card.tsx`
- `packages/marketing-ui/src/catalog-active-filter-chips.tsx`
- `packages/marketing-ui/src/marketing-enquiry-list-item.tsx`
- `packages/marketing-ui/src/marketing-reveal-carousel.tsx`
- `packages/marketing-ui/src/marketing-detail-accordion.tsx`
- `packages/marketing-ui/src/hang/marketing-hang-label.tsx`
- `packages/marketing-ui/src/hang/marketing-hang.tsx`
- `packages/marketing-ui/src/header/use-fine-pointer-hover.ts`
- `packages/marketing-ui/src/header/marketing-header-search.tsx`
- `packages/marketing-ui/src/cover/cover-on-image.ts`

### A2. Hand-rolled disclosures (`aria-expanded` outside the kit overlays)

**lax bid public**: `apps/web/src/components/sections/artwork/redesign/lot-condition-report-card.tsx:104`, `apps/web/src/components/sections/artwork/online/user-bids-history.tsx:38`, `apps/web/src/components/sections/saleroom/saleroom-overview-terms.tsx:30`, `apps/web/src/components/layout/shell-user-menu.tsx:150`, `apps/web/src/components/layout/site-header-chrome.tsx:225`, `apps/web/src/components/layout/view-as-client/view-as-client-menu.tsx:57`, `apps/web/src/components/lot-page/lot-bid-history.tsx:39`, `apps/web/src/components/marketing/venue-map-card.tsx:70`, `apps/web/src/components/private-sales/enquiring-as-card.tsx:57`

**lax bid client workspace**: `apps/web/src/components/organisation-home/home-needs-you.tsx:196`, `apps/web/src/components/workspace/workspace-tab-bar.tsx:117`, `apps/web/src/components/workspace/phone-account-button.tsx:36`

**Bid admin**: `apps/web/src/components/admin/admin-technical-id-disclosure.tsx:37`, `apps/web/src/components/admin/seller-proceeds/finance-rule-notice.tsx:38`, `apps/web/src/components/admin/failed-jobs/failed-job-view.tsx:60`

**lax account**: `apps/account/src/components/signed-in-devices-list.client.tsx:206`, `apps/account/src/components/sign-in-methods-list.client.tsx:55`, `apps/account/src/components/holding-group.client.tsx:45`

**lax shop**: `apps/shop/src/app/header.css:30`, `apps/shop/src/components/checkout/checkout-order-summary.tsx:82`, `apps/shop/src/components/header/shop-header.client.tsx:174`, `apps/shop/src/components/header/shop-header.client.tsx:194`

**lax art**: `apps/art/src/components/artwork/art-artwork-mobile-gallery.client.tsx:52`, `apps/art/src/components/exhibition/art-exhibition-works.client.tsx:41`, `apps/art/src/components/header/art-header.client.tsx:195`, `apps/art/src/components/header/art-account-entry.tsx:130`

**LAX Admin**: `apps/shop-admin/src/test/radix-stubs.tsx:55`, `apps/shop-admin/src/components/from-zoho/bulk-link-dialog.client.tsx:177`

**Kit: packages/ui**: `packages/ui/src/lax/list-toolbar.tsx:71`, `packages/ui/src/lax/search-palette.tsx:156`, `packages/ui/src/time/time-chip.tsx:65`, `packages/ui/src/components/ui/async-combobox.tsx:252`, `packages/ui/src/components/ui/combobox.tsx:78`, `packages/ui/src/components/ui/date-time-picker.tsx:132`

**Kit: packages/staff-ui**: `packages/staff-ui/src/forms/entity-picker.tsx:176`, `packages/staff-ui/src/shell/staff-shell.tsx:194`, `packages/staff-ui/src/data/filter-sheet.tsx:175`

**Kit: packages/marketing-ui**: `packages/marketing-ui/src/marketing-read-more.tsx:62`, `packages/marketing-ui/src/marketing-footer-section.tsx:57`, `packages/marketing-ui/src/header/marketing-header-search.tsx:511`, `packages/marketing-ui/src/header/marketing-header-search.tsx:539`, `packages/marketing-ui/src/header/marketing-phone-menu.tsx:161`, `packages/marketing-ui/src/header/marketing-mobile-nav-drawer.tsx:120`, `packages/marketing-ui/src/header/marketing-header-mega-nav.tsx:309`

### A3. Accordion, collapsible and `<details>` users (open and close at once today)

**lax bid public**: `apps/web/src/components/ui/collapsible-section.tsx:22`, `apps/web/src/components/ui/collapsible-section.tsx:38`, `apps/web/src/components/sections/sales/sales-filter-sidebar.tsx:71`, `apps/web/src/components/sections/sales/sales-filter-sidebar.tsx:78`, `apps/web/src/components/sections/saleroom/saleroom-overview-terms.tsx:42`, `apps/web/src/components/sections/saleroom/saleroom-overview-terms.tsx:49`, `apps/web/src/components/marketing/sell-journey/sell-photos-section.tsx:26`, `apps/web/src/components/marketing/sell-journey/sell-photos-section.tsx:27`, `apps/web/src/components/marketing/sell-journey/sell-photos-section.tsx:37`, `apps/web/src/components/marketing/sell-journey/sell-prepare-section.tsx:35`, `apps/web/src/components/marketing/sell-journey/sell-prepare-section.tsx:37`

**lax bid client workspace**: `apps/web/src/components/organisation-home/home-role-guide.tsx:19`, `apps/web/src/components/organisation-home/home-role-guide.tsx:28`, `apps/web/src/components/dashboard/submission-wizard/steps/review-step.tsx:141`, `apps/web/src/components/dashboard/submission-wizard/steps/review-step.tsx:142`

**lax shop**: `apps/shop/src/components/artwork/artwork-more-about.client.tsx:25`, `apps/shop/src/components/catalogue/artwork-catalogue-filter-body.tsx:84`

**lax art**: `apps/art/src/components/editorial/editorial-block-renderer.tsx:178`, `apps/art/src/components/editorial/editorial-block-renderer.tsx:181`, `apps/art/src/components/search/art-search-filters.client.tsx:177`, `apps/art/src/components/search/art-search-filters.client.tsx:183`, `apps/art/src/components/search/art-search-filters.client.tsx:200`, `apps/art/src/components/search/art-search-filters.client.tsx:216`, `apps/art/src/components/catalogue/artwork-catalogue-filter-body.tsx:83`

**Kit: packages/marketing-ui**: `packages/marketing-ui/src/marketing-filter-facet-group.tsx:27`, `packages/marketing-ui/src/marketing-detail-accordion.tsx:34`, `packages/marketing-ui/src/marketing-detail-accordion.tsx:36`, `packages/marketing-ui/src/legal/legal-toc.tsx:101`, `packages/marketing-ui/src/legal/legal-toc.tsx:102`

### A4. Phone bottom sheet (vaul, 500ms library timing) users

**lax bid public**: `apps/web/src/components/sections/saleroom/day-gallery/day-gallery-view-all-sheet.tsx`, `apps/web/src/components/forms/category-picker.tsx`, `apps/web/src/components/gallery/parts/view-all-sheet.tsx`, `apps/web/src/components/marketing/lot-quick-look/lot-quick-look-dialog.tsx`

**lax bid client workspace**: `apps/web/src/components/dashboard/submission-wizard/wizard-header-actions.tsx`

**Kit: packages/ui**: `packages/ui/src/index.ts`, `packages/ui/src/components/ui/responsive-picker-shell.tsx`, `packages/ui/src/components/ui/bottom-sheet.tsx`, `packages/ui/src/components/ui/wizard-progress.tsx`

**Kit: packages/marketing-ui**: `packages/marketing-ui/src/marketing-side-sheet.tsx`, `packages/marketing-ui/src/split-filter-sheet.tsx`

### A5. Tailwind duration and easing literals outside packages/ui

- `apps/web/src/components/collect/collect-collector-panel.tsx:21`
- `apps/web/src/components/collect/collect-day-picker.tsx:16`
- `apps/web/src/components/collect/collect-time-picker.tsx:16`
- `apps/web/src/components/dashboard/notifications/notification-row.tsx:95`
- `apps/web/src/components/gallery/parts/gallery-hero.tsx:102`
- `apps/web/src/components/gallery/parts/gallery-hero.tsx:140`
- `apps/web/src/components/layout/account-switcher/account-switcher-list.tsx:57`
- `apps/web/src/components/layout/account-switcher/account-switcher.tsx:44`
- `apps/web/src/components/layout/account-switcher/desktop-account-face.tsx:33`
- `apps/web/src/components/layout/header-search.tsx:108`
- `apps/web/src/components/layout/shell-user-menu.tsx:170`
- `apps/web/src/components/layout/theme-toggle.tsx:58`
- `apps/web/src/components/lot-page/lot-fact.tsx:73`
- `apps/web/src/components/lot-page/lot-wayfinding.tsx:62`
- `apps/web/src/components/marketing/countdown-fade-slot.tsx:17`
- `apps/web/src/components/marketing/kbd-hint.tsx:11`
- `apps/web/src/components/marketing/lot-quick-look/quick-look-dialog-sections.tsx:192`
- `apps/web/src/components/organisation-home/home-activity.tsx:33`
- `apps/web/src/components/organisation-home/home-first-run.tsx:99`
- `apps/web/src/components/organisation-home/home-notices.tsx:12`
- `apps/web/src/components/organisation-home/home-role-guide.tsx:20`
- `apps/web/src/components/organisation-home/home-role-guide.tsx:22`
- `apps/web/src/components/organisation-home/home-section.tsx:30`
- `apps/web/src/components/organisation-home/home-section.tsx:66`
- `apps/web/src/components/organisation-home/home-shortcuts.tsx:30`
- `apps/web/src/components/organisation-home/home-upcoming-sales.tsx:57`
- `apps/web/src/components/private-sales/enquiry-upload-field.tsx:130`
- `apps/web/src/components/sections/artists/artist-sticky-follow.tsx:49`
- `apps/web/src/components/sections/saleroom/day-gallery/day-media-thumbnail.tsx:105`
- `apps/web/src/components/sections/sales/featured-auction-card.tsx:20`
- `apps/web/src/components/workspace/workspace-nav-list.tsx:38`
- `apps/web/src/features/saleroom/components/display/saleroom-display-board.tsx:160`
- `packages/marketing-ui/src/header/header-chrome-tone.ts:80`
- `packages/marketing-ui/src/marketing-bottom-tab-bar.tsx:118`
- `packages/marketing-ui/src/marketing-editorial-list-row.tsx:59`
- `packages/marketing-ui/src/marketing-footer-section.tsx:70`
- `packages/marketing-ui/src/marketing-list-toolbar.tsx:76`
- `packages/marketing-ui/src/marketing-read-more.tsx:73`
- `packages/marketing-ui/src/marketing-sub-nav-anchor.tsx:230`
- `packages/marketing-ui/src/marketing-underline-tab.ts:3`
- `packages/marketing-ui/src/product-doors/marketing-product-door.tsx:109`
- `packages/marketing-ui/src/product-doors/marketing-product-door.tsx:66`
- `packages/marketing-ui/src/product-doors/marketing-product-door.tsx:92`
- `packages/marketing-ui/src/theme/marketing-theme-toggle.tsx:51`
- `packages/staff-ui/src/data/data-table.tsx:917`
- `packages/staff-ui/src/display/image-gallery.tsx:108`
- `packages/staff-ui/src/forms/file-dropzone.tsx:87`
- `packages/staff-ui/src/shell/nav-scroll-area.tsx:22`
- `packages/staff-ui/src/shell/sidebar-nav.tsx:81`

### A6. CSS transition and animation lines with literal times (includes the legitimate reduced-motion `0.01ms` overrides)

- `apps/account/src/app/globals.css:172`
- `apps/account/src/app/globals.css:174`
- `apps/shop/src/app/commerce.css:1309`
- `apps/web/src/app/globals.css:431`
- `apps/web/src/app/globals.css:433`
- `apps/web/src/app/globals.css:442`
- `apps/web/src/app/globals.css:444`
- `apps/web/src/styles/tokens-motion.css:101`
- `apps/web/src/styles/tokens-motion.css:113`
- `apps/web/src/styles/tokens-motion.css:116`
- `apps/web/src/styles/tokens-motion.css:119`
- `apps/web/src/styles/tokens-motion.css:122`
- `apps/web/src/styles/tokens-motion.css:125`
- `packages/marketing-ui/src/marketing-ui.css:89`
- `packages/marketing-ui/src/marketing-ui.css:328`
- `packages/marketing-ui/src/marketing-ui.css:414`
- `packages/marketing-ui/src/marketing-ui.css:418`
- `packages/marketing-ui/src/marketing-ui.css:459`
- `packages/marketing-ui/src/legal/legal.css:55`
- `packages/marketing-ui/src/legal/legal.css:304`
- `packages/marketing-ui/src/legal/legal.css:370`
- `packages/marketing-ui/src/legal/legal.css:534`
- `packages/staff-ui/src/theme.css:410`
- `packages/staff-ui/src/theme.css:444`
- `packages/staff-ui/src/theme.css:445`
- `packages/ui/src/lax/theme.css:206`
- `packages/ui/src/lax/theme.css:207`
- `packages/ui/src/lax/image-fade.css:40`
- `packages/ui/src/lax/image-fade.css:52`
- `packages/ui/src/lax/skeleton.css:42`
- `packages/ui/src/lax/skeleton.css:53`
- `packages/ui/src/lax/motion.css:160`
