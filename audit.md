# Audit: payments and staff admin permissions (LAX Bid and LAX Admin), before the production cutover

- **Target:** `origin/main` at `9cd61ee3`, audited 2026-11-24.
- **Method:** read-only. Code was traced by hand. Scratch repro tests were run locally and then deleted; nothing was committed apart from this file.
- **Excluded:** anything already in `review-notes-audit-auth-account:audit.md` or `review-notes-audit-bid-journey:audit.md`.
- **Scope:**
  - **(A) Money:** invoices, buyer premium, VAT, checkout, Stripe webhooks, refunds, disputes and the dispute alert, unapplied money, seller payouts and commission, bank transfer, and KYC/AML holds.
  - **(B) Staff admin permissions:** Bid API `/admin/*` and the routes beside it, Bid web admin server actions, LAX Admin (`apps/shop-admin` plus shop-api `/admin/v1`), the staff 2FA policy, step-up, audit, IDOR, the read-only role, and forbidden role combinations.

Severity:
- **P0:** blocks the launch, or bypasses a security control.
- **P1:** a real money-correctness or security bug.
- **P2:** hardening, or a minor issue.

## Summary

The staff permission layer is mostly sound:
- Every finance and platform route has a capability guard.
- The step-up registry gate matches the real routed path.
- Forbidden role combinations are enforced in both Bid and shop-api.
- shop-admin calls shop-api with the staff member's own token.
- The read-only role reaches only one mutating route (P1-1).

The money paths are weaker.

**One launch blocker (P0-1).** A seller organisation's owner, admin or finance member can mark their own buyer's unpaid invoice as paid, or refund it. These are the endpoints built for staff:
- `POST /payments/:id/capture`
- `POST /payments/:id/refund`

They accept seller-side organisation members. A capture with no money behind it is then picked up by the unattended weekly payout run, so LAX pays the seller money it never received. I reproduced this with a scratch route test and a service test.

**Also before launch:**
- Any Bid staff role, read-only included, can create a Stripe onboarding link for any seller's payout account (P1-1).
- Disputes on combined or unmatched charges send no staff email, and the seller is still paid (P1-2).
- Client services can reset 2FA on LAX Admin administrators, and can move their sign-in email (P1-3).
- In LAX: an open dispute stops blocking a payout once delivery is recorded (P1-4).
- In LAX: "Retry refund" leaves a refund that failed at Stripe stuck as pending forever (P1-5).
- In LAX: a catalogue editor can change who receives an artist's payouts (P1-6).
- Before Connect transfers are switched on, someone must decide the LAX payout deductions (P1-7).

| Severity | Count |
|---|---|
| P0 | 1 |
| P1 | 7 |
| P2 | 13 |

## Findings by severity

### P0

#### P0-1: Seller organisation members can mark their buyer's invoice paid (with no money) or refund it. The weekly payout then pays the seller

**Where**
- **Routes:** `apps/api/src/routes/payments.ts:257-285` (`POST /payments/:id/capture`) and `:287-327` (`POST /payments/:id/refund`). The guards are `requireAuth`, `requireContext`, `requireFinanceEntityWrite` and `requireStaffRefundStepUp`.
- **`requireFinanceEntityWrite`** (`apps/api/src/middleware/require-capability.ts:267-286`) lets anyone through whose acting organisation membership has `entity.finance.write`. Per `packages/domain/src/entity-capabilities.ts:43`, that is roles owner, admin and finance.
- **Step-up:** `createStaffOnlyStepUp` (`require-recent-staff-auth.ts:80-87`) lets non-staff straight through.
- **Capture service:** `markCapturedByAdmin` (`apps/api/src/services/payment/payment-admin-ops.ts:75-155`) allows a non-staff caller when `p.sellerLegalEntityId === actingLegalEntityId`.
  - When the row has no PaymentIntent, which is the case for an unpaid invoice, it calls `paymentCapture.capture({ via: "admin_manual", stripeChargeId: null })`.
  - It checks no amount, needs no proof that money arrived, and runs no settlement-compliance check. The staff release path does run that check.
