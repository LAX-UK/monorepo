/**
 * Money that reached us but could not be applied to an invoice. It is never refunded
 * automatically: finance gets a task and an alert, and decides (reinstate, refund, or apply).
 */
export const UNAPPLIED_MONEY_EVENT = "payment.unapplied_money_received";
/** Recorded when that money is refunded in full, which closes the finance task. */
export const UNAPPLIED_MONEY_RESOLVED_EVENT = "payment.unapplied_money_resolved";
/**
 * Recorded under a task's key when Stripe reports any refund of its charge (in part, pending or
 * in full). A part refund leaves the task open, so this marker is what tells a re-invoice that the
 * money is no longer all there to apply.
 */
export const UNAPPLIED_MONEY_REFUND_SEEN_EVENT = "payment.unapplied_money_refund_seen";

/**
 * What Stripe says of the refunds of one charge, in pence: what has gone back (succeeded
 * refunds) and what is still pending or needs action. A refund that failed or was cancelled is in
 * neither: it returned nothing and blocks nothing.
 */
export type UnappliedRefundFigures = { refundedPence: number; unsettledPence: number };

/** How far the refunds of a task's charge have got, for the money the task holds. */
export type UnappliedRefundStanding =
  /** Nothing went back and nothing is on its way (no refund, or every one failed). */
  | "none"
  /** A refund is still pending: it may yet go through, so the money is not all there to apply. */
  | "pending"
  /** Part of the money went back, none is pending: the rest can still be refunded. */
  | "part"
  /** The whole amount went back. */
  | "whole";

/** The one rule that reads refund figures, shared by the webhook marker and the Stripe read. */
export function unappliedRefundStanding(
  figures: UnappliedRefundFigures,
  amountPence: number,
): UnappliedRefundStanding {
  if (figures.refundedPence >= amountPence && figures.refundedPence > 0) return "whole";
  if (figures.unsettledPence > 0) return "pending";
  if (figures.refundedPence > 0) return "part";
  return "none";
}

