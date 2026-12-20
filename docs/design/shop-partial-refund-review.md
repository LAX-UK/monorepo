# lax shop: partial refunds, refund review and the artist payout

lax shop (London Art Exchange Ltd). Design approved 20 Dec 2026 with every recommendation (D1–D21, Q1–Q3). Built in the PR plan below.

The policy this design builds is settled: refunded goods come off the artist's payout, delivery and goodwill refunds stay with LAX, finance confirms each split in LAX Admin before the payout moves on, and a refund is always shown as its own **Refunded** line, never as LAX fees or commission. This document decides how that is built. It replaces the approach in #2242, which should be closed unmerged once this design is approved.

## Summary

1. **A refund adjustment, not a fee.** Each refund that touches an artist's payout gets its own record on that payout: how much of the refund is the item (the artist bears it), how much is delivery, how much is goodwill (LAX bears both), who reviewed it and when. The payout gains a **Refunded** figure beside its sale price and LAX fees. `deductionsPence` stays what it is today: LAX's fees only.
2. **The hold is a fact, not a label.** A payout is held while any refund adjustment on it is waiting for the refund to settle, failed, or waiting for review. Every path that moves money towards the artist checks this, the same way the dispute hold works today. The single `blockedReason` column is no longer used for refund review, so it can no longer overwrite "waiting for delivery" or a dispute.
3. **Staff record what a refund is for when they make it.** The refund dialog gains a **Delivery** choice, and a goodwill refund is recorded as goodwill. That makes the default split right almost every time, so the review is a quick confirm.
4. **Finance reviews in LAX Admin › Payouts.** A new **Needs refund review** view, an overview tile, and a notice on the order lead to one dialog: **Review refund and release payout**. The split is prefilled, can be changed with a reason, and **Confirm and release** clears the hold after "Confirm it's you".
5. **Sellers see "Refunded", never "fees".** lax account Selling pages, Money, the data export and the Zoho Books bill all carry a separate Refunded line.

## What goes wrong today (from the code)

| Area | Today | Files |
|---|---|---|
| Payout row | One `shop_payout_ledger` row per sold edition line: `grossPence` = the line price, `deductionsPence` = 0 on every insert (no shop commission is taken yet), `netPence` = gross. One free-text `blockedReason`. | `packages/db/src/schema/shop-commerce.ts` (`shopPayoutLedger`), `apps/shop-api/src/infrastructure/drizzle-payment-event.processor.ts` |
| Refund row | `shop_refund`: amount, optional `orderLineId`, status `pending`, `succeeded`, `failed`, `cancelled`, `source` (`admin`, `cancellation`, `stripe_dashboard`), `settledOutside*`, `reversedAt`, `submitGeneration` for retries. **No record of what the refund is for.** The reason staff pick (`customer_request`, `damaged_in_transit`, `not_as_described`, `duplicate_payment`, `goodwill`, `other`) is kept only in the audit entry. | `shopRefund`, `apps/shop-api/src/infrastructure/handlers/admin/request-refund.handler.ts`, `packages/shop-contracts/src/admin-detail.ts` |
| Refund settles | `applyPayoutEffectsForRefund` spreads any refund without a line across all lines by price, then: line fully refunded → payout `cancelled`; partly refunded → `blockedReason = 'refund_review'`. Runs from the Stripe webhook (succeeded only) and from "refunded outside LAX". | `apps/shop-api/src/infrastructure/refund-settlement.ts`, `handlers/webhooks/complete-refund.handler.ts`, `handlers/admin/refund-settled-outside.ts` |
| Releasing money | Eligibility, Stripe Connect transfers and mark paid all require `blockedReason IS NULL` (mark paid checks `status = 'due'` only) plus `payoutHasNoOpenDispute`. | `handlers/scheduler/run-payout-eligibility.handler.ts`, `handlers/scheduler/run-connect-payout-transfers.handler.ts`, `handlers/admin/mark-payout-paid.handler.ts`, `phase/drizzle-payout.writer.ts`, `payout-dispute-guard.ts`, `scripts/shop-ops.ts` |
| Staff screen | LAX Admin › Payouts: views by status, a panel with Gross, Deductions, Source, Mark paid. No hold reason is shown anywhere, and nothing clears `refund_review`. | `apps/shop-admin/src/components/payouts/payout-list.client.tsx`, `apps/shop-admin/src/server/domain/payout-list.vm.ts`, `sales-lists.vm.ts` |
| Seller views | Selling › Payouts ("Sale price · lax fees"), Selling › Sales (table, card and summary stat "lax fees"), Selling › Artworks; Money gets a `fee` entry from `deductionsPence`. | `apps/account/src/components/selling/*`, `apps/account/src/server/domain/selling/*`, `apps/shop-api/src/application/lax-portfolio/shop-portfolio.adapter.ts` |
| Data export | `selling-payouts` category writes `fees: deductionsPence`. | `apps/shop-api/src/infrastructure/subject-export/categories/selling-payouts.category.ts` |
| Books | The artist payout bill refuses anything where `gross − deductions ≠ net` and describes the bill as "sale £x less LAX commission £y". | `packages/accounting-domain/src/projection/payouts.ts`, `packages/persistence/src/repositories/accounting/drizzle-payout-accounting-facts.reader.ts` |

