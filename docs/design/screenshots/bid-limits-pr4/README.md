# Bid limits: the bidder's dialog (check this amount, ceiling refusals)

Spec `docs/design/bid-limits.md`, "UX copy" and the PR plan.

## How these were made

`harness/run.mjs` bundles the real bid dialog (`LotBidDialog`, its state machine and the kit) over
a made-up lot and a submitter that answers the way the server does for each state. It compiles
`apps/web/src/app/globals.css` with Tailwind 4 and drives the dialog in Chromium at 1440 and 375px,
light and dark, writing `{before|after}-{state}-{width}-{theme}.png` here. Fonts load through
`next/font` in the layout, so text is in the fallback face.

```
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/web^...'
CHROMIUM_PATH=<chromium binary, if Playwright's own is not installed> \
  node docs/design/screenshots/bid-limits-pr4/harness/run.mjs [state ...]
# before: a worktree of the base commit
git worktree add --detach /tmp/base origin/main
node docs/design/screenshots/bid-limits-pr4/harness/run.mjs \
  --web /tmp/base/apps/web --domain /tmp/base/packages/domain/src --prefix before
```

Each state is reached the way a bidder reaches it (the same presses before and after; a press that
does not exist on screen is skipped):

- `loading`: confirm a bid; the answer has not come back.
- `error`: confirm a bid; the connection drops.
- `refused-above-ceiling`: confirm a maximum; the server answers `bid_above_ceiling`.
- `refused-lot-at-ceiling`: confirm a bid; the server answers `lot_at_ceiling`.
- `confirm-needed`: type a maximum of 125,100 and confirm.
- `confirm-expired`: say yes to the check; the server's token no longer matches.
- `success`: confirm a bid; it is placed.

`loading`, `error` and `success` are unchanged by this PR; they are included to show the dialog's
other states beside the new ones.
