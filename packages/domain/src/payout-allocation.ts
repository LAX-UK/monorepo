import { poundsLabel } from "./payout-amounts.js";

/**
 * Splits what a payout owes a seller across its Stripe transfers, in whole pence.
 *
 * Public API:
 * - `allocatePayoutNet(input)`: one transfer per sale line, funded by that sale's own payment, plus
 *   at most one transfer for approved extra payments (the only money not tied to a charge). Money
 *   taken off the sales (refunds, dispute losses, negative adjustments, money brought forward) is
 *   shared by each sale's weight, rounded half up, and the pence left over go one each to the
 *   largest sales first, so the transfers add up to the net exactly.
 * - `netMatchesGrossLessFees(figures)`: the payout invariant, net = gross - platform fee - Stripe
 *   fee.
 *
 * A sale with no Stripe charge (`chargeRemainingMinor` null) is refused: Stripe never pays a
 * sale whose buyer paid outside Stripe.
 *
 * Invariant (property-tested): when `ok`, the sum of every transfer equals `netMinor`, no transfer
 * is below zero, and none is more than its sale's charge can still fund.
 */
export type AllocationSale = {
  lineId: string;
  /** What the seller receives for this sale, in pence (zero or more). */
  netMinor: number;
  /**
   * What the sale's charge can still fund (charge less earlier transfers and refunds); `null` when
   * the sale has no Stripe charge (the buyer paid outside Stripe), which Stripe can never pay.
   */
  chargeRemainingMinor: number | null;
  lotLabel?: string | null;
};

/** A line that is not a sale: negative takes money off the sales, positive is an extra payment. */
export type AllocationOtherLine = {
  lineId: string;
  amountMinor: number;
  /** A second person approved this positive line. */
  approved: boolean;
};

export type AllocationInput = {
  sales: ReadonlyArray<AllocationSale>;
  otherLines: ReadonlyArray<AllocationOtherLine>;
};

export type SaleTransfer = {
  lineId: string;
  amountMinor: number;
  /** A transfer of zero is not sent. */
  send: boolean;
};

export type AllocationRefusalCode =
  | "unapproved_extra"
  | "no_source_payment"
  | "charge_too_small"
  | "nothing_to_pay";

export type AllocationRefusal = {
  code: AllocationRefusalCode;
  message: string;
  lineId?: string;
};

export type Allocation =
  | {
      ok: true;
      netMinor: number;
      transfers: SaleTransfer[];
      /** One transfer with no source charge, for the approved extra payments; 0 when none. */
      extraTransferMinor: number;
    }
  | { ok: false; refusal: AllocationRefusal; owedBackMinor?: number };

/** a * b / c rounded half up, for non-negative integers, with no floating point. */
export function mulDivHalfUp(a: number, b: number, c: number): number {
  if (c === 0) return 0;
  const numerator = BigInt(a) * BigInt(b);
  const divisor = BigInt(c);
  return Number((2n * numerator + divisor) / (2n * divisor));
}

type Share = { sale: AllocationSale; share: number };

function bySizeThenId(a: Share, b: Share): number {
  return (
    b.sale.netMinor - a.sale.netMinor ||
    (a.sale.lineId < b.sale.lineId ? -1 : a.sale.lineId > b.sale.lineId ? 1 : 0)
  );
}

/**
 * How much of `deductionMinor` each sale carries (in the order of `sales`); the shares add up to
 * it exactly. Each is rounded half up; the pence left over (or taken back) go one at a time to the
 * largest sales first, within each sale's own net.
 */
function shareDeductions(sales: ReadonlyArray<AllocationSale>, deductionMinor: number): number[] {
  const total = sales.reduce((sum, sale) => sum + sale.netMinor, 0);
  const entries: Share[] = sales.map((sale) => ({
    sale,
    share: mulDivHalfUp(deductionMinor, sale.netMinor, total),
  }));
  let rest = deductionMinor - entries.reduce((sum, entry) => sum + entry.share, 0);
  const order = [...entries].sort(bySizeThenId);
  while (rest !== 0) {
    let moved = false;
    for (const entry of order) {
      if (rest === 0) break;
      if (rest > 0 && entry.share < entry.sale.netMinor) {
        entry.share += 1;
        rest -= 1;
        moved = true;
      } else if (rest < 0 && entry.share > 0) {
        entry.share -= 1;
        rest += 1;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return entries.map((entry) => entry.share);
}

export function allocatePayoutNet(input: AllocationInput): Allocation {
  const unapproved = input.otherLines.find((line) => line.amountMinor > 0 && !line.approved);
  if (unapproved) {
    return {
      ok: false,
      refusal: {
        code: "unapproved_extra",
        message: `A payment of ${poundsLabel(unapproved.amountMinor)} needs a second person to approve`,
        lineId: unapproved.lineId,
      },
    };
  }
  const unsourced = input.sales.find((sale) => sale.chargeRemainingMinor === null);
  if (unsourced) {
    return {
      ok: false,
      refusal: {
        code: "no_source_payment",
        message:
          "A buyer on this payout paid outside Stripe. Pay this seller by bank transfer, or move that lot to the next payout.",
        lineId: unsourced.lineId,
      },
    };
  }
  const salesTotal = input.sales.reduce((sum, sale) => sum + sale.netMinor, 0);
  const deductions = -input.otherLines
    .filter((line) => line.amountMinor < 0)
    .reduce((sum, line) => sum + line.amountMinor, 0);
  const extras = input.otherLines
    .filter((line) => line.amountMinor > 0)
    .reduce((sum, line) => sum + line.amountMinor, 0);
  const netMinor = salesTotal - deductions + extras;
  if (netMinor <= 0) {
    return {
      ok: false,
      refusal: {
        code: "nothing_to_pay",
        message:
          netMinor < 0
            ? `Nothing to pay: the seller owes ${poundsLabel(-netMinor)}`
            : "Nothing to pay on this payout",
      },
      owedBackMinor: Math.max(0, -netMinor),
    };
  }
  // Deductions beyond the sales are met from the extra payments.
  const fromSales = Math.min(deductions, salesTotal);
  const extraTransferMinor = extras - (deductions - fromSales);
  const shares = shareDeductions(input.sales, fromSales);
  const transfers: SaleTransfer[] = [];
  for (const [index, sale] of input.sales.entries()) {
    const amountMinor = sale.netMinor - (shares[index] ?? 0);
    if (sale.chargeRemainingMinor !== null && amountMinor > sale.chargeRemainingMinor) {
      const lot = sale.lotLabel ? `Lot ${sale.lotLabel.replace(/^lot /i, "")}` : "A sale";
      return {
        ok: false,
        refusal: {
          code: "charge_too_small",
          message: `${lot}'s payment can fund only ${poundsLabel(sale.chargeRemainingMinor)} of its ${poundsLabel(amountMinor)}`,
          lineId: sale.lineId,
        },
      };
    }
    transfers.push({ lineId: sale.lineId, amountMinor, send: amountMinor > 0 });
  }
  return { ok: true, netMinor, transfers, extraTransferMinor };
}

export type PayoutFigures = {
  grossMinor: number;
  platformFeeMinor: number;
  stripeFeeMinor: number;
  netMinor: number;
};

/** A payout's net is always its gross less the platform fee and the Stripe fee. */
export function netMatchesGrossLessFees(figures: PayoutFigures): boolean {
  return (
    figures.netMinor === figures.grossMinor - figures.platformFeeMinor - figures.stripeFeeMinor
  );
}