export const UNAPPLIED_MONEY_REASONS = [
  /**
   * The invoice was cancelled before this money arrived. Finance reinstates or refunds it from
   * the closed-payment item; recording it here keeps its refund away from the seller's payout.
   */
  "invoice_cancelled",
  /** The invoice was refunded before this money arrived. */
  "invoice_refunded",
  /** The invoice was already paid, by other money (a second checkout, or single and group). */
  "invoice_already_paid",
  /**
   * A bank transfer for an invoice arrived in part while the invoice was paid another way, so the
   * checkout holding it could not be closed. Finance returns or applies the part payment.
   */
  "transfer_partially_funded_after_paid",
  /** Stripe took a different amount from the invoice total. */
  "amount_mismatch",
  /** A "Pay several" payment arrived but its invoices could no longer all be settled. */
  "group_not_settleable",
  /** A "Pay several" payment is known to have received more than its own total. */
  "group_overpaid",
  /** A bank transfer landed in the buyer's Stripe balance with no open invoice to apply it to. */
  "customer_balance_unapplied",
  /** Stripe shows the invoice paid, but this process cannot record the payment itself. */
  "paid_not_recorded",
  /**
   * Money arrived for a private sale deal's payment that could no longer take it: its checkout had
   * been ended, or the deal was already paid another way (a transfer finance recorded).
   */
  "private_sale_payment_not_applied",
  /**
   * Money went back to a private sale buyer after the seller's payout included the deal, so the
   * payout may need adjusting. The amount is what went back in this report.
   */
  "private_sale_refund_after_payout",
  /**
   * A refund to a private sale buyer failed or was cancelled at the payment provider, so the buyer
   * has not had that money back. The deal's payment is paid again by that amount; finance refunds
   * the buyer again or contacts them. The amount is what was taken back in this report.
   */
  "private_sale_refund_failed",
  /**
   * A refund to a private sale buyer that the payment provider reported failed or cancelled was
   * taken back, and the seller's payout already included the deal, so the payout may need
   * adjusting. The amount is what was taken back in this report.
   */
  "private_sale_refund_reversed_after_payout",
  /**
   * A Shop buyer's payment arrived after their order had been closed (expired, cancelled or
   * failed) and its prints released. Nothing is refunded automatically: finance decides.
   */
  "shop_order_paid_after_close",
  /** A Shop buyer paid an amount that is not their order's total. Nothing was applied and the order was closed. */
  "shop_order_amount_mismatch",
  /** A Shop buyer paid in a payment session that is not the one their order was opened with. */
  "shop_order_session_mismatch",
  /** A Shop buyer paid, but the print held for their order was no longer reserved for it. */
  "shop_order_edition_state_invalid",
  /** A Shop order that was already paid received a second payment, in another session. */
  "shop_order_paid_twice",
  /**
   * A Shop buyer paid for an artwork Zoho says is Sold or Reserved (an open "Needs attention" item
   * paused its money) before or while they were paying. Nothing was fulfilled and the order was
   * closed; finance refunds the buyer; if staff say it is not sold, the buyer is asked to buy it again.
   */
  "shop_order_paid_while_paused",
  /**
   * An original sold directly in LAX Shop that was already paid received a second payment, in
   * another Checkout Session of its Payment Link. Nothing was applied to the sale.
   */
  "shop_original_paid_twice",
  /** A Shop buyer paid for an order that does not exist here (live mode only). */
  "shop_order_not_found",
  /**
   * Stripe shows a Shop buyer's checkout as paid, but the payment could not be read or confirmed
   * by the time the order's hold had run its longest, so it was not applied and the order closed.
   */
  "shop_order_paid_not_confirmed",
  /**
   * A bank transfer sent with one invoice's payment reference was applied by the payment provider
   * to another open payment of the same buyer. Nothing is lost; finance checks both invoices.
   */
  "transfer_applied_to_other_invoice",
  /**
   * Zoho Books shows a payment against one of LAX's invoices that LAX never sent: staff recorded
   * it in Books by hand (a gallery sale, a cheque). The nightly status check found it. Nothing in
   * LAX was marked paid: finance checks the money arrived and records it in LAX, or corrects Books.
   */
  "books_payment_recorded_by_hand",
  /**
   * An invoice of a combined payment that also charged courier delivery was refunded. The
   * courier charge is not refunded with it and the seller's payout moves only by the invoice:
   * finance reconciles the two (refund the courier separately if it should go back, check Books).
   * The amount is the invoice's refunded total so far; one task per increase of that total.
   */
  "group_invoice_refunded_with_delivery",
  /**
   * Stripe reversed part of a transfer to a seller, but the reversal could not be recorded against
   * the payout (the transfer is unknown here, or its figures do not add up). The money is back with
   * us; finance finds the payout and puts it right. The amount is the reversal's.
   */
  "payout_reversal_not_recorded",
  /**
   * Stripe reversed part of a transfer to a seller who owes nothing it could clear. The money is
   * back with us and held on no payout; finance decides whether it goes back to the seller or
   * clears a debt. The amount is what was left unmatched.
   */
  "payout_reversal_unmatched",
  /**
   * A seller's payout has been in `sending` for longer than a send takes and sending it again did
   * not finish it. Some transfers may exist. Open the payout and check it against Stripe. One task
   * a day while it stays stuck.
   */
  "payout_send_stalled",
  /**
   * A transfer to a seller was asked for and Stripe's answer was never confirmed, and it still
   * cannot be found. It may have been made. Check the payout in Stripe before paying it again.
   */
  "payout_outcome_unknown",
  /**
   * A seller's own bank returned a payout from their Stripe account. The money is back in their
   * Stripe balance. Check the bank details with the seller.
   */
  "seller_bank_payout_failed",
  /**
   * Stripe reported a transfer to a seller that LAX had recorded as refused or never sent. The money
   * has gone to the seller. Where another transfer is live for the same lot it was not recorded
   * against the payout, and finance decides what to do about the second one.
   */
  "payout_late_transfer",
  /**
   * Staff marked a seller payout reversed after Zoho Books had recorded it as paid. No document
   * reverses it in Books: finance settles it there by hand. The amount is what was booked as paid.
   */
  "books_payout_reversed",
  /**
   * Stripe took back part or all of a transfer of a payout Zoho Books had recorded as paid.
   * Finance settles it in Books by hand. One task per reversal, with the reversal's amount.
   */
  "books_payout_transfer_reversed",
  /**
   * A seller paid money back by other means after Zoho Books had recorded a payout to them as
   * paid. Finance records it in Books by hand. The amount is what the seller paid.
   */
  "books_payout_money_recovered",
] as const;

