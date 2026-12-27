# Kit plan 2: lax art, lax account and lax shop leftovers

The real components are drawn in a small harness (`harness/run.mjs`, with next/link, next/image and
next/navigation stubbed) because the apps need services this build could not reach. `before-` files
are `origin/main`, `after-` files are this branch; 1440 and 375, light and dark. Re-run: see the
header of `harness/run.mjs`.

- `art-*`: search box (with and without a term), sort menu, catalogue price fields.
- `shop-*`: the added-to-basket panel, open with sample props.
- Not pictured: the lax art account banner action and the follow error (they need a signed-in
  session), and lax account (no visible change).

What changes on screen:

- lax art search box: the kit text field (boxed pill, with the search icon inside) instead of the
  old input. The Help search box is unchanged: it keeps the underline look and waits with the
  underline forms for a design decision.
- lax art "sorted by" control: the kit select menu button instead of the old select.
- lax art catalogue price range: the kit field with its label above, as search filters already have.
- lax art account banner action: the kit secondary button.
- lax art follow control: the "could not turn emails on" message sits on its own line under the
  note, in a live region, instead of inline after "Turn on".
- lax shop "added to your basket": the kit side panel (still not blocking the page), full height on
  the right with a header and a pinned footer, instead of the small card under the header. The
  buttons are side by side, with "View basket" last. The item is described once on screen; the
  header description is for screen readers only. This is the largest change here.
- lax account: no visible change (a fallback number only).
