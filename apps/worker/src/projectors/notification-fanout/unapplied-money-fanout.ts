import {
  BOOKS_PAYOUT_RETURN_WORDING,
  GROUP_INVOICE_REFUNDED_WITH_DELIVERY_TEXT,
  type UnappliedMoneyPayload,
  type UnappliedMoneyReason,
  booksPayoutReturnText,
  booksPossiblyLaxOwnText,
  misappliedTransferText,
  possibleSourceText,
} from "@auction/domain";
import type { IEmailService } from "@auction/email";
import { formatMoneyMajor } from "@auction/email";
import { FINANCE_ACCESS, adminRoutes, laxAdminRoutes } from "@auction/types";
import type { IStaffOpsRecipientReader } from "../../interfaces/staff-ops-recipient.reader.js";
import {
  type StaffAlertTarget,
  centsToAmount,
  listStaffAlertTargets,
} from "./notification-fanout-helpers.js";

/** What finance is told happened, for each kind of money we could not apply. */
const SITUATION: Record<UnappliedMoneyReason, string> = {
  invoice_cancelled: "A payment arrived for an invoice that had been cancelled.",
  invoice_refunded: "A payment arrived for an invoice that had already been refunded.",
  invoice_already_paid: "A second payment arrived for an invoice that was already paid.",
  transfer_partially_funded_after_paid:
    "Part of a bank transfer arrived for an invoice that was then paid another way. The transfer is still open with the payment provider. Finance returns it or applies it.",
  amount_mismatch: "A payment arrived for a different amount from the invoice total.",
  group_not_settleable:
    "A payment for several invoices arrived, but they could no longer all be settled by it.",
  group_overpaid:
    "A payment for several invoices received more than its total. The excess is for finance to return or apply.",
  customer_balance_unapplied:
    "Money is left in a buyer's Stripe balance with no open invoice to pay. The amount shown is the balance now, not necessarily what the latest transfer added.",
  paid_not_recorded: "Stripe shows an invoice paid, but the payment has not been recorded here.",
  private_sale_payment_not_applied:
    "Money arrived for a private sale deal that could not take it: its checkout had been ended, or the deal was already paid another way. Return it or apply it.",
  shop_order_paid_after_close:
    "A Shop buyer paid after their order had closed and its prints were released. Nothing was refunded. Open the order in lax admin, then refund the buyer or reinstate the order.",
  shop_order_amount_mismatch:
    "A Shop buyer paid an amount that is not their order's total. Nothing was applied: the order was closed, its prints released and its basket restored. Open the order in lax admin, then refund the buyer or put the order right.",
  shop_order_session_mismatch:
    "A Shop buyer paid in a payment session that is not the one their order was opened with. Nothing was applied: the order is still waiting for payment and no stock changed. Open the order in lax admin, then refund the buyer or put the order right.",
  shop_order_edition_state_invalid:
    "A Shop buyer paid, but the print held for their order was no longer reserved for it (it may have gone to another order). Nothing was applied: the order was closed and its basket restored. Open the order in lax admin, then refund the buyer or find them the print.",
  shop_order_paid_twice:
    "A Shop order that was already paid received a second payment, in a different payment session. Nothing was applied to the order. Open the order in lax admin and refund the second payment.",
  shop_original_paid_twice:
    "An original sold in lax shop that was already paid received a second payment, through its payment link. Nothing was applied to the sale. Find the sale in Shop Admin › Sales and refund the second payment in Stripe.",
  shop_order_paid_while_paused:
    "A Shop buyer paid for an artwork that Zoho says is Sold or Reserved, while its sale was paused. Nothing was applied or fulfilled: the order was closed, its prints released and its basket restored. Open the order in lax admin, then refund the buyer. If staff have said the artwork is not sold, contact the buyer so they can buy it again.",
  shop_order_not_found:
    "A Shop payment arrived for an order that does not exist here. There is no order to open: find the buyer from the Stripe payment shown, then refund them.",
  shop_order_paid_not_confirmed:
    "Stripe shows a Shop buyer's checkout as paid, but the payment could not be read or confirmed, so it was not applied. The order was closed and its prints released. The amount shown is the order's total, not necessarily what Stripe took. Open the order in lax admin, check the payment in Stripe, then refund the buyer or reinstate the order.",
  transfer_applied_to_other_invoice:
    "A bank transfer sent with one invoice's payment reference was applied to a different invoice of the same buyer.",
  books_payment_recorded_by_hand:
    "Zoho Books shows a payment against one of lax's invoices that lax did not send: someone recorded it in Books by hand (a gallery sale, a cheque). Nothing in lax was marked paid. Check the money arrived, then record the payment in lax, or correct Books if it was recorded by mistake.",
  private_sale_refund_after_payout:
    "Money went back to a private sale buyer after the seller's payout included the deal. The seller's payout may need adjusting.",
  private_sale_refund_failed:
    "A refund to a private sale buyer failed or was cancelled, so the buyer has not had that money back and lax still holds it. Refund the buyer again or contact them.",
  private_sale_refund_reversed_after_payout:
    "A refund to a private sale buyer failed and was taken back after the seller's payout included the deal. The seller's payout may need adjusting.",
  group_invoice_refunded_with_delivery: GROUP_INVOICE_REFUNDED_WITH_DELIVERY_TEXT,
  payout_reversal_not_recorded:
    "Stripe took back part of a transfer to a seller, but it could not be recorded against the payout. The money is back with us. Find the payout from the Stripe transfer and put its figures right.",
  payout_reversal_unmatched:
    "Stripe took back part of a transfer to a seller who owes nothing it could clear. The money is back with us and is held on no payout. Decide whether it goes back to the seller or clears a debt.",
  payout_send_stalled:
    "A seller's payout has been sending for longer than a send takes, and sending it again did not finish it. Some transfers may already exist. Open the payout and check it against Stripe before doing anything else.",
  payout_outcome_unknown:
    "A transfer to a seller was asked for, but Stripe's answer was never confirmed and the transfer cannot be found. It may have been made. Check the payout in Stripe before paying it again.",
  payout_late_transfer:
    "Stripe made a transfer to a seller that lax had recorded as refused or never sent. The money has gone to the seller. If the lot was paid by another transfer too, the seller may have been paid twice: check the payout in Stripe.",
  books_payout_reversed: BOOKS_PAYOUT_RETURN_WORDING.books_payout_reversed.happened,
  books_payout_transfer_reversed:
    BOOKS_PAYOUT_RETURN_WORDING.books_payout_transfer_reversed.happened,
  books_payout_money_recovered: BOOKS_PAYOUT_RETURN_WORDING.books_payout_money_recovered.happened,
  seller_bank_payout_failed:
    "A seller's own bank returned a payout from their Stripe account. The money is back in their Stripe balance. Check their bank details with them.",
};