- **Refund service:** `refundPayment` (`payment-refund-ops.ts:23-58`) has the same seller branch.
- **Payout:** `awaitingSettlement()` (`packages/persistence/src/repositories/drizzle-payout.repository.ts:155-172`) selects every `captured` payment with no sale payout line. The weekly repeat job (`apps/worker/src/workers/register-payout-workers.ts:92` → `runBulkSettlementWithTransfers`) then transfers hammer less commission to the seller's Connect account. No person reviews it.

**Failure, in plain words**
- A consignor organisation's owner opens an unpaid invoice for one of their lots and calls "capture".
- The invoice becomes paid, and the lot is released for collection.
- On Monday, LAX transfers the seller's proceeds, although the buyer never paid.
- With a cooperating buyer account, this takes cash directly from LAX.
- The refund route also lets a seller refund the buyer's whole charge from the platform account, including LAX's buyer's premium.

**Proof**
- **Route test:** a scratch test (`apps/api/src/routes`, using the same harness as `payments.routes.test.ts`) mounted the routes with role `client`, membership `owner` and no staff roles. Capture returned `200 {"ok":true}` and reached the service with `("u1","client",paymentId,entityId,[])`. Refund also returned `200`.
- **Service test:** calling `markCapturedByAdmin` with a `pending` payment that has no PaymentIntent called `capture` with `{"via":"admin_manual","stripeChargeId":null,"stripePaymentIntentId":null}`.
- **Existing tests** cover only staff callers.

**Fix**
- Require `finance.platform.write`, meaning platform staff, on both routes. Remove the `actingLegalEntityId` branch from `markCapturedByAdmin` and `refundPayment`.
- Run `settlementCompliance.evaluate` before any manual capture.
- Add route tests showing that a non-staff seller owner gets 403 on both endpoints.

### P1

#### P1-1: Any Bid staff role, read-only included, can create a Stripe onboarding link for any seller's payout account

**Where**
- **Routes:** `apps/api/src/routes/admin-stripe-connect.routes.ts:24-64`.
  - `POST /admin/legal-entities/:id/stripe-connect/onboarding-link` and `/sync` are guarded only by `requireLegalEntityBrowse` (`legal_entity.read`).
  - Every staff role holds `legal_entity.read`, including `read_only`, `saleroom_clerk` and `fulfilment` (`packages/types/src/role-policy/staff-capability-matrix.ts:47-99`).
- **Step-up:** neither route is in `dangerous-staff-actions.ts`, so there is none.
- **Audit:** the application service only passes the call through, so nothing is recorded.
- **Account type:** accounts use `requirement_collection: "application"` and `stripe_dashboard: none` (`packages/stripe-connect/src/connect-adapters.ts:14-20`). The link type is `account_onboarding` (`:62-67`).
- **Comparison:** the member-side route needs `entity.connect.manage`.

**Failure**
- A read-only staffer or saleroom clerk gets a hosted onboarding URL for any seller.
- The account is platform-controlled, so the link itself acts as the credential.
- The staffer can see the seller's KYC details, and can probably change the payout bank account. No record shows who did it.

**Proof**
- The missing guard, step-up and audit are confirmed by code trace.
- I have not checked in Stripe test mode whether the hosted flow lets someone edit an existing bank account.

**Fix**
- Require `payout.process` or `platform.admin.full`.
- Add both paths to the step-up registry, and audit with the actor.
- Prefer sending the link to the seller over returning it to staff.
- Nothing in `apps/web` calls the route, so removing it is also an option.

#### P1-2: Disputes that need allocation send staff no alert, and the seller is still paid

