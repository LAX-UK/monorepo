# Bid limits: the clerk console (inline confirm, ceiling refusal)

Spec `docs/design/bid-limits.md`, "Staff and clerk entry", "UX copy › Clerk console" and the PR plan.

## How these were made

`harness/run.mjs` bundles the real "Lot on block" panel of the clerk console (`LotOnBlockPanel`,
its bid entry hook, the command client and the staff kit) over a made-up lot, inside the staff
shell's scope (density, theme, canvas). A fake transport answers the way the API does for each
state. It compiles `apps/web/src/app/globals.css` with Tailwind 4 and drives the panel in Chromium
at 1440 and 375px, light and dark, writing `{prefix}-{state}-{width}-{theme}.png` here. There are no
banners in the harness, so none had to be dismissed. Fonts load through `next/font` in the layout,
so text is in the fallback face.

```
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/web^...'
CHROMIUM_PATH=<chromium binary, if Playwright's own is not installed> \
  node docs/design/screenshots/bid-limits-pr5/harness/run.mjs [state ...]
```

Each state is reached the way a clerk reaches it: paddle 142 and an amount typed, then Enter.

- `normal`: £4,600, the next bid. Nothing extra appears.
- `confirm-needed`: £56,000 on a lot with a £5,000 high estimate. The inline warning replaces the
  Place button, with "Yes, enter £56,000" and "Change amount".
- `confirmed-sent`: the clerk says yes; the server gives its token, the bid goes through, the form
  clears and the room's price moves to £56,000. (The toast is not drawn by the harness.)
- `timed-out`: the clerk says yes, but the server's token has timed out, so the check is asked
  again with "This check timed out. Look at the amount again and confirm it." under the warning.
- `telephone-confirm`: the same check under the telephone form: line "Tel buyer", £56,000.
- `above-ceiling`: £150,000,000. The console does not know the ceiling, so it asks first, as the
  bidder's dialog does; after the yes the server refuses it.
- `lot-at-ceiling`: the next bid is itself over the ceiling, so the server refuses an ordinary bid.

The live console shows bid entry only at 1024px and wider; below that it is a read-only view. The
375px shots show the same panel in a 375px viewport, to check that it holds together. It is not a
state a clerk reaches on a phone.
