Verdict: FIX FIRST

# Review of PR #1689: Zoho catalogue master 4a, gallery print sales

Reviewed head `76e871b3` (2 commits) against `origin/main` `78286c25`. The PR branch was not changed.
Scope: design `docs/design/zoho-catalogue-master.md` section 8 row 4, the gallery print sale only
(behaviour in 2.3). Owners' answers applied: Sold only when paid in full (Reserved before); one owner
per field; systems always in sync.

## Summary

The core design is right, and most of the checklist holds:

- **Order:** a gallery sale is a shop order on a new `gallery` channel.
- **Allocation:** the print is allocated through checkout's own `lockArtworksForReservation` +
  `reserveEditionsForCheckoutOrder`. There is no second allocator, and the #1589 apportionment is
  untouched.
- **Payment:** payment goes through one extracted paid transition, `markOrderPaidInTransaction`,
  moved with no change in behaviour.
- **Zoho:** mirroring goes through the existing order mirror.

Six things must be fixed before merge:

- (1) a migration collision with #1688
- (2) a buyer-facing regression for clients who have a LAX account
- (3) a forms-rule bug in the dialog
- (4) gallery payments would be booked to the Stripe clearing account
- (5) no designed path for refunding a Sold gallery sale
- (6) the "two staff sell the last print" race is not tested

## Must fix

1. **Migration 0413 collides with open PR #1688.**
   - Both PRs add `0413_*.sql` and `0413_rollback.sql`, both add journal entry `idx 405`, and both
     use the same `when` of `1813924800000`.
   - Whichever PR merges second breaks `db:migrate`. Both rollbacks run
     `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813924800000`, so one rollback
     would also delete the other migration's journal row.
   - #1688 (3b) comes before 4a in the plan and was opened first, so this PR should become
     `0414_shop_gallery_sale` with `idx 406` and a new, later `when`. Rename the rollback, the
     `migration-0413-*` tests and the "0413" references in `shop-commerce.ts`, `migrate-roles.ts`
     and `docs/integrations/zoho.md`.
   - `origin/main` itself has nothing past 0412, so against main alone the number is fine.
   - Also note: `ALTER TYPE ... ADD VALUE 'gallery'` is safe only while no migration in the same
     `db:migrate` batch uses the label. Keep it that way when renumbering. The text comparison in
     the checks is correct.

2. **A Reserved gallery sale breaks the client's own Shop basket and order page.**
   - A client with a LAX account owns the gallery order (`identitySubjectId` = their subject).
     While the sale is Reserved the order is `pending_payment` with `checkoutExpiresAt = null`, and
     the buyer-facing reads present it as `shop` (`order-storefront-channel.ts`).
   - Result, from the code:
     - `apps/shop/src/app/basket/page.tsx:88-90,145,183`: the basket takes it as a "checkout in
       progress". It hides the Checkout button and shows "Resume payment".
       `resumeCheckoutOrder` then refuses with 409 "Checkout session expired"
       (`drizzle-checkout.repository.ts:531-534`). The client cannot buy anything online until
       staff record the payment or cancel.
     - `apps/shop/src/lib/account/shop-orders.vm.ts:613`: the order page says "The time to pay for
       this order has run out." for a print that is in fact reserved for them in the gallery.
   - Fix: let buyer reads know an order is a gallery sale (for example a flag beside the
     storefront channel). Exclude it from the basket's pending-checkout lookup and from "finish
     paying", and give the order page Reserved-in-gallery copy.
   - Add a shop test with a Reserved gallery order in the list.

3. **The error summary loses focus, breaking the forms rule.**
   - In "Record a sale made outside the shop" › gallery, choose "Yes, paid in full" and then
     "Card terminal" or "Bank transfer", and submit with errors. Focus goes to the reference input,
     not the error summary.
   - I checked this in a local preview of the real component at 1280 × 900. The summary was
     scrolled out of view (its top at −380 px) and `document.activeElement` was
     `…-reference` (`INPUT`). This happens on the first submit too.
   - Cause: `useForm` keeps `shouldFocusError: true`, and `paymentReference` is the only
     `register`ed field, so React Hook Form focuses it after `FormErrorSummary` takes focus. The
     Pay dialog in Orders (plain state) correctly focuses the summary.
   - Fix: `shouldFocusError: false` in `useGallerySaleForm`.
   - Add a component test asserting the summary has focus with the reference field shown.

