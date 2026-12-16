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