**Where**
- `apps/api/src/services/disputes/dispute-case-recorder.ts:168-172,231-258`. A dispute on a "Pay several" group charge, or on a charge that matches no invoice, only publishes `dispute_case.needs_allocation` and bumps a metric.
- Nothing in `apps/worker` consumes that event: a grep for `dispute_case` in `apps/worker/src` finds nothing. The registry (`packages/types/src/domain-event-catalog/registry.ts:172`) lists no notification consumer, and the metric has no alert rule in the repo.
- The staff "dispute opened" email (`apps/worker/src/projectors/notification-fanout/dispute-fanout.ts`) fires only on `payment.dispute_opened`. That event is published only after allocation.
- Until allocation there is no payout hold or line. So `awaitingSettlement` still pays the seller, and the lot transition guard sees no open dispute.

**Failure**
- A chargeback on a combined payment shows only as a count badge on the disputes page.
- Staff can miss Stripe's evidence deadline, which loses the dispute by default, while the sellers are paid out.

**Fix**
- Fan `dispute_case.needs_allocation` out to the staff ops recipients, with the due date and a link.
- Hold settlement for every candidate payment of an unallocated case that is not finished.
- Add a test that an unallocated dispute triggers an email.

#### P1-3: Client services can reset 2FA on LAX Admin staff, and move their sign-in email

**Where**
- **Target check:** `apps/api/src/services/admin/admin-two-factor-reset.service.ts:52-56` and `admin-staff-email-change.service.ts:104-108`. Both refuse a non-administrator actor only when `target.role === "staff"`.
- **How `role` is computed:** `coalesce(bid_user_profile.role,'client')` (`packages/persistence/src/repositories/admin-user-list-sql.ts:153`). Someone who holds only LAX Admin roles, including `shop_admin`, is therefore a Bid "client". Invitations with only shop grants set the target role to client (`invitation.service.ts:79-83`).
- **Route gates:** `USER_MODERATION_ACCESS` and `STAFF_EMAIL_CHANGE_ACCESS` both include `support.respond`, which is the `client_services` role (`packages/types/src/admin-access.ts:501-512`).
- **Identity side:** the reset is global, with no target check (`apps/auth/src/routes/internal-identity.routes.ts:417`).

**Failure:** a Bid client-services agent can remove a LAX Admin administrator's second factor and redirect where that administrator's sign-in email goes. That weakens a more privileged account in another product.

**Fix**
- Treat the target as staff when they hold any current LAX Admin role or Bid staff grant, and require an administrator in that case.
- Better: enforce the same rule in Identity, using staff grants.

#### P1-4 (LAX): An open dispute stops blocking the payout once delivery is recorded

**Where**
- Every new payout line starts out blocked with `blockedReason: "pending_possession"` (`apps/shop-api/src/infrastructure/drizzle-payment-event.processor.ts:1132-1144`).
- The dispute-opened branch sets `blockedReason: "dispute"` only where the reason is null or empty (`apps/shop-api/src/infrastructure/handlers/webhooks/stripe-dispute.handler.ts:138-148`).
- Recording possession sets `blockedReason: null` where it is `pending_possession` (`handlers/admin/record-possession.handler.ts:155-167`).
- Payout eligibility and the Connect transfer job check only `blockedReason`. They never look at `shop_dispute`.
- Refund settlement and cancellation also overwrite a `dispute` block with a different reason.

**Failure:** a buyer disputes before the print is delivered. When delivery is recorded and the cancellation period ends, the artist or collector is paid through Connect while the dispute is still open.

**Fix**
- Keep blocks as a set, or add a separate `disputed` flag.
- Alternatively, make eligibility and the transfer job refuse any line whose order has an `opened` dispute.
- Add a test: dispute opened, then possession recorded, then the payout must stay blocked.

#### P1-5 (LAX): "Retry refund" on a refund that Stripe failed later leaves it pending forever

**Where**
- **Failed webhook:** `refund.failed` sets the status to failed and keeps `stripeRefundId` (`handlers/webhooks/complete-refund.handler.ts:183-195`).
- **Retry:** sets the status back to `pending` but does not clear `stripeRefundId` (`handlers/admin/retry-refund.handler.ts:100-109`).
- **Submission job:** selects only rows with `stripeRefundId IS NULL` (`scheduler/submit-pending-refunds.runner.ts:74,88`).
- **Idempotency key:** the submission uses the refund row id as the Stripe idempotency key. Even if the id were cleared, Stripe would return the same failed refund within 24 hours.
- **Way out:** "Refund outside LAX" refuses refunds that are `pending`.

