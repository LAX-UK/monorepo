# Pictures and loading states on the kit: evidence

`component-media-swaps-1x-light.png` and `component-media-swaps-1x-dark.png` (made by
`node scripts/kit-media-swap-shots.mjs`) show every on-media swap in this PR, before (class list on
`main`) and after (class list on this branch), on a near-black and a near-white picture, at 1x, in
the light and the dark theme. Each overlay is the real class list on a small stand-in for the real
markup (same size, text, radius), compiled with the app's own Tailwind setup and tokens, so colours
and opacities are the real ones; the layout around them is simplified, and the pictures are plain
gradients. Every row was opened and compared by eye.

## Real-page shots: none in this PR

An earlier set of full-page before/after shots was removed. Pagination, sell sections, sale terms and
the view-all sheets are no longer in this PR, so their shots no longer matched the code. One "after"
shot was a loading skeleton, and the rest were captured before the later fixes. The full-page seeded
stack (database, API, auth app, hand-added fixture rows) was not available when this was re-done, so
no new full-page shots were taken. Nothing here claims a real-page check of the sale, lot or sales list
pages. The lot page's own media viewer does not use the changed gallery parts, and the day gallery,
editorial card and swipe counter were not reachable on the seeded routes in the earlier run either;
the component sheet is the only picture evidence for them.

## What differs between before and after

Near-identical:

- **Thumb pile "+N" control and dots:** same on both pictures. In dark, the white on-media value is
  `#f7f7f6`, not `#fff` (the active dot centre).
- **Editorial card wash:** the same shape; the bottom is `0.62` (light) or `0.72` (dark) of black, was `0.65`.
- **Card washes:** row `0.15 x 0.62 = 0.09` light (`0.11` dark), was `0.10`; featured `0.19` light
  (`0.22` dark), was `0.20`.

Visibly different:

- **Swipe counter and play disc:** the chip is `0.68` ink (light) or `0.74` black (dark), was black at
  `0.60` / `0.55`. A touch darker; on the dark theme over a near-white picture it is clearly darker.
- **Hero hover wash:** `0.06` light or `0.07` dark of black, was `0.05`.
- **More-from card backdrop (visible only until the picture loads):** `bg-lax-ink` is the kit's ink
  but it follows the text colour, so it is near-white in the dark theme. The class is
  `bg-lax-ink dark:bg-lax-sunken` so it stays dark in both themes: `#181a1a` light, `#141616` dark;
  `main` had black in both.

## Remaining snaps (nearest token, not the same value)

- **Auction-day gallery overflow tile veil:** `0.55` black on `main`, `0.62` (light) or `0.72` (dark)
  now: the nearest on-media token. Clearly darker on the near-white picture.
- Swipe counter and play disc chips, hero hover wash and the card washes (above): token opacities
  replace the old values, within a few points.
- The filmstrip's top border is the subtle line token (was white at 10%).

## Left out

Pagination, view-all sheets, sale terms, sell sections and the sales filter rail: see the PR body.