/** What one alert says: the money, the situation and where to look. */
export type UnappliedMoneyAlert = {
  situation: keyof typeof SITUATION;
  /** A hedged pointer to a payment the money might belong to; absent when none is certain enough. */
  possibleSource: string | null;
  paymentId: string | null;
  /** The private sale deal the money belongs to (PS-0012), when it is a deal's. */
  dealReference: string | null;
  /** The Shop order the money was paid for, when it is one's: its id, for the link to lax admin. */
  shopOrderId: string | null;
  reference: string;
  /** Full wording where the task's own details are needed (a transfer, a Books reference). */
  situationText: string | null;
  /** The payout the money came back from, when the task is one's: its panel is the link. */
  payoutId: string | null;
  amountCents: number;
  currency: string;
};

export function alertFromUnappliedMoney(payload: UnappliedMoneyPayload): UnappliedMoneyAlert {
  return {
    situation: payload.reason,
    possibleSource:
      possibleSourceText(payload.possibleGroup ?? null) ?? booksPossiblyLaxOwnText(payload),
    paymentId: payload.paymentId,
    dealReference: payload.privateSaleDealReference ?? null,
    shopOrderId: payload.shopOrderId ?? null,
    situationText:
      payload.reason === "transfer_applied_to_other_invoice"
        ? misappliedTransferText(payload)
        : booksPayoutReturnText(payload),
    payoutId: payload.payoutId ?? null,
    reference:
      payload.privateSaleDealReference ??
      payload.shopOrderReference ??
      payload.accountingReference ??
      payload.stripePaymentIntentId ??
      payload.stripeChargeId ??
      payload.stripeCustomerId ??
      payload.dedupeKey,
    amountCents: payload.amountCents,
    currency: payload.currency,
  };
}