**Failure**
- Finance presses Retry, and step-up and the audit entry succeed.
- The refund is then never sent again, and it can be neither retried nor settled outside LAX.
- It still uses up the order's refundable balance. The buyer is never refunded.

**Fix**
- On retry, clear `stripeRefundId` and use a new idempotency key per attempt.
- Alternatively, refuse retry when a Stripe refund id exists, and send staff to "Refund outside LAX".
- Add a test for whichever path is chosen.

#### P1-6 (LAX): A catalogue editor can change who receives an artist's payouts (plausible)

**Where**
- Linking or unlinking an artist's sign-in needs only `catalogue.write`, with no recent sign-in (`apps/shop-api/.../routes/admin/v1/admin-artist-identity.routes.ts:43-56`).
- The Connect account for an artist's party is resolved through `shopArtist.identitySubjectId` (`drizzle-shop-payee-connect-account.repository.ts:35-60`).
- The newly linked person can onboard Connect, and transfers then go to that account (`run-connect-payout-transfers.handler.ts:52`).

**Failure**
- A non-finance role can re-link an artist to an identity of their choosing, and later payouts follow.
- The change is audited, but no `payout.*` holder approves it and no alert is raised.
- This breaks the separation of duties between money roles and other roles.

**Fix**
- Require step-up for re-linking.
- Hold payouts, or require a finance capability, whenever a party's payout destination changes after the first link.
- Notify the previous account holder.

#### P1-7 (LAX, needs a business decision): Shop payouts are the full VAT-inclusive price with no deductions

**Where**
- Both payout writers set `grossPence = netPence = unitPricePence` with `deductionsPence: 0`: `drizzle-payment-event.processor.ts:1135-1140` and `drizzle-print-swap.store.ts:83-86`.
- Unit prices include VAT (`packages/shop-domain/src/vat-policy.ts`).
- `docs/design/books-go-live-and-xero-removal.md` still lists commission and agent treatment as open questions.

**Failure:** with `SHOP_CONNECT_TRANSFERS_ENABLED` on, each artist or collector sale pays out the whole price, including the VAT LAX owes.

**Fix:** decide the treatment before switching transfers on, or compute deductions when the line is created.

### P2

#### P2-1: Read-only staff can requeue marketing events
- **Where:** `apps/api/src/routes/admin-marketing-events.ts:17-28`. `POST /admin/marketing-events/replay` and `GET /stats` have nothing beyond `requirePlatformShell`, so any platform staffer can reset up to 5000 outbox rows and resend them to ad platforms.
- **Fix:** guard both routes with `requirePlatformAdminFull`, and audit the replay.

#### P2-2: The private-sale money guard drops the idempotency middleware's own response, so a replay gets 500
- **Where:** `apps/api/src/routes/admin/private-sale-deals.routes.ts:218-224`. The callback `async () => { await guards.idempotent(...)(c, next); }` throws away the response when the middleware answers by itself: a missing key (400), a replay (200), work in progress (409) or a reused key (422). Hono then throws "Context is not finalized".
- **Effect:** a retry of `issue_invoice`, `refund` or `record_bank_transfer` after a first call that succeeded returns 500, which invites staff to retry with a new key. The handler does not run again, so nothing is duplicated.
- **Proof:** the finance-routes agent reproduced it with the same composition on the repo's Hono. The route test stubs `idempotent` as a plain `next()`.
- **Fix:** `return guards.requireStepUp(c, () => guards.idempotent(...)(c, next))`, and add a test that uses the real middleware.

