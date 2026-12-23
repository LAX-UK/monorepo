import type {
  PrivateSaleDeal,
  PrivateSaleDealPayment,
  PrivateSaleDealSellerRefund,
} from "@auction/types";
import { sellerClawbackPence } from "../seller-payout.js";
import { computeDealMoney } from "./money.js";

/** What the buyer is charged: the price plus any buyer's fee. `null` until a price is agreed. */
export function dealPaymentDueMinor(
  deal: Pick<PrivateSaleDeal, "priceMinor" | "buyerFeeBps">,
): number | null {
  if (deal.priceMinor === null) return null;
  return computeDealMoney({
    priceMinor: deal.priceMinor,
    buyerFeeBps: deal.buyerFeeBps,
    sellerCommissionBps: null,
    costsMinor: 0,
  }).totalDueMinor;
}

export type DealPayoutAmounts = {
  /** The price, which is what the payout line settles. */
  grossMinor: number;
  commissionMinor: number;
  costsMinor: number;
  /** The commission and the agreed costs, taken from the price. */
  deductionsMinor: number;
  netMinor: number;
};

/**
 * What the seller receives for a deal: the price less the commission and the agreed costs. The
 * buyer's fee is LAX's own revenue and never part of the seller's side. `null` while the price or
 * the commission is not set, so a payout is never worked out from a guess.
 */
export function dealPayoutAmounts(
  deal: Pick<PrivateSaleDeal, "priceMinor" | "sellerCommissionBps" | "costsMinor">,
): DealPayoutAmounts | null {
  if (deal.priceMinor === null || deal.sellerCommissionBps === null) return null;
  const money = computeDealMoney({
    priceMinor: deal.priceMinor,
    buyerFeeBps: 0,
    sellerCommissionBps: deal.sellerCommissionBps,
    costsMinor: deal.costsMinor,
  });
  const commissionMinor = money.sellerCommissionMinor ?? 0;
  return {
    grossMinor: money.priceMinor,
    commissionMinor,
    costsMinor: money.costsMinor,
    deductionsMinor: commissionMinor + money.costsMinor,
    netMinor: money.netToSellerMinor ?? 0,
  };
}

/**
 * What a part refund to the buyer before the payout takes from the seller, by the rule a lot sale
 * follows (`sellerClawbackPence`): the seller's net in the same share as the refund is of the whole
 * payment, buyer's fee included. A refund of the fee alone therefore also charges the seller a
 * share, and LAX bears the same share of the commission and costs. `0` when nothing was refunded.
 */
export function dealRefundChargeMinor(input: {
  netMinor: number;
  paymentMinor: number;
  refundedMinor: number;
}): number {
  return sellerClawbackPence({
    sellerNetPence: Math.max(0, input.netMinor),
    paymentPence: input.paymentMinor,
    buyerRefundedPence: input.refundedMinor,
  });
}

/**
 * What the seller is charged for the part refund recorded on the deal's paid payment, and what they
 * receive after it: the one figure the payout run, the seller's view and the staff record share.
 * `null` until a part refund is recorded, or while the seller's net is not known.
 */
export function dealSellerRefund(input: {
  netMinor: number | null;
  payment: Pick<PrivateSaleDealPayment, "status" | "amountMinor" | "refundedMinor"> | null;
}): PrivateSaleDealSellerRefund | null {
  const { netMinor, payment } = input;
  if (netMinor === null || !payment || payment.status !== "paid" || payment.refundedMinor <= 0) {
    return null;
  }
  const chargeMinor = dealRefundChargeMinor({
    netMinor,
    paymentMinor: payment.amountMinor,
    refundedMinor: payment.refundedMinor,
  });
  return chargeMinor > 0 ? { chargeMinor, netAfterRefundMinor: netMinor - chargeMinor } : null;
}