export type UnappliedMoneyReason = (typeof UNAPPLIED_MONEY_REASONS)[number];

/**
 * Money that reached an invoice's payment after the invoice was cancelled by a buyer default: at
 * its own amount (`invoice_cancelled`) or at another (`amount_mismatch`, which the payment webhook
 * checks before the status). A re-invoice reads and applies both.
 */
export const UNAPPLIED_MONEY_LATE_AFTER_CANCEL: readonly UnappliedMoneyReason[] = [
  "invoice_cancelled",
  "amount_mismatch",
];

/**
 * Reasons that close once the money is captured for its invoice (recorded, reinstated, or applied
 * to a re-invoice). Every late-money reason is in it, so applied money never leaves its task open.
 */
export const UNAPPLIED_MONEY_CLOSED_BY_CAPTURE: readonly UnappliedMoneyReason[] = [
  "paid_not_recorded",
  ...UNAPPLIED_MONEY_LATE_AFTER_CANCEL,
];

/** Reasons finance handles from another inbox item (the closed-payment item), not this one. */
export const UNAPPLIED_MONEY_HANDLED_ELSEWHERE: readonly UnappliedMoneyReason[] = [
  "invoice_cancelled",
];

export type UnappliedMoney = {
  reason: UnappliedMoneyReason;
  paymentId: string | null;
  paymentGroupId: string | null;
  stripePaymentIntentId: string | null;
  stripeChargeId: string | null;
  /** Stripe customer, for money sitting in a customer balance. */
  stripeCustomerId: string | null;
  /**
   * A guess, never a fact: the one recent bank-transfer payment of the buyer's account this
   * balance might belong to. Set only when exactly one fits; finance checks before acting.
   */
  possibleGroup?: { id: string; status: "open" | "processing" | "paid" } | null;
  /** The Stripe event that reported money with no intent or charge (a balance credit). */
  stripeEventId?: string | null;
  /** The private sale deal and its payment the money belongs to, when it is a deal's. */
  privateSaleDealId?: string | null;
  /** What staff quote for that deal (PS-0012), so the alert says which deal. */
  privateSaleDealReference?: string | null;
  privateSaleDealPaymentId?: string | null;
  /** The Shop order the money was paid for (its id and the reference the buyer quotes). */
  shopOrderId?: string | null;
  shopOrderReference?: string | null;
  /** The original sold directly in the Shop the money was paid for, when it is one's. */
  shopOriginalSaleId?: string | null;
  /** The Checkout Session the buyer paid in. */
  shopCheckoutSessionId?: string | null;
  /** The provider's ledger entry that applied the money: one task per entry. */
  cashBalanceTransactionId?: string | null;
  /** The reference the sender quoted on a transfer that was applied to another payment. */
  transferReference?: string | null;
  /** The payment (or combined payment) that reference was issued for, when it is known. */
  intendedPaymentId?: string | null;
  intendedPaymentGroupId?: string | null;
  /**
   * A payment recorded in Books by hand: its key
   * (`books:<organisation>:<Books payment id>:<LAX invoice reference>`), the
   * LAX reference of the invoice Books shows it against, and how Books says it was paid.
   */
  booksPaymentKey?: string | null;
  accountingReference?: string | null;
  booksPaymentMode?: string | null;
  booksPaymentDate?: string | null;
  /**
   * The Books payment was held back for days while a LAX payment on the same invoice stayed
   * unresolved, then reported anyway: it may be LAX's own payment whose LAX record is unresolved.
   */
  booksPossiblyLaxOwn?: boolean | null;
  /**
   * Payout money returned after Books recorded the payout as paid: the payout, its seller and the
   * Stripe transfer the money came back from, when there is one.
   */
  payoutId?: string | null;
  payoutSellerLegalEntityId?: string | null;
  stripeTransferId?: string | null;
  /**
   * An invoice refund on a combined payment with courier delivery: the invoice's payment and its
   * refunded total in pence (`<paymentId>:<pence>`), so each increase is one task.
   */
  invoiceRefundKey?: string | null;
  amountCents: number;
  currency: string;
};