#### P2-3: Private-sale fee, commission and VAT changes need no step-up
- **Where:** `PATCH /admin/private-sales/:ref` (`private-sale-deals.routes.ts:134-147`) has only the read guard plus a service ability check. It accepts `buyerFeeBps`, `sellerCommissionBps` and `vatTreatment`, which are not in the registry.
- **Also:** the terms-changed event is published after the write, outside a transaction (`deal-command.service.ts:94-95`).
- **Fix:** require step-up when any finance term is present, and publish the event in the same transaction.

#### P2-4: Other money actions with no step-up, or missing from the registry
- **Storage charge extension:** `POST /admin/collections/:venueId/storage/lots/:lotId/extension` (`collection-storage.routes.ts:112-113`) needs no recent sign-in, unlike the waiver beside it.
- **Xero integration:** `POST /admin/integrations/xero/oauth/complete` and `/disconnect` need only `finance.read` and no step-up. Disconnect records no actor. Whoever completes the connection chooses where the books go.
- **Accounting queue:** `POST /admin/finance/accounting/:id/try-again` and `/release` need no recent sign-in.
- **Registry gaps:** `POST /admin/payouts/:payoutId/resolve-blocked` and the four private-sale finance actions enforce step-up in the route, but are missing from the registry, so the drift test cannot catch them.
- **Fix:** add these to the registry, and extend the drift test to fail when a route guarded by `finance.platform.write` or `payout.*` has no entry.

#### P2-5: A single finance user can add a payout adjustment of any size and pay it out
- **Where:** `createPayoutAdjustmentSchema` (`packages/validators/src/payout.ts:11-17`) checks only that the amount is not zero. `addAdjustment` (`apps/api/src/services/payout/payout-admin.ts:157-200`) publishes no domain event, and no second approver is needed.
- **Fix:** add a cap or a second approver, and publish an audit event.

#### P2-6: Allocating an unmatched dispute accepts any invoice
- **Where:** `packages/domain/src/dispute-case.ts:218-220`. With no candidates, any known payment passes, and the allocation claws back that invoice's seller.
- **Fix:** require the invoice's buyer or Stripe customer to match the charge, or require a second approver.

#### P2-7: A staff full refund ignores refunds already recorded
- **Where:** `payment-refund-ops.ts:76-81` always refunds `p.amount`.
  - On a single-invoice charge, Stripe rejects the over-sized refund, so staff cannot refund the remaining balance.
  - On a "Pay several" charge, Stripe accepts it, and the invoice is over-refunded out of the other invoices' money.
- **Fix:** refund `amount − already refunded`, read under the payment lock, and refuse when that is zero or less.

#### P2-8: A manual-review refund with no charge records a refund that never happened
- **Where:** `refundManualReviewPayment` (`payment-refund-ops.ts:148-176`). When there is no `stripeChargeId`, or Stripe is not configured, it skips Stripe and still writes the refund row, `payment.refunded`, the buyer notice and a credit note.
- **Fix:** without a charge, close the payment as cancelled. When there is a charge but Stripe is not configured, fail.

#### P2-9: A non-`NONE` Xero tax type double-counts VAT
- **Where:** `packages/finance-runtime/src/accounting/xero-invoice-writer.ts:100-111` and `xero-payout-bill.writer.ts:133-144`. Any `XERO_DEFAULT_TAX_TYPE` other than `NONE` switches to `Exclusive`, so Xero adds VAT on top of the gross the buyer paid. The default is `NONE`.
- **Fix:** refuse any other value until the VAT rules are signed off.

#### P2-10: Bid payouts have no clearing or dispute window
- **Where:** settlement pays every captured sale in the next weekly run (`payout-settlement.ts:399-411`). A dispute after payout leaves the seller owing money through `clawback_pending`.
- **Fix:** consider a minimum age since capture.

