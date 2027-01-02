# Shop Stripe setup (test and production)

## Account model

**Target end state:** a [Stripe Organization](https://stripe.com/docs/connect/account-management) with
separate **Bid** and **Shop** accounts so keys, webhooks, and reporting stay product-owned.

**Test phase (current):** Shop and lax.art run on the dedicated **London Art Test** sandbox
(`acct_1UPkKJ3K388lobXL`) with `STRIPE_SHOP_CONNECT_PLATFORM_KEY=lax_art`. Bid stays on the
**London Auction Xchange LTD** sandbox; its `STRIPE_*` secrets and webhooks are untouched. London
Art Test stands in for LAX Art account 2 until the business creates it under the organization.

| Item | Value |
| --- | --- |
| Checkout webhook | `https://test-shop.lax.bid/webhooks/stripe` |
| Connect webhook | `https://test-shop.lax.bid/webhooks/stripe/connect` (`account.updated`) |
| GitHub `test` secrets | `STRIPE_SHOP_SECRET_KEY`, `STRIPE_SHOP_PUBLISHABLE_KEY`, `STRIPE_SHOP_WEBHOOK_SECRET`, `STRIPE_SHOP_CONNECT_WEBHOOK_SECRET` |
| GitHub `test` variable | `STRIPE_SHOP_CONNECT_PLATFORM_KEY=lax_art` |

Connect rows created while Shop shared Bid's sandbox stay keyed `bid_sandbox` and are never reused;
payees onboard again on London Art Test. Moving to the real LAX Art account repeats the same
rotation — new keys, both webhook secrets, fresh payee onboarding — per
[lax-art-production-launch.md](./lax-art-production-launch.md).

Shop checkout metadata must remain Shop-scoped (`metadata.app = "shop"`). Shop ignores money events
whose PaymentIntent it does not own, so a shared account never mutates Bid state.

## Test environment

### 1. Stripe Dashboard (test mode)

1. Create a **restricted key** with **Checkout Sessions: Write** and **Refunds: Write** (Phase 2+). Add **Disputes: Read** for chargeback handling, and Connect account write access for payee onboarding.
2. Create a webhook endpoint:
   - URL: `https://test-shop.lax.bid/webhooks/stripe`
   - Events:
     - `checkout.session.completed`
     - `checkout.session.async_payment_succeeded`
     - `checkout.session.async_payment_failed`
     - `checkout.session.expired`
     - `charge.refunded`
     - `refund.updated`
     - `charge.dispute.created`
     - `charge.dispute.updated`
     - `charge.dispute.closed`
3. **Shared Stripe account:** Shop ignores money events unless the PaymentIntent is owned by Shop (`metadata.app = "shop"` on the PI, or a matching `shop_order.stripe_payment_intent_id`). Bid-shaped events must return **200** without mutation. Bid does the same in return: a dispute that matches no Bid payment, on a PaymentIntent tagged `shop` or `shop_original`, opens no Bid dispute case and sends no alert.
3. Copy `sk_test_…` and `whsec_…`. Do not change Bid’s existing webhook endpoints.

### 2. GitHub environment secrets (`test`)

Set with `gh secret set <NAME> --env test --repo LAX-UK/monorepo` (pipe the value on stdin; never pass it as an argument):

- `STRIPE_SHOP_SECRET_KEY` — restricted Shop key
- `STRIPE_SHOP_PUBLISHABLE_KEY` — same account's `pk_test_…` (Connect embedded onboarding)
- `STRIPE_SHOP_WEBHOOK_SECRET` — checkout endpoint signing secret
- `STRIPE_SHOP_CONNECT_WEBHOOK_SECRET` — Connect endpoint signing secret

and the `test` variable `STRIPE_SHOP_CONNECT_PLATFORM_KEY` (`lax_art` or `bid_sandbox`). Terraform apply workflows pass them as `TF_VAR_stripe_shop_*` into `auction-infra` for the `shop-api` component; an empty `STRIPE_SHOP_PUBLISHABLE_KEY` falls back to Bid's `STRIPE_PUBLISHABLE_KEY`.

### 3. Infra apply order

Apply `auction-infra` **after** GitHub secrets exist. `shop-api` runs with `NODE_ENV=production` and exits at boot if Stripe secrets are missing.

The test app exposes `POST /webhooks/stripe` on the shop host via ingress (`/webhooks` → `shop-api`, `preserve_path_prefix = true`). Catalogue and commerce traffic remain on internal `http://shop-api:3011`.

### 4. Verification

```bash
curl -sS -o /dev/null -w "%{http_code}\n" -X POST https://test-shop.lax.bid/webhooks/stripe
```

Expect **400** (`Webhook not configured` or `Invalid signature`), never **404**.

Use Stripe CLI or Dashboard “Send test webhook” for `checkout.session.completed`, then complete a test-card purchase and confirm the order moves to `paid` with editions `sold`.

## Production before the storefront launch

- In production shop-api refuses to start without `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` unless `SHOP_REQUIRE_STRIPE=false`. Terraform sets it from `storefronts_public`, so while Shop and lax.art are private shop-api starts without the keys, logs that checkout, refunds and Connect payouts are disabled, and answers checkout with 503. Payouts, Connect transfers and originals call Stripe directly, so with any of `SHOP_PAYOUTS_ENABLED`, `SHOP_CONNECT_TRANSFERS_ENABLED` or `SHOP_ORIGINALS_ENABLED` on, shop-api still refuses to start without the keys, and the prod apply workflow refuses to run.

## Express checkout (Apple Pay, Google Pay, Link)

GAP-49 (decision pack 2026-11-17, option B). Off by default: `SHOP_EXPRESS_CHECKOUT=true` on shop-api and on the Shop turns it on. It needs Stripe, so shop-api refuses to start with it on and no keys. The Shop's wallet row (basket and Details) also needs `SHOP_STRIPE_PUBLISHABLE_KEY` (the `pk_test_`/`pk_live_` key of the same Stripe account) on the Shop; without a valid key the row stays hidden.

- **Same Checkout Sessions API, Elements mode.** `POST /v1/orders/express-checkout` (or `/v1/guest-checkout/express-checkout` from the storefront) opens a session with `ui_mode: "custom"` for the basket: two rates, "Insured UK delivery" and "Collect from our London gallery" (0), shipping to GB only, shipping details set only by the server. Nothing is ordered or held yet.
- **Address change.** `.../express-checkout/shipping-address` answers the sheet's address change: a UK address gets both rates, anything else is refused (international delivery stays on the Details form).
- **Confirm.** `.../express-checkout/confirm` makes the order and holds its prints, through the same order writer as Details (idempotency key `express:<session id>`), then writes the order id and reference into the session's metadata, sets the chosen rate as the only rate and the wallet's address as the session's shipping details, and checks the session total equals the order total. Each bind's Stripe idempotency key carries the session's bind revision (`metadata.bindRevision`, one more on every bind), so going back to an earlier rate or address is a new request, not a replay of Stripe's cached answer. After the update the Shop reads the session back and checks its total, its one rate and its shipping details against the order. If any differs, the order is cancelled, its prints are released, the session is expired and the shopper is told they have not been charged; shop-api logs `shop_express_bind_mismatch` with the order id, session id and reason (`release_failed` if ending it failed too, which needs a look in Stripe). A print sold meanwhile fails the confirm with "This print has just sold out". Because only the server can set shipping details, the session cannot be paid before this step.
- **Webhook unchanged.** `checkout.session.completed` and `checkout.session.expired` settle and expire express orders exactly as hosted ones (`metadata.orderId`). A session the shopper never confirmed carries no order id and is ignored.
- **Shop wallet row.** Basket: under "Checkout", headed "Or pay with". Details: first, "Express checkout", then "Or continue below" before the form; hidden on the international and quote paths. The row reserves the buttons' height and loads its code and Stripe.js (`https://js.stripe.com/basil/stripe.js`) only when it nears the screen. No wallet on the device: the row is not shown. Session or Stripe.js failure: one line, "Express checkout is unavailable right now. You can still check out as usual." Confirm goes through `.../confirm` inside Stripe's `runServerUpdate`, then `checkout.confirm`; success opens `/checkout/confirmation?orderId=…`. A declined payment cancels the order so its print is released. Sold out: "This print has just sold out" and the page reloads.
- **Browser gate.** `pnpm --filter @auction/shop test:e2e:express-checkout` runs the row in `next dev` against a stand-in Shop Identity with Stripe.js replaced in the browser (no keys). `EXPRESS_CHECKOUT_SCREENSHOTS=1` rewrites `docs/design/screenshots/gap-49`. Set `PLAYWRIGHT_CHROMIUM_PATH` to use a preinstalled Chromium.
- **Domains.** Each Shop host must be registered as a payment method domain (Dashboard, Settings, Payment method domains) before wallets show; `test-shop.lax.bid` is registered on the Bid sandbox account.

## Express checkout flag

- `SHOP_EXPRESS_CHECKOUT` (`true` or `false`, default `false`) turns on the wallet row on the basket and Details and allows Stripe.js and Link in those two pages' Content-Security-Policy (sources per <https://docs.stripe.com/security/guide#content-security-policy>). An invalid value (anything but `true` or `false`) fails closed for every Shop page: `loadShopEnv` throws in the middleware, so all pages error until the value is fixed.

## Local development

- `SHOP_FAKE_CHECKOUT_ENABLED=true` with no Stripe keys enables the fake checkout path (local only).
- For real webhooks locally: `stripe listen --forward-to localhost:3011/webhooks/stripe` and set `STRIPE_WEBHOOK_SECRET` to the CLI signing secret.

## Production

Mirror the same pattern on `shop.lax.art` when Shop ships to production: prod restricted live key, prod webhook endpoint, prod GitHub secrets, and matching Terraform variables on `terraform/ephemeral/prod` (not yet wired in this slice).