export type UnappliedMoneyPayload = UnappliedMoney & { dedupeKey: string };

/**
 * What finance reads about the payment a balance might belong to, worded by the payment's state.
 * A hedge, never a fact: the email and the work inbox both show it, so the words live here.
 */
export function possibleSourceText(
  group: NonNullable<UnappliedMoney["possibleGroup"]> | null,
): string | null {
  if (!group) return null;
  const ref = `PG-${group.id.slice(0, 8).toUpperCase()}`;
  return group.status === "paid"
    ? `Possible overpayment of payment ${ref}. Check before acting.`
    : `May belong to the unpaid payment ${ref}. Check before acting.`;
}

/**
 * One finance task per piece of money: the same intent (or balance credit) reported again, by a
 * webhook replay or a second cron run, has the same key and raises nothing new.
 */
export function unappliedMoneyDedupeKey(money: UnappliedMoney): string {
  const reference =
    money.invoiceRefundKey ??
    money.booksPaymentKey ??
    money.cashBalanceTransactionId ??
    money.stripePaymentIntentId ??
    money.stripeChargeId ??
    money.shopCheckoutSessionId ??
    money.stripeEventId ??
    money.paymentGroupId ??
    money.paymentId ??
    "unknown";
  return `${money.reason}:${reference}`;
}

/**
 * The aggregate a task's events are recorded against, so the "received" event and the "resolved"
 * event that closes it sit on one audit trail: the payment, else the payment group, else the
 * task's own key (money that belongs to neither, such as a Shop order's).
 */
export function unappliedMoneyAggregate(
  money: Pick<UnappliedMoney, "paymentId" | "paymentGroupId">,
  dedupeKey: string,
): { aggregateType: "payment" | "payment_group"; aggregateId: string } {
  return {
    aggregateType: money.paymentId ? "payment" : "payment_group",
    aggregateId: money.paymentId ?? money.paymentGroupId ?? dedupeKey,
  };
}

export function unappliedMoneyPayload(money: UnappliedMoney): UnappliedMoneyPayload {
  return {
    ...money,
    currency: money.currency.toUpperCase(),
    dedupeKey: unappliedMoneyDedupeKey(money),
  };
}

const shortRef = (prefix: string, id: string) => `${prefix}-${id.slice(0, 8).toUpperCase()}`;

function paymentLabel(paymentId: string | null | undefined, groupId: string | null | undefined) {
  if (paymentId) return `invoice ${shortRef("PAY", paymentId)}`;
  if (groupId) return `combined payment ${shortRef("PG", groupId)}`;
  return null;
}

/**
 * What finance reads about a bank transfer applied to a different invoice than its reference
 * names, worded without naming the payment provider. Either invoice may be unknown (a reference
 * issued before references were kept), and is then described, never guessed.
 */
export function misappliedTransferText(
  money: Pick<
    UnappliedMoney,
    | "paymentId"
    | "paymentGroupId"
    | "intendedPaymentId"
    | "intendedPaymentGroupId"
    | "transferReference"
  >,
): string {
  const intended =
    paymentLabel(money.intendedPaymentId, money.intendedPaymentGroupId) ?? "another invoice";
  const received =
    paymentLabel(money.paymentId, money.paymentGroupId) ?? "a different invoice of the same buyer";
  const quoted = money.transferReference ? ` (reference ${money.transferReference})` : "";
  return `A bank transfer sent with ${intended}'s payment reference${quoted} was applied to ${received}. The money is not lost, but it is recorded against the wrong invoice. Check both invoices and move the payment if needed.`;
}

/**
 * The hedge on a Books payment reported only after a long hold: finance checks the unresolved LAX
 * payment first, so LAX's own payment is not recorded twice. Null for any other task. "3 days"
 * is the status check's hold-back limit (`BOOKS_PAYMENT_HOLD_BACK_LIMIT_MS` in accounting-domain).
 */