4. **Gallery payments would be booked into the Stripe clearing account.**
   - Paying in full emits `shop.accounting.order_paid`. Its projection
     (`packages/accounting-domain/src/projection/shop.ts:345`) books the payment to Stripe clearing.
   - Card terminal, transfer and cash money never passes through Stripe. With Books live, finance
     would see unreconcilable clearing balances.
   - The PR body flags it, but nothing enforces it:
     `docs/runbooks/shop-v1-phase-gates.md` lets `SHOP_GALLERY_SALES_ENABLED` be switched on
     "after 4" with no condition.
   - Fix, either way:
     - hold or route gallery orders in the projection (for example a `gallery_payment_account`
       hold for a person) until finance answers; or
     - at minimum, add a runbook gate plus a startup assertion that refuses the flag while the
       Books shop projection is live, as `assertShopVatPolicyWhenPayoutsEnabled` does for VAT.

5. **No designed path to refund a Sold gallery sale.**
   - The existing refund action goes through `request-refund` to `submit-pending-refunds.runner.ts:119`.
     A gallery order has no `stripe_payment_intent_id`, so the refund ends `failed` ("Order missing
     stripe_payment_intent_id"), and staff must then know to use "mark settled outside".
   - The sale also keeps reading "Sold" with its payment summary (`gallerySaleStatus` ignores
     refunds). The cancel dialog says "Any deposit taken is refunded outside LAX Admin", yet
     deposits are not recorded anywhere, so finance has no reference to match them.
   - Fix:
     - Route refunds of `gallery` orders straight to the settled-outside path, asking for the
       method and terminal or transfer reference of the refund.
     - Show refunded or partially refunded state in the "Sold in" column and CSV.
     - Add an integration test: Sold gallery sale, refunded, then the print returned to stock by
       the existing return path, with the events checked.

6. **The race for the last print is not tested.**
   - From reading the code, the locking is right: a per-artwork advisory xact lock, the
     `FOR UPDATE SKIP LOCKED` pick, and `sellableEditionCondition`, all in the `shopUow`
     transaction of `idempotentAdminCommand`.
   - But `drizzle-gallery-sale.writer.integration.test.ts` calls the writer on the pool with no
     transaction, so `pg_advisory_xact_lock` is released at once and the race is never exercised.
   - Add a test through the container's `gallerySales.recordSale` (the UoW) that starts two sales
     of a one-print run in parallel. Expect one 200 and one 409, one reserved or sold edition, and
     exactly one `shop.order.paid`.
   - Paying twice and double-submit are covered: the same idempotency key replays, and a second pay
     returns 409 under `FOR UPDATE`. Keep those.

## Should fix (can follow, but say so on the PR)

7. **A walk-in sale can be Reserved with no client.** The print is then held with no end date:
   the sweep never touches it, and the 90-day `reserved_until` does not free it while the order is
   unpaid. It is held for "Gallery customer", with nobody to chase. Require a client (or at least a
   name and contact) when "Not yet" is chosen, and show how long each Reserved sale has been held
   in Orders.
8. **The price is typed freely, with no default.** VAT and the invoice follow whatever is typed.
   Design 2.3 says the price defaults to Base_Price (frames come later). Prefill the listing price
   from the picked print and say when the typed amount differs. This is cheap now and prevents
   typos that cannot be undone on an issued invoice.
9. **The physical print may differ from the allocated one.** The next sellable number is
   allocated, as requested ("existing allocation path"), but the print taken off the gallery wall
   may carry another number. The dialog says so and the toast names the number. Keep the follow-up
   for staff to choose a print already in gallery stock high on the list.
10. **An admin error has the webhook's type.** `markOrderPaidInTransaction` throws
    `ShopPaymentWebhookError("edition_state_invalid")`. Called from an admin route, that is a
    webhook error type and most likely a bare 500 for staff. Have the shared transition throw a
    domain or `ShopApiError` conflict, and let the webhook map it.
11. **DRY.**
    - `checkGalleryPaymentFields` (`gallery-sale.vm.ts`) re-implements shop-domain's
      `checkGalleryPayment` and differs only in wording. Map the domain's problem codes to staff
      words instead.
    - The worker redefines `GALLERY_ORDER_SUBJECT_PREFIX`. If the worker cannot import
      shop-domain, add a contract test that both constants are equal.
12. **Zoho while a sale is Reserved.** Only payment mirrors. A gallery reservation can last weeks,
    unlike a checkout hold. Confirm with the owners that Zoho's `LAX_Stock_Available` showing the
    Reserved print as available meets "systems always in sync", or mirror the reservation.

## Verified

- **Channel and table:**
  - `gallery` was added with `ADD VALUE IF NOT EXISTS`, and the label is not used in the
    migration.
  - Text checks keep it off `shop_artwork` and `shop_original_sale`; they are added `NOT VALID`,
    then validated (both `convalidated = t`).
  - `shop_gallery_sale` holds the method, reference (1 to 120 characters), optional client,
    paid/cancelled timestamps, and the paid-has-method and paid-xor-cancelled checks.
- **Grants (probed after `db:migrate` and `db:roles` on Postgres 16):** `shop_app` has
  `SELECT,INSERT,UPDATE` only; `worker_app`, `api_app` and `auth_app` have nothing. This matches
  the deny lists and `shop-app-role.contract.test.ts`.
- **Rollback:**
  - It ran on an empty table, then a second time (idempotent; `DELETE 0`).
  - `db:migrate` and `db:roles` afterwards restored the table and its grants.
  - It refuses while rows exist (covered by the integration test).
  - The enum label is kept, as 0245 does. Comments are clear.
- **Invoice and VAT:** they come from the online line VAT (`computeLineVat`) and from the invoice
  number issued at `paid_at`. Collection only, so there is no delivery VAT.
- **Events and CRM:** `shop.order.paid`, `shop.edition.sold` and `shop.accounting.order_paid` are
  written once, in the transaction. Reserved emits none. A gallery subject skips the CRM deal; a
  client with an account gets one.
- **Zoho mirror:** dry-run only (`gallery-order-mirror.integration.test.ts` as `worker_app`). No
  Zoho org was called here.
- **Sales list:** the "Sold in" channel and "Gallery payment" filters, reference search and CSV
  columns are there. Reserved gallery sales are never shown as "held out of the sweep".
- **Feature flag:** `SHOP_GALLERY_SALES_ENABLED` is off by default. The routes return 404 while it
  is off and need `order.write` plus an idempotency key.
- **Money and dates:** money is integer pence (`MoneyInput`, `unitPricePence` checked as a positive
  integer). No hand-rolled dates or `toLocale*` calls in the diff; `lint:datetime` passes.
- **Staff UI:** only staff-ui kit components are used (`StaffFormDialog`, `Field`, `ChoiceFieldset`,
  `StaffRadioGroup`, `TextInput`, `FormErrorSummary`). Inline errors and the summary are present,
  apart from finding 3.
- **Screenshots:** I rendered the real record and pay dialogs on a throwaway local preview page
  (not committed) in light and dark at 1280 and 375 px, empty and with errors.
  - 16 shots, with 0 px horizontal overflow in each.
  - The dialog is 343 px wide at 375.
  - Both themes are legible.
  - The only defect is the focus issue in finding 3.
- **Tests: Playwright.** `e2e/gallery-sales.spec.ts` covers a walk-in with no client and a client
  that is Reserved then paid, plus axe in both themes and the 375 px fit. Neither the author nor I
  could run it, since there is no OIDC/identity stack here. CI's LAX Admin gate must be green
  before merge.

## Commands run (Postgres 16, least-privilege roles, `--maxWorkers=2`)

| Check | Result |
| --- | --- |
| shop-domain vitest | 1404/1404 passed |
| shop-contracts vitest | 131/131 passed |
| db: migration-0413 (unit + integration), 0412 journal, shop-app-role contract, migrate-roles | 110/110 passed |
| shop-admin vitest | 2098/2098 passed |
| shop-api vitest (with DB integration) | 3807/3810 passed on the full run; the 3 failures (`framing.integration.test.ts`) came from data left by an earlier interrupted run and pass on a fresh DB, together with `src/infrastructure/gallery` and the gallery-sale routes (19/19) |
| worker `src/integrations` + `src/finance/accounting` | all pass except `crm-deal-naming-reader.integration.test.ts`. It fails on its own seed (`shop_order_line_target_xor`); the file and its reader are unchanged by the PR, and the PR reports the same failure on main. `gallery-order-mirror` 3/3 and `crm-event-mappers` 41/41 pass |
| `tsc --noEmit` | clean: db, shop-domain, shop-contracts, shop-api, shop-admin, worker |
| `turbo build` shop-api, shop-admin, worker | 37/37 tasks |
| Biome on the changed files | clean |
| Repo lints | all pass: ui-guardrails, client-boundary, admin-capability-drift, layers, lib-admin-boundaries, staff-legacy-shell, datetime, staff-route-composition, staff-list-template, z-schema-transform, client-copy, brand-name, legal-names, compositor, test-mocks, deps |

## SOLID / clean code

- **Good:**
  - Extracting the paid transition is the right single responsibility. Both payment sources now
    share one path.
  - The port (`GallerySaleWriter`) is narrow.
  - The domain rules live in shop-domain.
  - `orderStorefrontChannelSql` keeps the new label out of buyer reads.
- **Weak:** finding 10 (a webhook error type thrown by shared code), finding 11 (a duplicated rule
  and constant), and the writer is about 320 lines mixing validation, client lookup, ordering and
  auditing. Splitting `recordSale` into "resolve buyer" and "place order" helpers would make
  finding 6's test easier to write.
