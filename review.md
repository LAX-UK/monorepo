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

## Fixes after review

Fixed on `feat/zoho-catalogue-4a-gallery-sale`. #1688 merged while this was in progress, so
`origin/main` was merged in (not rebased): 0413 is #1688's `0413_zoho_catalogue_flip` (idx 405),
and 0414 is this PR's `0414_shop_gallery_sale` (idx 406, `when` 1814011200000). Postgres 16, fresh
database, least-privilege roles, `--maxWorkers=2`.

### Must fix

1. **Migration collision with #1688.** Renamed to `0414_shop_gallery_sale.sql` / `0414_rollback.sql`,
   journal idx 406 with a later `when`; the rollback deletes only `created_at = 1814011200000`. The
   tests became `migration-0414-*`, and the "0413" references in `shop-commerce.ts`,
   `migrate-roles.ts`, `shop-app-role.contract.test.ts`, `migrate-roles.test.ts`, `checkout-hold.ts`,
   `order-storefront-channel.ts`, the worker mirror test and `docs/integrations/zoho.md` now say 0414.
   The `ADD VALUE 'gallery'` label is still unused in the migration.
   - Test: `migration-0414-shop-gallery-sale.test.ts` checks that the entry before is
     `0413_zoho_catalogue_flip`, idx 406 = 405 + 1, a later `when`, and that the rollback clears only
     its own row. `migration-journal.test.ts` passes.
   - Checked by hand on a fresh database: `db:migrate` gives journal ids 404 → 405 (0413) → 406
     (0414), and `db:roles` gives `shop_app` SELECT,INSERT,UPDATE on `shop_gallery_sale`, with
     nothing for worker/api/auth. Running `0414_rollback.sql` twice removes only 0414's row, keeps
     0413's row and `zoho_catalogue_hold`, and is idempotent. A later `db:migrate` + `db:roles`
     brings it back.
2. **A Reserved gallery sale broke the client's basket and order page.** Buyer reads now know an
   order is a gallery sale: `OrderRecord.soldInGallery` and `OrderSummary.soldInGallery` (optional,
   sent only when true).
   - In the Shop, the basket's pending-checkout lookup (`pendingOnlineCheckout`) and "finish
     paying" skip it.
   - The order page says "This print is reserved for you at the gallery. Pay the gallery to complete
     your purchase. Nothing is paid online.", with the status "Reserved for you", and the order is
     listed in the client's orders.
   - Tests:
     - `apps/shop/src/app/basket/page.gallery-reserved.test.tsx`: there is no "Resume payment" with
       a Reserved gallery order in the list, and a real online checkout beside it is still offered.
     - `shop-orders.vm.test.ts`: three cases.
     - `drizzle-gallery-sale.writer.integration.test.ts` (Postgres): the client's own
       `getOrder` presents `soldInGallery: true`.
3. **Error summary lost focus.** `shouldFocusError: false` in `useGallerySaleForm`.
   - Test: `record-gallery-sale-dialog.client.test.tsx`, "keeps focus on the error summary with
     the reference field shown". It submits twice and asserts that focus is in the summary, never on
     an INPUT. It fails with the flag set back to true.
   - Checked in the real component at 1280 and 375: `activeElement` is the summary, and the summary
     is in view.
4. **Gallery payments would be booked to Stripe clearing.** I held them in the projection rather
   than only gating the flag.
   - `ShopOrderPaidFacts.paidThrough` is `"gallery"` for a gallery order. The worker reads
     `shop_order.sales_channel`, a new column grant in `WORKER_SHOP_INVOICE_READ_COLUMNS`; the
     address is still denied.
   - `shopDocuments`, which every Shop document goes through (order, refunds, release), refuses a
     gallery sale with `line_awaiting_accountant` and the message "paid in the gallery, not through
     Stripe: waiting for finance to name the account that takes gallery payments". Nothing of a
     gallery sale reaches the books, and nothing is booked to clearing, until finance answers.
   - Runbook gate: the `SHOP_GALLERY_SALES_ENABLED` row in `shop-v1-phase-gates.md`.
   - Tests:
     - `shop.test.ts`: held; a checkout order is unchanged.
     - `shop-refunds.test.ts`: a gallery refund is held.
     - `gallery-order-mirror.integration.test.ts` reads the paid gallery sale as `worker_app`
       through `DrizzleShopAccountingFactsReader` and gets `paidThrough: "gallery"` and the refusal.
     - `migrate-roles.test.ts` checks the column.