#### P2-11: Bid staff role hygiene
- **Last administrator:** `countOtherActiveAdministrators` (`drizzle-staff-roster.ts:76-95`) counts administrator grants that have an end date, and expiry ends roles with no check. Suspension of an administrator does not take the roster lock or check the last administrator.
- **Pending invitations:** acceptance applies grants as the inviter (`invitation-consumption.service.ts:150-158`) without re-checking that the inviter still holds `user.invite` or is not suspended.
- **2FA policy audit order:** the staff 2FA policy change writes its audit entry after Identity has applied the change (`services/security/two-factor-policy.service.ts:97-116`), so a failed audit write leaves an unaudited change. The 2FA reset and email change paths audit first.

#### P2-12 (LAX): Payout blocks and manual mark-paid
- **Mark paid:** "Mark payout paid" checks only `status = 'due'` (`handlers/admin/mark-payout-paid.handler.ts:41-43`), so it pays lines blocked for a dispute, refund review or cancellation. The list does not show `blockedReason`. `refund_review` is never cleared anywhere.
- **Failed refunds:** a pending or failed refund does not block the payout, despite the comment at `submit-pending-refunds.runner.ts:194-195`.
- **Dispute statuses:** a dispute that closes without won or lost stays `opened`. A late `updated` event after `closed` puts the status back to opened.
- **Fix:** refuse mark-paid on blocked lines unless an override reason is given; block payouts while a refund is pending; map every Stripe dispute status; ignore stale events.

#### P2-13 (LAX): Settings and step-up gaps
- **Alert address:** `SHOP_OPS_ALERT_EMAIL` is optional in production (`apps/shop-api/src/env.ts:204-207`). Without it, the dispute alert, the final refund-failure alert and the staff-access dead-letter alert are silently dropped. Require it in production.
- **No step-up:**
  - cross-owner print swap, which moves a payout's owner (`print-fulfilment.routes.ts:89`);
  - recording a gallery-sale payment (`gallery-sales.routes.ts:54`).

## Checked and correct

**Bid API admin**
- **Finance sub-app** (`apps/api/src/routes/admin.ts`): every route has a capability guard, either on the route or from a path-scoped `use` registered before its routes:
  - payments, payment-group and dispute-allocation writes: `finance.platform.write`, step-up and idempotency;
  - `/finance/*`: `finance.read`;
  - collections, storage and failed jobs: their own guards, and failed jobs checks each job's source.
- **Sub-app merging:** finance routes end the chain before platform's `use("*")`. The telephone-booking and RSVP guards are registered before their routes.
- **Separately mounted routes:**
  - `/admin/payouts`: `payout.read` to read; `payout.process` or `payout.reverse` plus step-up and idempotency to change anything.
  - `/admin/seller-proceeds`, `/admin/sales/:id/announce-preview`, `/admin/consignment-*` and `/admin/staff/my-tools` are guarded correctly.
- **Step-up gate matching** was checked with a scratch Hono test. Trailing slashes, `//`, other casing and `;x` all give 404. Percent-encoded and `/./` paths normalise the same way for the gate and the router. There is no method override, and no GET moves money. `userRole` is normalised before the staff-only step-up compares it.
- **Read-only role** holds only `admin.read`, `legal_entity.read` and `artist.read`. Every POST, PUT, PATCH and DELETE on platform and finance was listed; apart from P1-1 and P2-1, each needs more than those.
- **Role grants:**
  - Only administrators hold `user.invite`.
  - Self-change is refused except for an administrator changing their own Bid roles. LAX Admin roles refuse any change to your own.
  - Grants run under the roster advisory lock and are audited.
- **Forbidden combinations** (administrator alone, read-only alone, finance with compliance) are enforced on grant, `setAccess` (role patch and invitation acceptance) and invitation create, and again in shop-api under an advisory lock.
- **Staff 2FA policy route:** `platform.admin.full` plus step-up from the registry. The 2FA reset and email change audit before calling Identity, and email change refuses a self-target.
- **Impersonation:** `platform.admin.full`, step-up, start and end audited in a transaction, and members cannot impersonate their own entity.
- **Compliance:** MLRO decisions need `compliance.mlro`; triage and review need `aml.review`; approve and reject need `legal_entity.approve`.
- **Bid web admin server actions** all go through `getWriteContainer`, using the signed-in user's token. None uses machine credentials or touches the database directly.
- **Seller self-service** (`/payouts` and the statement PDF) is scoped to the acting organisation, and checks that the payout belongs to it.