What goes wrong:

1. **A partly refunded payout is held for ever.** Nothing clears `refund_review`.
2. **It also stops the payout ever becoming due.** `refund_review` overwrites `pending_possession`. When delivery is later recorded, `record-possession` only clears rows still marked `pending_possession`, so the cancellation period and due date are never set.
3. **Delivery and goodwill land on the artist.** A refund without a line (a delivery refund, a goodwill gesture, a Stripe dashboard refund) is spread over the items by price, so it reduces, or even cancels, the artist's payout.
4. **A pending or failed refund does not hold anything.** Only a settled refund touches the payout.
5. **Staff cannot see why a payout is stuck.** The list shows status only.

#2242 fixed 1 and 4 but deducted every refund from the artist (making 3 permanent), wrote it into `deductionsPence` (sellers would see it as lax fees, Books would book it as commission), kept a payout held for ever when a failed refund is replaced by a new one, tested with mocks only, and left staff without hold reasons.

## Decisions at a glance

| # | Decision | Recommendation |
|---|---|---|
| D1 | How the hold works | Refund adjustment rows plus a guard on every release path, like the dispute hold. Stop writing `refund_review` to `blockedReason`. |
| D2 | Where the money is recorded | New table `shop_payout_refund_adjustment`, one row per refund per payout, with the split and the review. New `refunded_pence` on the payout; `net = gross − deductions − refunded`, checked by the database. |
| D3 | What a refund is for | New `shop_refund.purpose`, set when the refund is made: `item`, `frame`, `delivery`, `goodwill`, `whole_order`, `not_stated`. Refund dialog gains a Delivery choice. |
| D4 | Default split | Item → artist. Frame, delivery, goodwill → LAX. Whole order → each item's price to its artist, the rest to LAX. |
| D5 | Refunds whose purpose is not known | No default. The reviewer must choose before confirming. |
| D6 | Which refunds hold a payout | Every refund on the order holds every artist payout it could touch, as approved. Delivery and goodwill refunds arrive prefilled at £0.00 off the artist, so they are a one-press confirm. Frame refunds touch no artist payout. |
| D7 | Lifecycle | Hold from the moment a refund is requested until it is reviewed. Failed keeps the hold. A new **Replaced by another refund** action closes a failed refund. A refund reversed by the bank reopens the review. |
| D8 | Full refund of an item | Payout cancelled automatically, as today, with Refunded = sale price. No review. Only the item part counts towards "full". |
| D9 | Staff screen | LAX Admin › Payouts › **Needs refund review** view, overview tile, order notice, one review dialog per payout. |
| D10 | Who may review | Finance and Administrator (`payout.mark_paid`), after "Confirm it's you". No second approver. |
| D11 | Changes while reviewing | The dialog sends the payout version and the adjustments it showed; anything newer returns a conflict and the dialog reloads. |
| D12 | Refund after the payout was paid | Same review. An artist share is recorded as owed back and recovered by hand. |
| D13 | What sellers see | A **Refunded** line on every payout and sale. While held: "On hold: a refund is being checked". Figures change only after review. |
| D14 | lax account Money | New entry direction `refunded_to_buyer`, shown as "Refunded to buyers". |
| D15 | Data export | New `refunded` field beside `fees`. |
| D16 | Zoho Books | Bill net = sale − fees − refunded; bill text names the refund separately. No new account. |
| D17 | Notifications | One email to the seller when a review reduces their payout. Staff get a tile and a list, not emails. |
| D18 | Hold reasons for staff | Payouts list and panel show every reason a payout is held. |
| D19 | Payouts held today | One-off script, dry run first, turns each `refund_review` payout into adjustments waiting for review and restores the possession block where it was lost. |
| D20 | Commission later | When lax shop takes commission, it is worked out on the sale price less refunded item value. |
| D21 | Disputes and refunds together | Both holds must clear. A review can be confirmed during a dispute but releases nothing until the dispute is won or withdrawn. A lost dispute voids open adjustments. A refund made by a dispute is reviewed like any refund made outside LAX Admin. |

## Terms used below

- **Refund**: a `shop_refund` row. One customer refund, of any amount.
- **Share**: the part of one refund that belongs to one artist payout. For a refund on an item it is the whole refund. For a refund without an item it is that item's slice, spread by price as today.
- **Artist part**: what comes off the artist's payout. **LAX part**: delivery plus goodwill, which LAX bears.
- **Held**: the payout cannot become due, be sent by Stripe, or be marked paid.