5. **No path to refund a Sold gallery sale.**
   - `POST /admin/v1/refunds` and `/cancellations` take
     `galleryRefund: { method, reference }`. It is required for a gallery order and refused for any
     other, with the same rules as the gallery payment (`checkGalleryPayment`).
   - The refund is recorded as settled outside LAX at once, through `settleRefundOutsideLax`, which
     was extracted from "mark settled outside" and is shared with it: refund status, payouts and
     `shop.refund.completed`. It is never sent to Stripe.
   - LAX Admin: the Refund dialog and "Cancel after possession…" on a gallery order ask "How did the
     gallery refund the buyer?" and the reference, using kit components with a summary and inline
     errors. The order detail now carries `salesChannel`.
   - The Orders "Sold in" cell and the CSV ("Gallery sale" column) show Refunded or Partly refunded.
   - Tests:
     - `gallery-sale-refund.integration.test.ts` (Postgres, `shop_app`, events `enforce`):
       - A Sold walk-in sale: a refund with no method gives 400, and so does a blank terminal
         reference.
       - A partial card-terminal refund is `succeeded`, with `settledOutsideReference` RF-0007, the
         order `partially_refunded`, and `shop.refund.requested` + `shop.refund.completed`.
       - A collected sale cancelled with a cash refund: the refund is succeeded ("Cash"), the order
         `refunded`, and `shop.cancellation.requested` is written. The return then goes in transit
         and is received back on sale: the edition is `authorised` and `shop.edition.released` is
         written once.
     - `refund-dialog-gallery.component.test.tsx` (8) and `order-line-menu-gallery.component.test.tsx`
       (5).
     - `gallery-sale.vm.test.ts` (Sold in / standing).
6. **The race for the last print was not tested.** `gallerySales` is now built by
   `createGallerySaleCommands`, which the container uses, so the test drives the production wiring:
   UoW + admin idempotency.
   - Test: `gallery-sale-race.integration.test.ts`. It starts two paid walk-in sales of a one-print
     run in parallel: one succeeds and one gets 409; there is one order (paid), one sold edition,
     none reserved, and exactly one `shop.order.paid`. Replaying the winner's key returns its answer
     and sells nothing more. It passed 4 times out of 4.

### Should fix

7. **Walk-in Reserved with no client.**
   - A sale that is not paid in full now needs a client. The rule is shop-domain's
     `galleryReservationNeedsClient`; the API answers 400, and the form shows an inline error and a
     summary entry, with the Client field no longer optional once "Not yet" is chosen.
   - Orders shows how long each Reserved sale has held its print ("Reserved 12 days", in London
     days via `@auction/datetime`).
   - Tests:
     - `gallery-sale.test.ts`.
     - `gallery-sale.vm.test.ts`.
     - Dialog test "asks for the client of a sale not paid in full".
     - Postgres: "a walk-in sale not paid in full is refused", with no order written.
     - "Reserved N days" cases.
8. **Price typed freely.** The artwork lookup returns `printPricePence` (Base_Price). Picking the
   print prefills the amount unless staff already typed one, and the field says "Listing price
   £450.00." or "Differs from the listing price of £450.00. Check it: the invoice and VAT follow this
   amount."
   - Tests:
     - `lookup-options.vm.test.ts`.
     - `galleryPriceDescription`.
     - The dialog prefill test.
     - Postgres: `searchArtworks` returns 45000.
9. **Physical print vs allocated print.** No code change. The follow-up to choose a print already in
   gallery stock is now first in the PR's gallery follow-ups.
10. **Webhook error type in an admin path.** `markOrderPaidInTransaction` throws a neutral
    `PaidTransitionRefused`. The Stripe webhook maps it to
    `ShopPaymentWebhookError("edition_state_invalid", non-retryable)` as before, and the gallery
    writer maps it to a 409 `ShopApiError` that staff can read.
    - Test: `gallery-sale-race.integration.test.ts`, "answers a refused paid transition with a 409
      and rolls the payment back". The order stays `pending_payment` with no `paid_at`.