/** The ops inbox is always told, once: skipped only when a recipient already has it. */
function withOpsInbox(
  targets: StaffAlertTarget[],
  opsInbox: string | undefined,
): StaffAlertTarget[] {
  const has = (email: string) => email.trim().toLowerCase() === opsInbox?.trim().toLowerCase();
  if (!opsInbox || targets.some((target) => has(target.to))) return targets;
  return [...targets, { to: opsInbox, firstName: "Ops Team", keySuffix: "admin", snapshot: true }];
}

export async function fanoutUnappliedMoney(options: {
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  emailService: IEmailService;
  adminEmailAddress?: string | undefined;
  webOrigin?: string | undefined;
  /**
   * lax admin's public address: a Shop order's task links to its page there, never to Bid admin.
   * Without it the alert still names lax admin and the order, and carries no link.
   */
  laxAdminUrl?: string | undefined;
  eventId: number;
  alert: UnappliedMoneyAlert;
}): Promise<void> {
  const { alert } = options;
  const origin = (value: string | undefined) => value?.replace(/\/$/, "") ?? "";
  // A Shop order's task is handled in lax admin, on its own origin, never in Bid admin.
  const base = alert.shopOrderId ? origin(options.laxAdminUrl) : origin(options.webOrigin);
  const path = alert.shopOrderId
    ? laxAdminRoutes.orders.order(alert.shopOrderId)
    : alert.dealReference
      ? adminRoutes.privateSales.deal(alert.dealReference)
      : alert.payoutId
        ? adminRoutes.payouts.panel(alert.payoutId)
        : alert.paymentId
          ? adminRoutes.payments.panel(alert.paymentId)
          : adminRoutes.payments.list();
  const amount =
    formatMoneyMajor(centsToAmount(alert.amountCents), alert.currency) ??
    `${alert.currency} ${centsToAmount(alert.amountCents)}`;
  const staff = await listStaffAlertTargets(
    { listRecipients: () => options.staffOpsRecipientReader.listRecipients(FINANCE_ACCESS) },
    options.adminEmailAddress,
  );
  // Returned payout money is also copied to the ops inbox, as an unmatched dispute is.
  const targets = alert.payoutId ? withOpsInbox(staff, options.adminEmailAddress) : staff;
  // A Shop order with no lax admin address has no link to give, and a payment for an order that
  // does not exist has no page to open at all.
  const hasNoPageToOpen =
    alert.situation === "shop_order_not_found" || (alert.shopOrderId !== null && !base);
  for (const target of targets) {
    await options.emailService.enqueue({
      template: "payment-unapplied-money-admin-notice",
      to: target.to,
      ...(target.userId ? { userId: target.userId } : {}),
      ...(target.snapshot ? { recipientResolution: "snapshot" as const } : {}),
      vars: {
        recipientFirstName: target.firstName,
        situation: [alert.situationText ?? SITUATION[alert.situation], alert.possibleSource]
          .filter(Boolean)
          .join(" "),
        amount,
        reference: alert.reference,
        ...(hasNoPageToOpen ? {} : { reviewUrl: `${base}${path}` }),
      },
      category: "transactional",
      idempotencyKey: `payment-unapplied-money-admin-notice:${options.eventId}:${target.keySuffix}`,
    });
  }
}
