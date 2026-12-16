# Changed parts: before and after (PR #2137)

Close crops (element plus 24px padding) of only the parts the PR changes, at 1440 and 375, light and dark.

- `before/` — base `c0a8a9fc` (the PR's merge base; `origin/main` has since moved with unrelated admin changes, so the merge base is the fair "before").
- `after/` — PR head `686b4158` (`kit/bid-sale-lot-pages`).
- `side-by-side/` — before left, after right, same file names.
- `measurements.md` content is below. Values come from `getComputedStyle` / `getBoundingClientRect` on the same elements.
- `tools/` — the capture scripts and the local harness page, saved as `.txt` so lint ignores them.

File names: `<part>-<width>-<theme>.png`, e.g. `live-dot-countdown-panel-375-dark.png`.

## How they were captured

`next dev` (webpack) against a locally seeded Postgres, API and WS gateway running locally. Chromium with `prefers-reduced-motion: reduce` and `lax.reduceMotion=force-reduce`, animations paused, so the live pulse and spinner are frozen. Seeded sale and lot times were moved to "now + hours" so sales read as live. Remote artwork images were answered from one local image at the browser. Sticky and fixed chrome (header, cookie bar, dev query button) is hidden in the crops.

## What each file shows, and where it came from

| Part | Source | Files |
|---|---|---|
| Live dot: marketing-countdown-panel | real page, Spring Contemporary sale hero ("Closes in") | `live-dot-countdown-panel-*` |
| Live dot: sale-mobile-summary-bar | real page, sale page at 375 | `live-dot-sale-mobile-bar-375-*` |
| Live dot: sales-calendar-month-grid | real page, `/sales` calendar view | `live-dot-sales-calendar-grid-*` |
| Live dot: lot-timer-pill (default and endingSoon) | **harness page** (no live timer pill renders on a real page of the seeded app) | `timer-pill-default-*`, `timer-pill-endingsoon-*` |
| sales-filter-chips, menu open, one item selected | real page, `/sales`, 1440 only | `sales-filter-chips-open-1440-*` |
| gallery-hero "Expand" tooltip (hover + focus) | **harness page** (`GalleryHero` is not rendered by any route) | `gallery-hero-expand-tooltip-*` |
| artwork-watch-toggle, 4 appearances x signed out / signed in not watching / watching / busy | **harness page** (the lot page and rails use other watch controls; see below) | `watch-<appearance>-<state>-*` |
| lot-room-strip | real page, hybrid lot 4 of Hybrid Day Sale Room A | `lot-room-strip-*` |
| saleroom-lot-card | real page, Spring Contemporary catalogue | `saleroom-lot-card-*` |

## Not captured

- `user-bids-history.tsx`, the telephone-booking alert and the catalogue-preparing alert. `UserBidsHistory` is not imported by any route. The two alerts only render after a failed save and a failed booking; they are not reachable from the seeded data without forcing API failures.
- Real-page `artwork-watch-toggle`: the lot page uses a different watch button, and the "More from" rail uses `density="compact"` (a heart), so `ArtworkWatchToggle` only renders in the `rich` rail, which no route passes. The harness renders it with the same props. Signed-in states there use `isAuthenticated` directly; the busy state holds the watchlist POST open.
- Sales filter chips at 375, and a few 375 repeats of the above where the 1440 crop already shows the same markup.

# Measured differences

## 1. Live dot

Before = `LiveDot` (a faint halo ring plus an inner dot). After = one solid `size-2` (calendar: `size-1.5`) `bg-lax-live-dot` span. Measured with `getComputedStyle` / `getBoundingClientRect`.

| Part | Mode | Before: visible dot | Before: halo ring | Before: colour | After: dot | After: colour |
|---|---|---|---|---|---|---|
| marketing-countdown-panel | 1440/light | 8×10px (wrapper 8×8) | 20×20px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #E83030 @ 1 |
| sales-calendar-month-grid | 1440/light | 6×10px (wrapper 6×6) | 20×20px @ 0.05 | #E83030 @ 0.78 | 6×6px, no ring | #E83030 @ 1 |
| lot-timer-pill (default)* | 1440/light | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #E83030 @ 1 |
| lot-timer-pill (endingSoon)* | 1440/light | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #E83030 @ 1 |
| marketing-countdown-panel | 1440/dark | 8×10px (wrapper 8×8) | 20×20px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #FF5A4F @ 1 |
| sales-calendar-month-grid | 1440/dark | 6×10px (wrapper 6×6) | 20×20px @ 0.05 | #E83030 @ 0.78 | 6×6px, no ring | #FF5A4F @ 1 |
| lot-timer-pill (default)* | 1440/dark | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #FF5A4F @ 1 |
| lot-timer-pill (endingSoon)* | 1440/dark | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #FF5A4F @ 1 |
| marketing-countdown-panel | 375/light | 8×10px (wrapper 8×8) | 20×20px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #E83030 @ 1 |
| sale-mobile-summary-bar | 375/light | 8×10px (wrapper 8×8) | 20×20px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #E83030 @ 1 |
| sales-calendar-month-grid | 375/light | 6×10px (wrapper 6×6) | 20×20px @ 0.05 | #E83030 @ 0.78 | 6×6px, no ring | #E83030 @ 1 |
| lot-timer-pill (default)* | 375/light | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #E83030 @ 1 |
| lot-timer-pill (endingSoon)* | 375/light | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #E83030 @ 1 |
| marketing-countdown-panel | 375/dark | 8×10px (wrapper 8×8) | 20×20px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #FF5A4F @ 1 |
| sale-mobile-summary-bar | 375/dark | 8×10px (wrapper 8×8) | 20×20px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #FF5A4F @ 1 |
| sales-calendar-month-grid | 375/dark | 6×10px (wrapper 6×6) | 20×20px @ 0.05 | #E83030 @ 0.78 | 6×6px, no ring | #FF5A4F @ 1 |
| lot-timer-pill (default)* | 375/dark | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #FF5A4F @ 1 |
| lot-timer-pill (endingSoon)* | 375/dark | 8×8px (wrapper 8×8) | 14×14px @ 0.05 | #E83030 @ 0.78 | 8×8px, no ring | #FF5A4F @ 1 |

`*` measured on the local harness page; no live lot timer pill is reachable on a real page in the seeded app. Dot radius is fully round before and after. Before, the countdown/mobile-bar dot rendered 8×10 and the calendar dot 6×10 (squashed ovals: a 10px dot inside an 8px/6px wrapper); after they are true circles.

## 2. sales-filter-chips (menu open, one item selected, 1440)

| Property | Before | After | Mode |
|---|---|---|---|
| menu height | 106 | 118 | 1440/light |
| border | 1px oklab(0.895107 0.00085023 -0.00468904 / 0.2) | 1px rgb(229, 229, 227) | 1440/light |
| radius | 6px | 8px | 1440/light |
| item height | 32 | 36 | 1440/light |
| item font size | 14px | 13px | 1440/light |
| menu height | 106 | 118 | 1440/dark |
| menu background | #0F1111 | #202323 | 1440/dark |
| border | 1px oklab(0.467517 -0.000249937 0.00983593 / 0.2) | 1px rgb(43, 46, 46) | 1440/dark |
| radius | 6px | 8px | 1440/dark |
| item height | 32 | 36 | 1440/dark |
| item font size | 14px | 13px | 1440/dark |

## 3. gallery-hero "Expand" tooltip (harness)

| Property | Before | After | Mode |
|---|---|---|---|
| background | rgba(0, 0, 0, 0) | unchanged | 375/light |
| text colour | #181A1A | #FFFFFF | 375/light |
| radius | 0px | unchanged | 375/light |
| height | 1 | unchanged | 375/light |
| font size | 12px | unchanged | 375/light |
| background | rgba(0, 0, 0, 0) | unchanged | 375/dark |
| text colour | #EDEDEB | #111313 | 375/dark |
| radius | 0px | unchanged | 375/dark |
| height | 1 | unchanged | 375/dark |
| font size | 12px | unchanged | 375/dark |

## 4. artwork-watch-toggle (harness, 1440, all four appearances)

Only differing properties are listed; "same" means every measured property matched (width, height, text colour, background, border, radius, font, icon classes).

| Appearance / state | Property | Before | After | Mode |
|---|---|---|---|---|
| default / signed-out | background | #E8E8E8 | rgba(0, 0, 0, 0) | 1440/light |
| default / signed-out | border | 1px oklab(0.895107 0.00085023 -0.00468904 / 0.3) | 1px rgb(138, 141, 141) | 1440/light |
| default / signed-out | icon classes | lucide lucide-log-in size-4 shrink-0 | lucide lucide-log-in shrink-0 | 1440/light |
| default / signed-out | background | #383A39 | rgba(0, 0, 0, 0) | 1440/dark |
| default / signed-out | border | 1px oklab(0.467517 -0.000249937 0.00983593 / 0.3) | 1px rgb(110, 114, 114) | 1440/dark |
| default / signed-out | icon classes | lucide lucide-log-in size-4 shrink-0 | lucide lucide-log-in shrink-0 | 1440/dark |
| default / not-watching | all measured | same | same | 1440 light+dark |
| default / watching | all measured | same | same | 1440 light+dark |
| default / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/light |
| default / busy | aria-busy | None | true | 1440/light |
| default / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/dark |
| default / busy | aria-busy | None | true | 1440/dark |
| outlined-block / signed-out | text colour | #0A0A0A | #181A1A | 1440/light |
| outlined-block / signed-out | border | 1px rgb(184, 185, 192) | 1px rgb(179, 181, 180) | 1440/light |
| outlined-block / not-watching | text colour | #0A0A0A | #181A1A | 1440/light |
| outlined-block / not-watching | border | 1px rgb(184, 185, 192) | 1px rgb(179, 181, 180) | 1440/light |
| outlined-block / watching | text colour | #0A0A0A | #181A1A | 1440/light |
| outlined-block / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/light |
| outlined-block / busy | aria-busy | None | true | 1440/light |
| outlined-block / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/dark |
| outlined-block / busy | aria-busy | None | true | 1440/dark |
| list-action / signed-out | width | 133.4 | 144 | 1440/light |
| list-action / signed-out | background | #FFFFFF | rgba(0, 0, 0, 0) | 1440/light |
| list-action / signed-out | border | 1px oklab(0.895107 0.00085023 -0.00468904 / 0.25) | 1px rgb(138, 141, 141) | 1440/light |
| list-action / signed-out | font | 12px/500 | 13px/600 | 1440/light |
| list-action / signed-out | icon classes | lucide lucide-log-in size-4 shrink-0 | lucide lucide-log-in shrink-0 | 1440/light |
| list-action / signed-out | width | 133.4 | 144 | 1440/dark |
| list-action / signed-out | background | #0F1111 | rgba(0, 0, 0, 0) | 1440/dark |
| list-action / signed-out | border | 1px oklab(0.467517 -0.000249937 0.00983593 / 0.25) | 1px rgb(110, 114, 114) | 1440/dark |
| list-action / signed-out | font | 12px/500 | 13px/600 | 1440/dark |
| list-action / signed-out | icon classes | lucide lucide-log-in size-4 shrink-0 | lucide lucide-log-in shrink-0 | 1440/dark |
| list-action / not-watching | all measured | same | same | 1440 light+dark |
| list-action / watching | all measured | same | same | 1440 light+dark |
| list-action / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/light |
| list-action / busy | aria-busy | None | true | 1440/light |
| list-action / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/dark |
| list-action / busy | aria-busy | None | true | 1440/dark |
| sticky-bar / signed-out | all measured | same | same | 1440 light+dark |
| sticky-bar / not-watching | all measured | same | same | 1440 light+dark |
| sticky-bar / watching | all measured | same | same | 1440 light+dark |
| sticky-bar / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/light |
| sticky-bar / busy | aria-busy | None | true | 1440/light |
| sticky-bar / busy | icon classes | lucide lucide-loader-circle size-4 shrink-0 animate-spin | lucide lucide-loader-circle animate-spin motion-reduce:animate-none | 1440/dark |
| sticky-bar / busy | aria-busy | None | true | 1440/dark |