11. **DRY.**
    - `checkGalleryPaymentFields` now runs shop-domain's `checkGalleryPayment` and only words its
      problem codes. Test: "words each of the domain's problems".
    - The worker's `GALLERY_ORDER_SUBJECT_PREFIX` is pinned by
      `gallery-subject-prefix.contract.test.ts` to shop-domain's `GALLERY_SUBJECT_PREFIX`. The worker
      does not depend on shop-domain.
12. **Zoho while Reserved.** No code in main or this PR writes `LAX_Stock_Available` yet; it comes
    with the catalogue sync (#1688 / 3c). The design defines it as "authorised, unsold, unreserved",
    and the Reserved gallery print is `reserved` in LAX. `docs/integrations/zoho.md` now says the
    writer must count a Reserved gallery print as not available. Payment and cancel mirror through
    `shop.order.paid` and `shop.edition.released`. **Not done here:** mirroring the reservation itself
    when it happens. That belongs with 3c's stock writer.

### Runs after the fixes

| Check | Result |
| --- | --- |
| shop-api, full suite with Postgres (before the merge) | 3816/3816 passed |
| shop-admin, full suite | 2120/2120 passed |
| apps/shop, full suite | 828/828 passed |
| shop-domain | 1405/1405 passed |
| accounting-domain | 484/484 passed |
| worker `src/integrations` + `src/finance/accounting` | 1524 passed, 1 skipped; the only failure is the known `crm-deal-naming-reader.integration.test.ts` seed failure on main (file untouched) |
| db: roles, 0412, 0413, 0414 (unit + integration), journal, shop-app and worker-app role contracts (after the merge) | 178/178 passed |
| `tsc` (turbo typecheck) shop-api, shop-admin, worker, shop and their deps | clean |
| `turbo build` shop-api, shop-admin, worker, shop | 40/40 tasks |
| Biome on all changed files; repo lints (ui-guardrails, client-boundary, admin-capability-drift, layers, lib-admin-boundaries, staff-legacy-shell, datetime, staff-route-composition, staff-list-template, z-schema-transform, client-copy, brand-name, legal-names, compositor, test-mocks, deps, e2e-portfolio, e2e-tags) | all pass |

**Screenshots.** I took them on a throwaway local preview page of the real components (not
committed): the record dialog (empty, with errors, card terminal with errors, Reserved with no
client), Record full payment with errors, and the gallery Refund dialog (empty, card terminal with
errors). That is 28 shots in light and dark at 1280 and 375. Every one has 0 px horizontal
overflow; the dialog is 343 px wide at 375 (440 px and 560 px at 1280), focus is on the summary
after a failed submit, and both themes are legible.

**Concurrent pushes.** While this was in progress, another run pushed its own fixes for findings 1,
2 and 3 to the PR branch: the same 0414 journal entry, `shouldFocusError: false`, and a
`soldInGallery` buyer flag. These were merged in (no rebase, no force push) and de-duplicated: one
`shouldFocusError`, one `soldInGallery` field in the contract, record, repository and presenter,
and one basket test (theirs, `page-gallery-reserved.test.tsx`, which passes against this
implementation). Both focus tests are kept. After the merges: shop-api gallery and presenters
39/39, shop basket and account 64/64, shop-admin sales 26/26, db 0414 + journal + roles 85/85, and
typecheck clean.

**Not run:** the Playwright spec, which needs the CI identity stack. No Zoho org and no Books org
were called.

## Final recheck (head 9524d44a)
Verdict: FIX FIRST

Rechecked PR head `9524d44a` (base `origin/main` `3b8aa2a9`, which the head already contains). The PR
branch was not changed. Postgres 16 on a fresh database, least-privilege roles, `--maxWorkers=2`. No
Zoho or Books org was called.

### One blocker: CI's LAX Admin browser gate fails on the PR's own e2e spec

- `browser-gates` (run 45345749811, job 138280041664) fails, on the first try and on the retry, in
  `apps/shop-admin/e2e/gallery-sales.spec.ts:159`, "reserves a print for a client, then records the
  full payment from Orders". 118 other tests pass.
- Cause: the fix for finding 7 added the "Reserved today" / "Reserved N days" line to the Orders
  "Sold in" cell, so `row.getByText("Reserved")` now matches two elements (`Reserved` and
  `Reserved today`) and Playwright's strict mode fails it. The product is right; the spec is stale.
- Fix: `row.getByText("Reserved", { exact: true })` at line 159 (and optionally assert
  `row.getByText("Reserved today")` too, which covers finding 7 end to end). Then the gate must go
  green. Every other check on this head passes, including `ci-result`.

### Blocking items from the review, on this head

| Item | Status | Evidence |
| --- | --- | --- |
| 1. Migration is 0414, after main's 0413 | Fixed | Journal: idx 405 `0413_zoho_catalogue_flip` (`when` 1813924800000), idx 406 `0414_shop_gallery_sale` (`when` 1814011200000, later). Files `0414_shop_gallery_sale.sql` / `0414_rollback.sql`; the rollback deletes only `created_at = 1814011200000`. Head contains `origin/main`. |
| 2. Reserved gallery order vs the client's own Shop | Fixed | `soldInGallery` is set from `shop_order.sales_channel` in the order record and sent on `OrderSummary`. `pendingOnlineCheckout` (basket) and `isOpenUnpaid` (finish paying) skip it, so no "Resume payment" and the Checkout button stays. The order page reads "This print is reserved for you at the gallery…", status "Reserved for you"; "The time to pay for this order has run out." is only reached for a non-gallery order. Server side, `resumeCheckoutOrder` still refuses an order with no hold (409). Tests: `page-gallery-reserved.test.tsx`, `shop-orders.vm.test.ts`. |
| 3. Error summary takes focus | Fixed | `shouldFocusError: false` in `useGallerySaleForm`. Checked in the real dialog (below): after a failed submit, `document.activeElement` is the summary ("There is a problem…", top 123 px, in view) in all 8 error shots, for card terminal and for Reserved. |
| 4. Books / Stripe clearing | Fixed | Gallery orders and refunds are held (`line_awaiting_accountant`); worker gets a column read of `shop_order.sales_channel` only. Probe below. |
| 5. Refund path | Fixed | `galleryRefund` required for gallery orders and settled outside LAX via the shared `settleRefundOutsideLax`; `gallery-sale-refund.integration.test.ts` passes. |
| 6. Race for the last print | Fixed | `gallery-sale-race.integration.test.ts` through `createGallerySaleCommands` (UoW + idempotency) passes: one sale, one 409, one sold edition, exactly one `shop.order.paid`. |
| Sold only when fully paid | Holds | `gallerySaleStatus` is `sold` only with `paidInFullAt`; otherwise `reserved`/`cancelled`. `paidInFullAt` is written only after `markOrderPaidInTransaction` succeeds, in the same transaction. A Reserved sale is required to have a client. |
| Edition allocation via the existing path | Holds | The writer calls checkout's `lockArtworksForReservation` + `reserveEditionsForCheckoutOrder`; no second allocator. |
| `shop.order.paid` once | Holds | Emitted only inside `markOrderPaidInTransaction` (shared with the Stripe webhook); a second pay is refused under `FOR UPDATE` ("already paid in full"), and the race test asserts exactly one event. |

### Probes (`db:migrate` + `db:roles` on a fresh database)

- `drizzle.__drizzle_migrations`: 404 → 405 (`1813924800000`) → 406 (`1814011200000`).
- `shop_gallery_sale`: `shop_app` has `INSERT,SELECT,UPDATE` (no DELETE); `worker_app`, `api_app`,
  `auth_app` have no SELECT or INSERT.
- `shop_order.sales_channel`: `worker_app` SELECT on the column. `worker_app` still cannot read the
  delivery columns (`delivery_line1/2`, `delivery_city`, `delivery_postcode`, `delivery_country`,
  `delivery_phone`).
- `shop_sales_channel` = `{shop,art,gallery}`. Checks `shop_artwork_sales_channel_not_gallery`,
  `shop_original_sale_sales_channel_not_gallery` and the three `shop_gallery_sale` checks are all
  validated.
- `0414_rollback.sql` run twice: `DELETE 1` then `DELETE 0`; max journal id back to 405 (0413 kept).
  `db:migrate` + `db:roles` afterwards restore the table and `shop_app` UPDATE.

### Screenshots

Real `RecordThirdPartySaleDialog` (gallery on) on a throwaway local preview page in LAX Admin (not
committed, removed afterwards), light and dark at 1280 and 375 px: empty, card terminal with errors,
and Reserved with no client. 12 shots. 0 px horizontal overflow in every one; the dialog is 343 px
wide at 375 and 440 px at 1280; focus on the error summary after each failed submit; both themes
legible. The Reserved case shows the new "Choose the client the print is reserved for" error.

### Commands run on this head

| Check | Result |
| --- | --- |
| db: 0412, 0413, 0414 (unit + integration), journal, migrate-roles, shop-app and worker-app role contracts | 178/178 |
| shop-domain | 1405/1405 |
| accounting-domain | 484/484 |
| apps/shop, full suite | 833/833 |
| shop-admin, full suite | 2121/2121 |
| shop-api, full suite with Postgres | 3837 passed, 2 skipped across 356 files; one file (`shop-accounting-order-paid.integration.test.ts`) failed in setup with `tuple concurrently updated` because I ran `db:roles` on a second database at the same moment (roles are cluster-wide). Re-run on its own: 2/2 |
| worker `src/integrations/crm`, `src/integrations/zoho/fulfilment`, `src/finance/accounting` | 664 passed, 1 skipped; the only failure is the known `crm-deal-naming-reader.integration.test.ts` seed failure (file untouched by the PR) |
| `turbo typecheck` shop-api, shop-admin, worker, shop, db and deps | 41/41 |
| `turbo build` shop-api, shop-admin, worker, shop, db and deps | 40/40 |
| Biome on the 101 changed files | clean |
| Repo lints (ui-guardrails, client-boundary, admin-capability-drift, layers, lib-admin-boundaries, staff-legacy-shell, datetime, staff-route-composition, staff-list-template, z-schema-transform, client-copy, brand-name, legal-names, compositor, test-mocks, deps) | all pass |
| CI on `9524d44a` | everything green except `browser-gates` (above) |

Once line 159 of the spec is fixed and `browser-gates` is green, this is ready to ship. Nothing else
blocks.

## Fix after final recheck

Branch `feat/zoho-catalogue-4a-gallery-sale` is now at `38055dd7` (one commit on top of `9524d44a`; a normal push, no rebase). `origin/main` (`3b8aa2a9`) was already in the branch, so nothing needed merging. The migration stays `0414_shop_gallery_sale` after main's `0413_zoho_catalogue_flip`.

### What changed

`apps/shop-admin/e2e/gallery-sales.spec.ts`, in "reserves a print for a client, then records the full payment from Orders":

- `row.getByText("Reserved")` → `row.getByText("Reserved", { exact: true })`. It now matches only the status label, not the "Reserved today" line, so Playwright's strict mode is satisfied.
- Added `await expect(row.getByText("Reserved today")).toBeVisible();`. The sale is recorded in the same test, so `galleryReservedFor` shows "Reserved today". This covers finding 7 (how long a Reserved sale has held its print) end to end in Orders.

No product code changed.

### Evidence

| Check | Result |
| --- | --- |
| CI `browser-gates` on `38055dd7` (run 45357683105, job 138319720389) | **success**. It runs `test:e2e:a11y`, which includes `gallery-sales.spec.ts`, against the CI stack. |
| Every other check on `38055dd7` | success: `test`, `build`, `static-checks`, the shop-api and web vitest shards, the shop-v1 smokes, the role contracts, the docker images, `account-browser-gates` and `ci-result`. `art-browser-gates` was skipped by path filter. |
| `playwright test e2e/gallery-sales.spec.ts --list` (with `PLAYWRIGHT_E2E=1`) | 5 tests listed. The spec compiles and loads. |
| Local run of the spec | 5 skipped: there is no identity stack in this environment. CI's `browser-gates` above is the real run. |
| shop-admin vitest `src/server/domain` + `e2e-gates` (`--maxWorkers=2`) | 54 files, 725/725 |
| `tsc -p apps/shop-admin/tsconfig.json --noEmit` | clean |
| Typecheck of `apps/shop-admin/e2e/**`, in an ad-hoc config | No new errors. The count was the same before and after the change; every error was a missing node type in that ad-hoc config. |
| `biome check apps/shop-admin/e2e` | clean |
| `lint:e2e-tags`, `lint:e2e-portfolio` | ok |

With `browser-gates` green, the one blocker from the final recheck is resolved. Nothing else blocks #1689.

Note for #1693, which merges after this: once this PR is in, #1693 conflicts in `packages/db/drizzle/meta/_journal.json` and in shop-admin's `test:e2e:a11y` list. Moving its 0415 to `idx` 407 and listing both specs resolves it. The #1693 notes give the details, and a trial merge passed.
