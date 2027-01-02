# @auction/email

Transactional email templates (React Email) for lax bid, lax shop, lax art and lax account, and
the services that render and queue them.

## Render matrix

Screenshots a sample email for each product as mail apps show it, at 900 and 375 wide:

- `light`: as designed;
- `forced-dark`: Chromium's forced dark mode with images left alone, which approximates what
  Gmail's apps and Outlook do. Chromium inverts dark artwork on wider screens, so images are
  redrawn as authored before the shot. It is not a substitute for a check on a real device.

```sh
pnpm turbo run build --filter=@auction/email^...
pnpm --filter @auction/email exec playwright install chromium   # once
pnpm --filter @auction/email render-matrix
```

Images go to `packages/email/.render-matrix/` (ignored by git), or to `--out <folder>`. The run
fails if an email scrolls sideways, an image does not load, or a primary button has lost its edge.
Add a sample in `scripts/render-matrix-samples.ts` when a change touches a part none of them show.

The dark mode rules are in [DESIGN_SYSTEM.md](../../docs/DESIGN_SYSTEM.md#email-dark-mode).
