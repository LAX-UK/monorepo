import { poundsLabel } from "./payout-amounts.js";
import { recoveryBeyondDebt } from "./payout-reversals.js";

/**
 * Splits what a payout owes a seller across its Stripe transfers, in whole pence.
 *
 * Public API:
 * - `allocatePayoutNet(input)`: one transfer per sale line, funded by that sale's own payment, plus
 *   at most one transfer for approved extra payments (the only money not tied to a charge).
 *   Money taken off the sales is applied in this order, with no rounding (every amount is whole
 *   pence):
 *   1. a negative line tied to a sale on this payout (a refund or dispute loss on that lot) comes
 *      off that lot's own transfer first, because that lot's charge is the one that shrank;
 *   2. whatever is left of it, and every negative line tied to no lot on this payout (money
 *      brought forward, negative adjustments), comes off the sales largest first, each taken down
 *      to zero before the next is touched; equal sales are ordered by line id;
 *   3. deductions larger than all the sales are met from the approved extra payments.
 *   A sale still above what its charge can fund after that is refused.
 * - `netMatchesGrossLessFees(figures)`: the payout invariant, net = gross - platform fee - Stripe
 *   fee.
 *
 * A sale with no Stripe charge (`chargeRemainingMinor` null) is refused: Stripe never pays a
 * sale whose buyer paid outside Stripe. Amounts that are not whole pence, or are negative where
 * they cannot be, are refused with `invalid_amount`.
 *
 * When a line is held during a send, call this again with the lines not yet sent.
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
  /** The sale line on this payout a refund or dispute loss belongs to; absent when none. */
  againstLineId?: string | null;
  /**
   * A positive line that clears money the seller owed back (a Stripe reversal, or money received
   * from them). It cancels what the payout deducts and is never paid out; only what exceeds the
   * deductions is an extra payment, and needs approval like one.
   */
  recovery?: boolean;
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
  | "invalid_amount"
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

const isPence = (value: number) => Number.isSafeInteger(value);

function invalid(lineId: string): Allocation {
  return {
    ok: false,
    refusal: {
      code: "invalid_amount",
      message: "An amount on this payout is not a whole number of pence.",
      lineId,
    },
  };
}

function firstInvalid(input: AllocationInput): string | null {
  for (const sale of input.sales) {
    const chargeBad =
      sale.chargeRemainingMinor !== null &&
      (!isPence(sale.chargeRemainingMinor) || sale.chargeRemainingMinor < 0);
    if (!isPence(sale.netMinor) || sale.netMinor < 0 || chargeBad) return sale.lineId;
  }
  for (const line of input.otherLines) {
    if (!isPence(line.amountMinor)) return line.lineId;
  }
  return null;
}

function bySizeThenId(a: { lineId: string; left: number }, b: { lineId: string; left: number }) {
  return b.left - a.left || (a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0);
}

/**
 * Takes the deductions off the sales; returns what each sale has left, and how much of the
 * recovered money cancelled deductions that belong to no sale on this payout.
 */
function applyDeductions(
  sales: ReadonlyArray<AllocationSale>,
  deductions: ReadonlyArray<AllocationOtherLine>,
  recoveredMinor: number,
): { left: Map<string, number>; cancelled: number; poolMinor: number } {
  const left = new Map(sales.map((sale) => [sale.lineId, sale.netMinor]));
  let pool = 0;
  for (const line of deductions) {
    const amount = -line.amountMinor;
    const own = line.againstLineId ? left.get(line.againstLineId) : undefined;
    if (own === undefined || !line.againstLineId) {
      pool += amount;
      continue;
    }
    const taken = Math.min(own, amount);
    left.set(line.againstLineId, own - taken);
    pool += amount - taken;
  }
  // Recovered money cancels what the seller owes from earlier payouts, before the sales pay for it.
  const poolMinor = pool;
  const cancelled = recoveredMinor - recoveryBeyondDebt(recoveredMinor, pool);
  pool -= cancelled;
  const order = sales.map((sale) => ({ lineId: sale.lineId, left: left.get(sale.lineId) ?? 0 }));
  for (const entry of order.sort(bySizeThenId)) {
    if (pool === 0) break;
    const taken = Math.min(entry.left, pool);
    left.set(entry.lineId, entry.left - taken);
    pool -= taken;
  }
  return { left, cancelled, poolMinor };
}

export function allocatePayoutNet(input: AllocationInput): Allocation {
  const bad = firstInvalid(input);
  if (bad !== null) return invalid(bad);
  const unapproved = input.otherLines.find(
    (line) => line.amountMinor > 0 && !line.recovery && !line.approved,
  );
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
  const negatives = input.otherLines.filter((line) => line.amountMinor < 0);
  const deductions = -negatives.reduce((sum, line) => sum + line.amountMinor, 0);
  const recoveries = input.otherLines.filter((line) => line.amountMinor > 0 && line.recovery);
  const recoveredMinor = recoveries.reduce((sum, line) => sum + line.amountMinor, 0);
  const { left, cancelled, poolMinor } = applyDeductions(input.sales, negatives, recoveredMinor);
  // Recovered money beyond what the payout deducts would be paid to the seller: an extra payment.
  const recoveryExcess = recoveryBeyondDebt(recoveredMinor, poolMinor);
  const unapprovedExcess = recoveryExcess > 0 ? recoveries.find((line) => !line.approved) : null;
  if (unapprovedExcess) {
    return {
      ok: false,
      refusal: {
        code: "unapproved_extra",
        message: `A payment of ${poundsLabel(recoveryExcess)} needs a second person to approve`,
        lineId: unapprovedExcess.lineId,
      },
    };
  }
  const extras =
    input.otherLines
      .filter((line) => line.amountMinor > 0 && !line.recovery)
      .reduce((sum, line) => sum + line.amountMinor, 0) + recoveryExcess;
  const owedAfterRecovery = deductions - cancelled;
  const netMinor = salesTotal - owedAfterRecovery + extras;
  if (!isPence(netMinor)) return invalid("");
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
  const extraTransferMinor = extras - Math.max(0, owedAfterRecovery - salesTotal);
  const transfers: SaleTransfer[] = [];
  for (const sale of input.sales) {
    const amountMinor = left.get(sale.lineId) ?? 0;
    if (sale.chargeRemainingMinor !== null && amountMinor > sale.chargeRemainingMinor) {
      const lot = sale.lotLabel ? `Lot ${sale.lotLabel.replace(/^lot /i, "")}` : "A sale";
      const that = sale.lotLabel ? sale.lotLabel : "that lot";
      return {
        ok: false,
        refusal: {
          code: "charge_too_small",
          message: `${lot}'s payment can fund only ${poundsLabel(sale.chargeRemainingMinor)} of its ${poundsLabel(amountMinor)}. Check the refund on ${that}, or move it to the next payout.`,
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