**Bid money**
- **Webhooks:** the dispute, refund, transfer and Connect webhooks claim the Stripe event id in the same transaction as the state change.
- **Dispute email on allocation:** sent through the outbox, so a failed send never rolls back or retries the webhook. It is idempotent per recipient, sent once at opening and never on `updated`, and carries no card or buyer personal data. (See P1-2 for the unallocated case.)
- **Refund webhook:** deltas are measured under the payment lock. Failed refunds are reversed once each. Seller chargebacks are re-priced from the seller-terms snapshot.
- **Payout lines:** a unique `(payout, payment, kind, source_event_id)` index, open payouts locked `FOR UPDATE`, and conditional transfer status writes.
- **Commission:** integer half-up, VAT on the commission, the sale held when the net is negative, and the buyer's premium kept out of seller proceeds.
- **Premium bands:** validated to start at 0, with strictly ascending thresholds and no empty bands.
- **Unapplied money:** staff never allocate it in the system. "Mark handled" refuses to close the buyer's payment for an unpaid invoice. Customer-balance funds become a task and are never auto-refunded.
- **Bank transfer:** a partial funding only moves `pending` to `authorized`. Amounts are capped at the invoice total, and mismatches are skipped. Releasing an AML hold re-runs the compliance check.

**LAX Admin and shop-api**
- **Route protection:** every `/admin/v1` route sits behind one `onRequest` hook (`plugins/shop-admin-auth.ts:58-110`). It checks audience, the `shop.admin` scope, and an active staff member with at least one role.
- **Write routes:** all 140 check a capability.
- **Read-only role:** holds only read capabilities.
- **Refunds and payouts:** only finance and the administrator can refund or mark payouts paid.
- **Server-side step-up:** refund, retry refund, refund outside LAX, cancellations and mark payout paid all call `requireRecentAuthentication`. The STF-3 and STF-4 differences are UI-only.
- **Over-refund:** refunds lock the order and check the remaining refundable amount. Money actions are idempotent and audited in the same transaction.
- **shop-admin to shop-api:** calls use a token exchanged from the staff member's own ID token. CSRF uses origin plus a double-submit token.
- **Seller and buyer portal routes** are keyed by the caller's subject; I found no IDOR. Connect transfers use a deterministic idempotency key and a row lock.

## Commands run

```sh
git config --global user.name mahmoudamrspace && git config --global user.email mahmoudamr.space@gmail.com
git fetch origin main review-notes-audit-auth-account review-notes-audit-bid-journey
git show origin/review-notes-audit-auth-account:audit.md   # read, excluded from this report
git show origin/review-notes-audit-bid-journey:audit.md    # read, excluded from this report
git checkout -B review-notes-audit-payments-staff origin/main   # 9cd61ee3
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/api^...' --filter='@auction/shop-api^...'   # 32 tasks OK
(apps/api) npx vitest run src/routes/payments src/routes/admin/private-sale src/routes/admin-step-up \
  src/routes/admin-route-guards src/routes/admin-action-rules src/services/disputes src/services/payment
  # 43 files passed, 9 skipped; 922 tests passed, 88 skipped (DB integration)
(apps/shop-api) npx vitest run retry-refund dispute refund payout
  # 2 files passed, 5 skipped; 11 passed, 20 skipped (DB integration)
# Scratch tests (deleted, not committed):
#  - payments routes as a non-staff seller owner: capture 200, refund 200            (P0-1)
#  - markCapturedByAdmin on a pending payment with no PaymentIntent: captured with
#    via=admin_manual and no charge                                                   (P0-1)
#  - Hono composition of the private-sale moneyGuards: replay or missing key -> 500   (P2-2)
#  - Hono path normalisation against the step-up registry gate: no bypass found
```