export function booksPossiblyLaxOwnText(
  money: Pick<UnappliedMoney, "reason" | "booksPossiblyLaxOwn">,
): string | null {
  if (money.reason !== "books_payment_recorded_by_hand" || money.booksPossiblyLaxOwn !== true) {
    return null;
  }
  return "Possibly LAX's own payment: a LAX payment on this invoice has been unresolved for more than 3 days. Check that unresolved LAX payment on the accounting attention list first; if this is it, resolve it there and close this task.";
}

/** What finance reads about an invoice refunded on a combined payment that also paid a courier. */
export const GROUP_INVOICE_REFUNDED_WITH_DELIVERY_TEXT =
  "An invoice on a combined payment that also paid for courier delivery was refunded. The courier charge was not refunded with it. Decide whether the courier charge should go back too (refund it from the lot's fulfilment), then check the invoice and the delivery in Books.";

/** The three ways payout money comes back after Books recorded the payout as paid. */
export const BOOKS_PAYOUT_RETURN_WORDING = {
  books_payout_reversed: {
    title: "Reversed payout still paid in Books",
    happened: "A seller payout was marked reversed after Zoho Books recorded it as paid.",
  },
  books_payout_transfer_reversed: {
    title: "Transfer taken back after Books payment",
    happened:
      "Stripe took back part or all of a transfer to a seller after Zoho Books recorded the payout as paid.",
  },
  books_payout_money_recovered: {
    title: "Seller money returned after Books payment",
    happened: "A seller paid money back after Zoho Books recorded a payout to them as paid.",
  },
} as const satisfies Partial<Record<UnappliedMoneyReason, { title: string; happened: string }>>;

function booksPayoutReturnWording(reason: UnappliedMoneyReason) {
  return reason in BOOKS_PAYOUT_RETURN_WORDING
    ? BOOKS_PAYOUT_RETURN_WORDING[reason as keyof typeof BOOKS_PAYOUT_RETURN_WORDING]
    : null;
}

/**
 * What finance reads about payout money returned after Books recorded the payout as paid, or null
 * for any other task. The seller is named only where the reader can look the name up.
 */
export function booksPayoutReturnText(
  money: Pick<UnappliedMoney, "reason" | "stripeTransferId" | "accountingReference">,
  sellerName: string | null = null,
): string | null {
  const wording = booksPayoutReturnWording(money.reason);
  if (!wording) return null;
  return [
    sellerName ? `Seller: ${sellerName}.` : null,
    wording.happened,
    money.stripeTransferId ? `Stripe transfer ${money.stripeTransferId}.` : null,
    money.accountingReference ? `Books payment ${money.accountingReference}.` : null,
    "Nothing was changed in Books. Record it there by hand, then mark this handled.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** What the work inbox shows for an open task: its title and the line that says what to check. */
export function unappliedMoneyWorkItemWording(
  money: Pick<
    UnappliedMoney,
    | "reason"
    | "possibleGroup"
    | "paymentId"
    | "paymentGroupId"
    | "intendedPaymentId"
    | "intendedPaymentGroupId"
    | "transferReference"
    | "booksPossiblyLaxOwn"
    | "stripeTransferId"
    | "accountingReference"
  >,
  sellerName: string | null = null,
): { title: string; hint: string | null } {
  const payoutReturn = booksPayoutReturnWording(money.reason);
  if (payoutReturn) {
    return { title: payoutReturn.title, hint: booksPayoutReturnText(money, sellerName) };
  }
  if (money.reason === "transfer_applied_to_other_invoice") {
    return {
      title: "Bank transfer applied to another invoice",
      hint: misappliedTransferText(money),
    };
  }
  if (money.reason === "group_invoice_refunded_with_delivery") {
    return {
      title: "Invoice refunded on a payment that included courier delivery",
      hint: GROUP_INVOICE_REFUNDED_WITH_DELIVERY_TEXT,
    };
  }
  return {
    title: "Money received that could not be applied",
    hint: possibleSourceText(money.possibleGroup ?? null) ?? booksPossiblyLaxOwnText(money),
  };
}
