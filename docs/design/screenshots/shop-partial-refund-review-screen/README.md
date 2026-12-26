# LAX Admin: staff review a refund before the artist payout is released

Spec `docs/design/shop-partial-refund-review.md`, section 9 (the staff screen) and 9.4 (the review
dialog and its states).

## How these were made

`harness/run.mjs` bundles the real LAX Admin components (the Payouts list and panel, the review
dialog, the order page and the overview) over made-up payouts, and compiles
`apps/shop-admin/src/app/globals.css` with Tailwind 4. Only the server actions are replaced, by the
answers the API gives for each state (`harness/stubs`); the screen is served from a local origin so
its address and `crypto` work as in the app. It drives each state in Chromium at 1440 and 375px, light
and dark, with the brand fonts, and writes `{state}-{width}-{theme}.png` here.

```
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/shop-admin^...'
CHROMIUM_PATH=<chromium binary, if Playwright's own is not installed> \
  node docs/design/screenshots/shop-partial-refund-review-screen/harness/run.mjs [state ...]
```

## States

Payouts list and panel

- `list-all`: every view with its count, and the On hold column (at 375 the reasons join the meta line).
- `list-to-review`: the Needs refund review view.
- `list-empty`: that view with nothing in it ("No refunds to review").
- `list-loading`, `list-error`: the list while it loads, and when it did not load.
- `list-owed-back`: the Owed back view, a paid payout the artist owes money back on.
- `panel-to-review`: the panel of a payout with a refund to review: hold badge, provisional net,
  Refunded (to review), the refunds on the payout, and Review refund… in place of Mark paid.
- `panel-failed-refund`: a payout waiting for delivery with a failed refund.
- `panel-paid-to-review`: a payout already paid with a refund to review: the net it was paid at
  (never provisional), Refunded (to review) and what the artist would owe back.
- `panel-owed-back`: a paid payout after a review took £60.00 off the artist; the reviewed refund's
  row has View review, which opens `dialog-already-reviewed`.

Review dialog (section 9.4)

- `dialog-loading`, `dialog-load-failed`
- `dialog-ready` (the proposed split), `dialog-edited` (reason and Reset to default),
  `dialog-invalid` (error summary and inline errors)
- `dialog-not-stated` (no split proposed; confirm waits until the parts add up)
- `dialog-another-refund` (another refund still in progress), `dialog-dispute` (open dispute)
- `dialog-sending`, `dialog-conflict` (the payout changed; figures reload, nothing saved),
  `dialog-permission`, `dialog-network-error` (toast with Retry), `dialog-step-up` (Confirm it's you)
- `dialog-view-only`, `dialog-already-reviewed`
- `dialog-paid-owed-back`: a refund reviewed after the payout was paid.

Where staff are led from

- `overview`: the Refunds to review tile.
- `order-notice`, `order-notice-no-review`: the notice above Items, with and without the action.