## D1. The hold: adjustment rows plus a guard

**Recommendation.** The refund review hold is the existence of a refund adjustment on the payout in a holding state (`waiting_for_refund`, `refund_failed`, `to_review`). A new guard, `payoutHasNoRefundToReview`, built like `payoutHasNoOpenDispute`, sits next to it on every path that moves a payout towards the artist:

- `run-payout-eligibility.handler.ts` (both queries),
- `run-connect-payout-transfers.handler.ts` (the candidate select and the locked select),
- `mark-payout-paid.handler.ts` and `phase/drizzle-payout.writer.ts`,
- `scripts/shop-ops.ts` `payout mark-paid` (through the handler, with a test that proves it),
- the cross-owner print swap: when it cancels one payout and creates another, open adjustments move to the new payout in the same transaction.

`blockedReason` keeps its other jobs (`pending_possession`, `cancellation`, `dispute`, `clawback`, `refund`, `dispute_lost`). Refund settlement no longer writes `refund_review`, and never overwrites another value.

**Why.** The column holds one value, so any second hold overwrites the first. The dispute hold already moved to a guard for this reason (`payout-dispute-guard.ts`, and #2241 builds on it). One pattern for both holds is easier to reason about and to test.

**Alternatives.**
- Keep `refund_review` in `blockedReason` and clear it on review. Rejected: it still overwrites `pending_possession` and `dispute`, which is bug 2 above.
- Write both (guard and column). Rejected: two sources of truth that can disagree; the column adds nothing the staff screen cannot derive.

## D2. Data model

**Recommendation.**

New table `shop_payout_refund_adjustment`:

| Column | Meaning |
|---|---|
| `id` | uuid |
| `payout_id` | the payout (`shop_payout_ledger.id`), restrict on delete |
| `refund_id` | the refund (`shop_refund.id`), restrict on delete |
| `share_pence` | this payout's share of the refund |
| `default_artist_pence`, `default_delivery_pence`, `default_goodwill_pence` | the split the rules proposed (D4); all null when there is no default (D5) |
| `artist_pence`, `delivery_pence`, `goodwill_pence` | the split in force; null until reviewed or applied |
| `status` | `waiting_for_refund`, `refund_failed`, `to_review`, `reviewed`, `applied`, `void` |
| `reopened_reason` | `refund_reversed` when a reversal reopened it, else null |
| `reviewed_by_subject_id`, `reviewed_at`, `review_note` | who confirmed, when, and why the split differs from the default (required when it does) |
| `version` | bumped on every change |
| `created_at`, `updated_at` | |

Constraints:

- unique (`payout_id`, `refund_id`);
- every amount ≥ 0; `share_pence` > 0;
- when the split is set: `artist_pence + delivery_pence + goodwill_pence = share_pence`; the same for the default when it is set;
- `reviewed_*` set together, and only when `status` is `reviewed`;
- index on (`status`) where status is a holding state, for the list view and the guard.

On `shop_payout_ledger`, a new column `refunded_pence integer not null default 0` and a check `net_pence = gross_pence − deductions_pence − refunded_pence` with `refunded_pence ≤ gross_pence − deductions_pence`. `refunded_pence` is the sum of `artist_pence` over the payout's `reviewed` and `applied` adjustments, written in the same transaction as the review.

On `shop_refund`, a new column `purpose` (D3).

Audit: every change to an adjustment writes a `shop_admin_audit` entry (`refund_adjustment.created`, `.status_changed`, `.reviewed`, `.reopened`, `.voided`), with before and after, so the payout's history reads in order.

**Why.** A refund can touch several payouts (a refund on the whole order), and a payout can carry several refunds; one row per pair is the smallest model that covers both. A stored `refunded_pence` with a database check keeps every reader (seller views, export, Books) simple and makes a wrong net impossible to write.

**Alternatives.**
- Work out `refunded` on read from the adjustments. Workable, but every reader then joins the table, and Books facts become a query rather than a column.
- Put the refund in `deductionsPence`. Rejected by the policy: sellers would see it as lax fees and Books would book it as commission.

## D3. Record what a refund is for when it is made

**Recommendation.** New `shop_refund.purpose`:

| Purpose | Set when |
|---|---|
| `item` | staff refund one item (a print or a product) |
| `frame` | staff refund a frame line, or the frame that goes with a fully refunded print |
| `delivery` | staff choose the new **Delivery** target (up to the delivery charge not yet refunded) |
| `goodwill` | staff refund the order (no item) with the reason **Goodwill** |
| `whole_order` | staff refund everything that is left on the order, and the order-level part of a cancellation |
| `not_stated` | refunds made in the Stripe dashboard, and refunds made before this change |

The refund dialog changes in two ways:

- **Refund** gains **Delivery (£12.00 paid)** beside **Whole order** and each item. Shown only when the order had a delivery charge; disabled with "Delivery has been refunded in full" when nothing is left.
- A refund for the whole order that is **less than what is left** must be either reason **Goodwill**, or moved to an item. The field error reads: "Choose an item, Delivery, or the reason Goodwill. Part of an order can't be refunded without saying what it's for."

**Why.** The default split can only be right if the system knows what the money was for. Staff know this at the moment of the refund; asking again at review is slower and less reliable.

**Alternatives.**
- Infer only at review from the audit reason. Rejected: dashboard refunds have no reason, and the audit entry is not data the payout logic should read.
- Ask the reviewer to classify every refund. Slower; the policy wanted a prefilled default.

## D4. The default split

| Purpose | Artist part (off the payout) | LAX part |
|---|---|---|
| `item` | the whole refund, up to what is left of the item's sale price | anything above that, as goodwill |
| `frame` | nothing (frames are LAX's sale, with no artist payout) | not attached to any payout |
| `delivery` | nothing | delivery |
| `goodwill` | nothing | goodwill |
| `whole_order` | each item's remaining price to its own payout | the remainder (delivery first, then goodwill) |
| `not_stated` | no default (D5) | no default |

A `whole_order` refund that is smaller than the items' remaining value (possible only for the order-level part of a cancellation) gets no default and is reviewed like `not_stated`.

The "full refund" test (D8) uses artist parts only, so a delivery or goodwill refund can never cancel or reduce an artist's payout.

## D5. Refunds whose purpose is not known

**Recommendation.** No default. The review dialog shows the three fields empty with the hint "This refund was made outside LAX Admin, so what it was for wasn't recorded. Check the reason in Stripe, then split it." **Confirm and release** is disabled with that reason until the split adds up.

**Alternatives.**
- Default to goodwill (LAX bears it). Kind to the artist, but a damaged-item refund made in Stripe would be absorbed by LAX unless the reviewer notices.
- Default to the item (spread by price, as today). The artist pays unless the reviewer notices.

Both alternatives make one side pay by default for a refund nobody has looked at; requiring a choice costs a few seconds and only happens for refunds made outside LAX Admin.

## D6. Which refunds hold a payout

**Recommendation (as approved).** Every refund holds the artist payouts it could touch until finance reviews it:

- `item`: the payout for that item.
- `whole_order`, `not_stated`, `delivery`, `goodwill`: every artist payout on the order.
- `frame`: none. A frame has no artist payout, so nothing is held or written.

A `delivery` or `goodwill` refund arrives prefilled at £0.00 off the artist (D4), so its review is one press of **Confirm and release**. The payout's refund list is complete either way.

**Alternative (a change to the approved policy, Q2).** Delivery and goodwill refunds that staff classified when they made them do not hold the payout: an adjustment is written already `applied` with £0.00 off the artist. This saves one confirm per such refund; the cost is that finance no longer sees those refunds before the artist's money moves.

## D7. Lifecycle

One adjustment row moves with its refund. "Hold" means the guard stops the payout.

| Refund event | Adjustment | Hold | Staff see |
|---|---|---|---|
| Refund requested (`pending`) | created `waiting_for_refund`, default split stored | yes | "Waiting for the refund to go through" |
| Stripe reports `succeeded`, or staff mark it refunded outside LAX | `to_review` | yes | "Needs refund review" |
| Stripe reports `failed` | `refund_failed` | yes | "Refund failed: retry it or mark it refunded another way" with a link to the order |
| Staff retry a failed refund (same row, next `submitGeneration`) | back to `waiting_for_refund` | yes | as pending |
| Staff mark a failed refund **Replaced by another refund** (new) | `void` | no (the new refund has its own adjustment) | "Replaced by refund of £60.00 on 14 Dec" |
| Stripe reports `cancelled` | `void` | no | "Refund cancelled" |
| Staff confirm the review | `reviewed`, split stored, `refunded_pence` and `net_pence` updated | no | "Refund reviewed by R. Patel, 15 Dec" |
| A second refund on the same item while the first is `to_review` | its own row | yes | both listed in one dialog |
| Refund reversed by the bank after it succeeded (`reversedAt`), before review | stays `to_review`, `reopened_reason = refund_reversed` | yes | "The buyer's bank sent this refund back. Usually nothing comes off the artist." Default artist part becomes 0. |
| Refund reversed after review, payout not yet paid | back to `to_review`, `reopened_reason = refund_reversed`, split cleared from `refunded_pence` | yes | as above |
| Refund reversed after the payout was paid | back to `to_review`; outcome recorded as in D12 | no (paid) | as above |
| Refund reversed after it cancelled the payout as refunded in full | back to `to_review`; if the payout was cancelled only by that refund (`blockedReason = refund`, no lost dispute) it returns to `pending_refund_period` with `refunded_pence` recomputed, the hold applies, and the hold it had before the refund cancelled it comes back (`pending_possession` while possession is not recorded; when possession was recorded in the meantime, the cancellation period is set from the order's refund period end and the due date from it, so the payout cannot be paid inside the buyer's window); a sale cancelled after possession (a cancellation refund exists for the line) and a payout cancelled for any other reason stay cancelled and are not recomputed. Adjustments closed as refunded in full are restored, and refunds raised while it was cancelled get theirs (the audit entry carries the reason `payout_reopened`) | yes | as above |
| Print swapped to a LAX-owned print after a full refund cancelled the payout | the payout stays `cancelled` and its `blockedReason` becomes `print_swapped` (hold label "Print swapped"), open adjustments `void`; a later bank reversal never reopens it and restores no rows | no | "Print swapped" |
| A dispute is opened on the order while an adjustment is open | unchanged | yes, twice (both guards) | "On hold: Refund review, Dispute" |
| The dispute is lost | open adjustments on the payouts the dispute cancels are `void`; payouts cancelled as today (`dispute_lost`); a paid payout keeps its review open | no | "Cancelled: dispute lost" |
| A refund created by Stripe while closing a dispute (`charge_refunded`, `prevented`) | created like any dashboard refund: purpose `not_stated`, `to_review` | yes | "Needs refund review"; the dispute stays under review (#2241) |
| Item fully refunded (artist parts reach the item price) | `applied`, artist part = share | no; payout `cancelled` as today | "Cancelled: refunded in full" |
| Whole order refunded | each item's adjustment `applied`; payouts cancelled as today | no | as above |

The **Replaced by another refund** action sits on the failed refund's row in the order's Refunds list, beside **Retry** and **Mark refunded outside LAX**. It asks which later refund replaced it (a choice of the order's later refunds that are pending or succeeded) and a short note. The failed refund becomes `cancelled`. Needs `refund.write`.

Replays and order of events: the settlement works from the refunds as they stand (as #2242 did), and a status never moves backwards (Stripe's own ranking in `complete-refund.handler.ts` is kept). A late `failed` event about an earlier send is ignored, as today.

## D8. Full refund of an item

**Recommendation.** As today, a payout whose item is refunded in full is cancelled at once; there is nothing left to release, so no review. The adjustment is `applied` with artist part = share, so the seller and Books see "Refunded £400.00" on a cancelled payout with net £0.00. Only artist parts count towards "full": a goodwill refund that happens to equal the item's price does not cancel the payout. Which figure counts: for `item` and `whole_order` refunds, the default artist part, as soon as the refund settles (an item refunded in full by its own refund is not in doubt); for `not_stated` refunds, nothing until the review, and confirming a split whose artist parts reach the item price cancels the payout instead of releasing it (the button then reads **Confirm and cancel payout**).

## D9. The staff screen in LAX Admin

All of it uses the shared staff-ui kit as it is: `ListPage`, `DetailPanel`, `KeyValueList`, `MappedStatusBadge`, `StaffFormDialog`, `MoneyInput`, `Notice`, `FormErrorSummary`, `StepUpDialog`, `EmptyState`, `toast`. No new kit component.

### 9.1 Payouts list

- New view **Needs refund review**, after **Due**, with a count. Shown to everyone who can open Payouts.
- New view **Owed back**, after **Paid**: paid payouts marked `clawback` (D12), so recoveries done by hand are not lost.
- New column **On hold** (hidden below xl; at 375 it joins the meta line): the hold reasons, comma separated, or nothing. Reasons and their words:

| Reason | Words |
|---|---|
| `pending_possession` | Waiting for delivery |
| refund adjustment `waiting_for_refund` | Refund in progress |
| refund adjustment `refund_failed` | Refund failed |
| refund adjustment `to_review` | Refund review |
| open dispute | Dispute |
| dispute closed for review (#2241) | Dispute review |
| `cancellation` | Cancellation |
| `clawback` | Owed back |

- Row menu gains **Review refund…** when the payout has a `to_review` adjustment and the person may review.
- Empty state for the view: illustration `ledger`, title "No refunds to review", text "When a refund on an order goes through, the artist's payout waits here for you to confirm how much comes off it."

### 9.2 Payout panel

```
Payout to Mira Hale                               [Due]  On hold: Refund review
Net to pay £340.00 · Due Fri 18 Dec

Sale price      £400.00
LAX fees          £0.00
Refunded        −£60.00      (to review)
Net to pay      £340.00      (provisional until reviewed)
Source          Shop order LAX-10432
Payout reference 3f9a12c0  [copy]

Refunds on this order
  £60.00 · Damaged in transit · Item · Succeeded 14 Dec      Needs review
  £12.00 · Delivery · Succeeded 14 Dec                       Paid by LAX

[Review refund…]                       (primary)
```

"Deductions" is renamed **LAX fees**, so the panel and the seller use the same words. In the panel footer, **Review refund…** takes the place of Mark paid while a refund waits for review. In the row menu, and in the footer for any other hold, **Mark £x paid** is shown disabled with the first hold reason (PRM-2), for example "On hold until the refund is reviewed".

### 9.3 Overview and order page

- Overview tile **Refunds to review** for people who can review, with the count, linking to the view (`OVERVIEW_KPI_CAPABILITY`, tone warning when > 0).
- On the order page, a `Notice` (tone info) above Items when any payout on the order is held for refund review: "The artist's payout is on hold until the refund is reviewed." Action: **Review refund** (opens the payout panel with the dialog). For people who cannot review, the sentence ends "Finance reviews it in Payouts."
- The order's activity timeline gains "Refund reviewed: £60.00 off Mira Hale's payout, £12.00 paid by LAX" (and "… with a change: {note}").

### 9.4 The review dialog

`StaffFormDialog`, title **Review refund and release payout**. Desktop 560 px wide; at 375 it is a full-height sheet with the buttons pinned at the bottom.

```
Review refund and release payout

Payee           Mira Hale
Order           LAX-10432
Item            Harbour Print · Edition 12
Sale price      £400.00

Refund of £60.00 · Damaged in transit · refunded Mon 14 Dec
  Item, off the artist's payout     [ £60.00 ]
  Delivery, paid by LAX             [  £0.00 ]
  Goodwill, paid by LAX             [  £0.00 ]
  Adds up to £60.00 of £60.00  ✓

(one block per settled refund on this payout)

Reason for the change  (shown, and required, only when a figure differs from the default)
  [                                                           ]
  Kept with the payout and shown on the order's timeline.

  ┌──────────────────────────────────────────────┐
  │ Mira Hale will be paid £340.00                │
  │ Sale £400.00 − LAX fees £0.00 − refunded £60.00 │
  │ Due Fri 18 Dec once the refund period ends    │
  └──────────────────────────────────────────────┘

                       [Cancel]  [Confirm and release £340.00]
```

Behaviour:

- Prefilled with the default split (D4). A `not_stated` refund starts empty (D5).
- Each `MoneyInput` accepts pounds and pence; the "Adds up to" line updates as staff type and turns into an error when it does not match.
- Changing any figure from the default shows **Reason for the change** (required, up to 500 characters) and a quiet **Reset to default** link.
- Errors: two or more fields, so an error summary at the top plus inline errors (form errors rule). Copy:
  - "The three parts must add up to £60.00." (on the block)
  - "The item part can't be more than £400.00, what is left of the sale price." (on the item field)
  - "Say why you changed the split." (on the reason)
- **Confirm and release £340.00** asks "Confirm it's you" when the sign-in is not recent (kit `StepUpDialog`), then sends once with an idempotency key. The button keeps its width while loading.
- If the payout is not yet past its refund period, the summary says "Due {date} once the refund period ends"; if it is waiting for delivery, "Becomes due 14 days after delivery". The button still says release: the refund hold is what it releases.
- When another refund on this payout is still in progress or failed, the dialog shows a `Notice` (tone warning): "Another refund on this order, £20.00, is still in progress. You can review this one now; the payout stays on hold until the other one goes through." The button becomes **Confirm review** (no amount), and the toast says the payout is still held.
- Success toast: "Refund reviewed. Payout of £340.00 to Mira Hale released" or "Refund reviewed. Payout to Mira Hale is still on hold for another refund".

States:

| State | What shows |
|---|---|
| Loading the payout | Kit skeleton in the dialog body; buttons disabled |
| Load failed | `Notice` tone danger "The payout didn't load. Try again." with **Try again** |
| Ready, default split | As drawn; no reason field |
| Edited | Reason field, Reset to default |
| Invalid | Error summary + inline errors; focus moves to the summary on submit |
| Not stated | Empty fields, hint (D5), confirm disabled with reason until it adds up |
| Another refund pending | Warning notice, **Confirm review** |
| Dispute open or under review on the order | `Notice` tone warning "This order has an open dispute. Your review is saved, but the payout stays on hold until the dispute is won or withdrawn." Button **Confirm review** |
| Sending | Button loading, fields read-only |
| Conflict (D11) | `Notice` tone warning "This payout changed while you were reviewing it: a refund was added or reviewed by someone else. Check the figures again." Figures reload; nothing was saved. |
| Permission refused by the server | `Notice` "Your role can't review refunds. Finance or an Administrator can." |
| Network error | Error toast with **Retry** (same idempotency key) |
| View only (read-only role) | Same content as `KeyValueList`, no inputs, no confirm button |
| Already reviewed | Opening the payout shows the split as `KeyValueList` with "Reviewed by R. Patel, Tue 15 Dec" and the note |

Every screen is checked in light and dark, at 1440 and 375, before each UI PR merges.

## D10. Who may review

**Recommendation.** Reuse `payout.mark_paid` (Finance and Administrator today). The API requires a recent sign-in, like mark paid. No second approver: the refund itself is already a staff money action, and the review can only lower the artist's payout or move cost to LAX within the refund's amount.

**Alternatives.**
- A new capability `payout.refund_review`. Only worth it if someone other than finance should review.
- A second approver when the reviewer moves more onto the artist than the default. Adds friction for a rare case; the reason and the audit already record it.

## D11. Changes while reviewing

The review request carries the payout's `version` and the list of adjustment ids and versions the dialog showed. The API locks the payout row, and refuses with 409 `figures_changed` if anything differs. The adjustment's own `version` stops two people confirming the same refund twice; a replay with the same idempotency key returns the first result.

## D12. A refund after the payout was paid

Today a partial refund after payment does nothing, and a full one marks the paid payout `clawback`. **Recommendation:** the same review happens (the payout cannot be held, it is paid). The dialog's summary reads "Already paid £400.00 on Fri 11 Dec. Mira Hale owes back £60.00" and the button **Confirm review**. An artist part above zero sets `blockedReason = 'clawback'` on the paid payout and lists it under the **Owed back** view; recovery is by hand (runbook), because lax shop has no netting against the next payout yet. Whether to recover small amounts at all is an open question (Q1). Books has already booked the artist's bill at the old net when the payout was paid; the projection does not rewrite it, and how the amount owed back is booked waits for the accountant (Q4).

## D13. What sellers see in lax account

Applies to Selling › Payouts, Selling › Sales (rows, cards and the summary stats), Selling › Artworks.

- A new line or column **Refunded**, shown only when it is above zero: "Sale price £400.00 · lax fees £0.00 · refunded £60.00". In tables, a **Refunded** column between lax fees and You're paid, showing "—" when zero.
- The summary stats gain **Refunded** beside **lax fees** when any sale has one.
- The word "fees" is never used for a refund.
- Status while held: **On hold: a refund is being checked** (tone warning). The figures stay as they were until the review is confirmed, so a seller never sees a provisional number that later changes.
- A cancelled payout after a full refund: status **Cancelled: refunded to the buyer**, Refunded = sale price, You're paid £0.00.
- Payout statement line, if one is shown: "Refunded to the buyer".

Contracts (`portal-me.ts` `PortalPayout`, the sales statement, `admin-list.ts` `AdminPayoutListItem`) gain `refundedPence` (and `holds` for staff) as **optional** fields, so an older shop-api still parses.

## D14. lax account Money

`deductionsPence` already becomes a `fee` entry. A refund cannot use the existing `refunded` direction: that section means money refunded to you as a buyer and adds to your totals. **Recommendation:** add `refunded_to_buyer` to `LAX_MONEY_DIRECTIONS` (additive), section label **Refunded to buyers**, entry id `payout:{id}:refunded`. lax account must understand the new value before shop-api sends it: the Money view and its contract parser ship first (PR 7), and shop-api starts emitting the entry only after that is deployed. **Alternative:** no Money entry; the payout's net already shows the effect and Selling shows the breakdown.

## D15. Data export

`selling-payouts` rows gain `refunded` (pence) beside `fees`; `net = gross − fees − refunded`. The category's description names it "refunded to the buyer". The reasons a payout was held stay out of the export, as today.

## D16. Zoho Books

- Facts gain `refundedPence`. The check becomes `gross − deductions − refunded = net`.
- Bill line text: "Artist payout for order line {id}: sale £400.00, less LAX commission £0.00, less refunded to the buyer £60.00". One line at the net, as today.
- The buyer's refund is already booked by the refund projection (credit note); the LAX part needs no extra entry: it simply is not on the artist's bill.
- The reader and the projection change ship before any adjustment is written (PR order), so Books never meets a payout it refuses.

## D17. Notifications

- **Seller:** one transactional email when a review reduces their payout (artist part > 0), and when a full refund cancels it. Subject "Your payout for Harbour Print · Edition 12 has changed". Body: "The buyer was refunded £60.00 for this print, so your payout is now £340.00. You'll be paid on or after Fri 18 Dec. See the details in lax account." Button: **View payout**. No email when LAX bears the whole refund.
- **Staff:** no email. The overview tile and the view count carry the work. The runbook gains an alert row: an adjustment in `to_review` or `refund_failed` for more than 5 working days.

## D18. Hold reasons for staff

The admin payouts reader returns `holds: string[]` built from `blockedReason`, the refund adjustments and the dispute guard (open, and closed for review after #2241). The list, panel and the disabled Mark paid reason all read from it. Both the dispute hold and the refund hold must clear before the payout moves; the panel lists both when both apply.

## D19. Payouts held today

A one-off shop-ops command `payout backfill-refund-review`, dry run by default:

1. For each payout with `blockedReason = 'refund_review'` and status `pending_refund_period` or `due`, create an adjustment for each refund that touches it: purpose `not_stated` (unless the audit reason was goodwill on a refund without an item), status from the refund (`to_review` for succeeded, `refund_failed`, `waiting_for_refund`).
2. Set `blockedReason` back to `pending_possession` when the order has no possession recorded, else to null and, when possession is recorded, set the cancellation period and due date the way `record-possession` would have.
3. Print every row it would change; `--apply` writes them in one transaction per payout with an audit entry.

It runs on test first. The same command, dry run first, is noted for production in case any such row exists there.

## D20. Commission, when lax shop takes it

lax shop payouts carry no commission today (`deductionsPence` is 0 on every insert). When commission is introduced, it is worked out on the sale price less the item value refunded, so an artist never pays commission on money the buyer got back. Noted here so that work picks it up; nothing to build now.

## D21. Disputes and refunds together

- **Both holds clear separately, and both must be clear.** The dispute guard and the refund guard sit side by side on every release path; neither clears the other.
- **Review during a dispute.** Finance can confirm the split while a dispute is open or held for review (#2241). The review is saved, but nothing is released: the dialog says so and the button reads **Confirm review**. When the dispute is won or withdrawn the payout moves on by itself.
- **Dispute lost.** The payouts on the order are cancelled as today (`dispute_lost`), and every open refund adjustment on them becomes `void`, so nothing is left waiting for a review that cannot change anything.
- **Refund made through a dispute.** When Stripe closes a dispute because the charge was refunded (`charge_refunded`, or `prevented` with a refund), the refund arrives through the refund webhook as a dashboard refund. It is `not_stated` and goes to review (D5), and the dispute stays held for review as #2241 decides. Finance clears both.

## Owner answers (20 Dec 2026)

1. **Q1. Recovering from a paid payout (D12).** Recover the artist part above £25.00, absorb below; finance can override.
2. **Q2. Delivery and goodwill refunds (D6).** Keep the review for every refund; delivery and goodwill come prefilled at £0.00 off the artist.
3. **Q3. Seller email (D17).** Send one email when a review lowers the payout.
4. **Q4. Accountant.** Still open: one bill line at the net with the refund named in the text, and how an amount owed back after a paid payout is booked. PR 2 builds the recommended bill; the owed-back booking waits for the answer.

## PR plan

Small PRs, in order. Each one ships its tests; the database PRs include integration tests that run in CI against a real database.

1. **Data and contracts.** Migration: `shop_payout_refund_adjustment`, `shop_payout_ledger.refunded_pence` with the net check, `shop_refund.purpose` (existing rows `not_stated`); worker role grants and probes. Optional contract fields (`refundedPence`, `holds`, `refunded_to_buyer`). No behaviour change. Tests: migration up on a copy of the test seed; constraint tests (split must add up, net check, unique pair).
2. **Books and readers first.** Facts reader and projection accept `refundedPence`; bill text; export `refunded`; portfolio adapter entry; seller view models and admin reader `holds`. All read zero until PR 3. Tests: projection unit tests including refusal cases; export snapshot.
3. **Refund settlement and the guard.** Adjustments created on request, webhook and refunded-outside; lifecycle in D7; full-refund test on artist parts only; `payoutHasNoRefundToReview` on every release path including shop-ops and print swap; stop writing `refund_review`. Tests: DB integration for each row of the D7 table, replay, out-of-order events, a dispute and a refund hold together, a lost dispute voiding open adjustments, and "delivery refund never touches the artist".
4. **Refund dialog purpose.** Delivery target, goodwill rule, field error; **Replaced by another refund** action and its API. Tests: dialog component tests; handler integration tests.
5. **Review API.** `POST /admin/v1/payouts/:id/refund-review` with step-up, idempotency, version check, audit, timeline entry. Tests: DB integration for confirm, edit with reason, conflict, permission, paid payout (D12).
6. **Review screen.** View, column, row action, panel changes, dialog, overview tile, order notice. Screenshots light and dark, 1440 and 375, every state in 9.4.
7. **Seller display and email.** Selling pages, Money section, email template. Screenshots light and dark, 1440 and 375.
8. **Backfill command and runbook.** D19 command with dry run; runbook rows replace the one #2242 added. Run on test after PR 3 is deployed.

PRs 1 → 2 → 3 must go in order. 4 and 5 can run in parallel after 3; 6 after 5; 7 after 2; 8 after 3.

## Not covered here

- Netting money owed back against the artist's next payout (D12 records it; recovery stays manual).
- lax shop commission itself (D20).
- Bid seller payouts, which have their own adjustment lines (`docs/design/seller-payout-modes.md`).
