# Motion

Motion in LAX is quick, quiet and the same in every product. It explains what just happened; it never decorates.

- **Quick.** Every press answers within 100ms. Leaving is always faster than arriving. No bounce, no spring.
- **Quiet.** Only loaders and the live dot loop. Staff tools move less than the public products.
- **Cheap.** CSS only. Animate `transform` and `opacity` (and `clip-path` for existing reveals). Never `transition: all`, and never animate width, height, position, margin, box shadow, filter or backdrop blur.
- **Nothing hidden at rest.** Content is visible on first paint; hover never hides a fact.

All values are CSS custom properties defined once in `packages/branding/public/lax-system.css`. Components use the tokens; they never write their own durations.

## Durations

| Token | Public | Staff | Use |
| --- | --- | --- | --- |
| `--lax-motion-press` | 100ms | 0ms | button and card press |
| `--lax-motion-fade` | 120ms | 100ms | tooltips; the fade kept under reduced motion |
| `--lax-motion-hover` | 150ms | 100ms | colour, underline, border and background on hover or focus |
| `--lax-motion-enter` | 200ms | 150ms | menus, popovers, tooltips, toasts, tab content arriving |
| `--lax-motion-exit` | 140ms | 100ms | the same, leaving |
| `--lax-motion-panel` | 260ms | 200ms | dialogs, sheets, drawers and the phone menu arriving |
| `--lax-motion-panel-exit` | 180ms | 150ms | the same, leaving |
| `--lax-motion-lift` | 300ms | none (staff cards do not lift) | the card frame's 1px hover lift |
| `--lax-motion-page-out` | 140ms | 100ms | page cross-fade, leaving |
| `--lax-motion-page-in` | 200ms | 150ms | page cross-fade, arriving |
| `--lax-motion-morph` | 360ms | none | an artwork image growing from card to page |
| `--lax-motion-media` | 700ms | none | the slow card image zoom |
| `--lax-motion-skeleton-delay` | 150ms | same | how long a loading skeleton stays hidden, so a fast load shows nothing |
| `--lax-motion-pulse` | 1600ms | same | one skeleton pulse |

### Editorial reveals (marketing pages only)

Never for controls, menus or dialogs.

| Token | Value | Use |
| --- | --- | --- |
| `--lax-motion-settle` | 320ms | the watch tick, the outbid shake, a reveal's second step |
| `--lax-motion-reveal` | 520ms | scroll fade-up, wipe reveals, the sold stamp |
| `--lax-motion-reveal-slow` | 900ms | lax art's hero panel, the theme-switch circle, long wipes |

## Easing

| Token | Value | Use |
| --- | --- | --- |
| `--lax-ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | arriving, hover |
| `--lax-ease-in` | `cubic-bezier(0.3, 0, 1, 1)` | leaving |
| `--lax-ease-emphasize` | `cubic-bezier(0.16, 1, 0.3, 1)` | dialogs, the image morph |
| `--lax-ease-pulse` | `cubic-bezier(0.4, 0, 0.6, 1)` | the skeleton pulse |
| `--lax-ease-decelerate` | `cubic-bezier(0, 0, 0, 1)` | editorial reveals, which settle without overshoot |

Easings are the same for staff and public.

## Distances

Card lift 1px. Menus travel 4px. Dialogs rise 8px. Press scale 0.98. Image zoom 1.02. Staff: no lift, no press scale, no zoom, no slide on menus.

## What moves, and how

| Element | Public | Staff |
| --- | --- | --- |
| Links and text buttons | underline and colour over `--lax-motion-hover`, `--lax-ease-out` | same, at the staff hover time |
| Buttons | colour on hover; on press a darker fill and scale 0.98 over `--lax-motion-press`. Text-shaped and disabled buttons do not press. | colour only |
| Focus ring | never animated | never animated |
| Cards | image zoom 1.02 over `--lax-motion-media`, frame lift 1px over `--lax-motion-lift`, title underline; mouse only | row tint only |
| Menus, popovers, selects | fade and scale from 0.97, 4px from the trigger, enter / exit | fade only |
| Tooltips | 400ms open delay, then a `--lax-motion-fade` fade; instant between tooltips | same |
| Dialogs | scrim fades; the panel rises 8px from 0.98 over `--lax-motion-panel` / `--lax-motion-panel-exit`, `--lax-ease-emphasize` | fade only |
| Sheets, drawers, phone menu | slide from the edge over the panel times | fade only |
| Toasts | rise 8px and fade, enter / exit | same, at staff times |
| Tabs | content fades over 150ms; the underline moves at once | same |
| Lists and tables | no animation on load, sort or filter | same |
| Lazy images | 200ms fade (`--lax-motion-enter`) for below-the-fold images only; first-screen images appear at once | same |
| Skeletons | hidden for `--lax-motion-skeleton-delay`, fade in, then an opacity pulse every `--lax-motion-pulse` (1 to 0.55 to 1) | same |
| Progress bars | the fill slides with `transform` over `--lax-motion-enter`, never by width | same |
| Countdown digits | never animate | never animate |

The staff timings apply to the whole page once a staff region (`data-lax-density="staff"`) is on it, so menus, dialogs and toasts opened from a staff page take staff timings too.

## Reduced motion

When the device asks for less motion (`prefers-reduced-motion: reduce`), every **movement** duration becomes `0ms`: press, hover, enter, exit, panel, lift, page, morph, media, settle and both reveals. Nothing slides, lifts, zooms or reveals, and hover changes are instant.

What stays:

- `--lax-motion-fade` (a short opacity change, at most 150ms), so overlays still fade in and out gently on the public products.
- `--lax-motion-skeleton-delay` and `--lax-motion-pulse` as values; the skeleton's pulse itself stops and it stays still.
- All easings.

Overrides: `data-reduce-motion="force-reduce"` on the root turns movement off even when the device allows it; `data-reduce-motion="force-allow"` keeps every timing even when the device asks for less.

Staff tools and lax account go fully instant under reduced motion.

## Scrolling

Lenis (the smooth-scrolling library some public pages use) is **not part of the system**. Its settings are not tokens, and nothing here changes it.
