# Bid limits: the capped-maximum notification in the notification list

Spec `docs/design/bid-limits.md`, "Bidder: refusals" (the `amount_capped_at_ceiling` row).

## How these were made

`harness/run.mjs` bundles the real `NotificationRow` and `inboxRowView` over made-up notifications:
the new "Your maximum on lot 12 was lowered" row first, then an outbid and a refused-bid row for
comparison. It compiles `apps/web/src/app/globals.css` with Tailwind 4 and draws the list in
Chromium at 1440 and 375px, light and dark, writing `after-notification-list-{width}-{theme}.png`
here. Fonts load through `next/font` in the layout, so text is in the fallback face.

```
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/web^...'
CHROMIUM_PATH=<chromium binary, if Playwright's own is not installed> \
  node docs/design/screenshots/bid-limits-pr4b/harness/run.mjs
```

The row is the existing pattern: the whole row opens the lot (the "View lot" action), and the "…"
menu holds Open, Mark as read and Archive. On a wide screen the message is cut to one line, as it
is for every notification.
