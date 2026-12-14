import {
  type PlanInput,
  type PlanSale,
  latestAttemptPerTarget,
  minorOfAmount,
  payoutLineBreakdown,
} from "@auction/domain";
import type { SendDisbursement } from "@auction/persistence/interfaces";
import type { Payout, PayoutLine } from "@auction/types";

/**
 * Everything a send reads about a payout before it plans: its lines, its Stripe transfers so far,
 * the charges that fund its sales and what a second person approved. Read without a lock; every
 * decision that moves money is taken again under the payout's lock.
 */
export type SendContext = {
  payout: Payout;
  lines: PayoutLine[];
  /** The Stripe transfers written for the payout so far, oldest first. */
  disbursements: SendDisbursement[];
  /** The Stripe charge of each payment on the payout that has one. */
  chargeOfPayment: ReadonlyMap<string, string>;
  lotLabelOfPayment: ReadonlyMap<string, string>;
  approvedLineIds: ReadonlySet<string>;
  accountId: string | null;
  /** When pay was last pressed: transfers written since then belong to this round of the send. */
  sendRequestedAt: Date | null;
};

/** The target a transfer pays: its sale line, or the extra-payments transfer. */
export const EXTRA_TARGET = "extra";

export const targetOf = (row: Pick<SendDisbursement, "lineId">): string =>
  row.lineId ?? EXTRA_TARGET;

/**
 * Targets a transfer was refused for in this round of the send. A refusal is final until a person
 * presses Retry, which starts a new round: the sweep and the reconcile never send such a line again.
 */
export function refusedThisRound(ctx: SendContext): Set<string> {
  const refused = new Set<string>();
  if (!ctx.sendRequestedAt) return refused;
  const since = ctx.sendRequestedAt;
  for (const row of latestAttemptPerTarget(ctx.disbursements.filter((d) => !d.legacy))) {
    if (row.status === "failed" && row.createdAt >= since) refused.add(targetOf(row));
  }
  return refused;
}

export const LIVE_STATUSES: ReadonlySet<SendDisbursement["status"]> = new Set([
  "pending",
  "created",
  "outcome_unknown",
]);

/** A transfer made by the one-transfer-per-payout path, before per-line transfers existed. */
export const hasLegacyTransfer = (disbursements: ReadonlyArray<SendDisbursement>) =>
  disbursements.some((row) => row.legacy);

/** A transfer is waiting on Stripe's answer (written and not answered, or of unknown outcome). */
export const waitingOnAStripeAnswer = (disbursements: ReadonlyArray<SendDisbursement>) =>
  disbursements.some(
    (row) => !row.legacy && (row.status === "pending" || row.status === "outcome_unknown"),
  );

/** The transfers of the per-line send that exist, are being made or may exist. */
export const liveTransfers = (disbursements: ReadonlyArray<SendDisbursement>) =>
  disbursements.filter((row) => !row.legacy && LIVE_STATUSES.has(row.status));

/** What the seller receives for a sale line, in pence. */
function saleNetMinor(line: PayoutLine): number {
  const split = payoutLineBreakdown({
    kind: line.kind,
    amount: line.amount,
    payment: line.payment ?? null,
  });
  return minorOfAmount(split ? split.net : line.amount);
}

export function salesOf(ctx: SendContext): PlanSale[] {
  return ctx.lines
    .filter((line) => line.kind === "sale")
    .map((line) => ({
      lineId: line.id,
      netMinor: saleNetMinor(line),
      chargeId: line.paymentId ? (ctx.chargeOfPayment.get(line.paymentId) ?? null) : null,
      lotLabel: line.paymentId ? (ctx.lotLabelOfPayment.get(line.paymentId) ?? null) : null,
    }));
}

const AGAINST_SALE_KINDS: ReadonlySet<string> = new Set(["refund", "dispute", "chargeback"]);

export function otherLinesOf(ctx: SendContext): PlanInput["otherLines"] {
  const saleOfPayment = new Map(
    ctx.lines
      .filter((line) => line.kind === "sale" && line.paymentId)
      .map((line) => [line.paymentId as string, line.id]),
  );
  return ctx.lines
    .filter((line) => line.kind !== "sale")
    .map((line) => {
      const against =
        AGAINST_SALE_KINDS.has(line.kind) && line.paymentId
          ? (saleOfPayment.get(line.paymentId) ?? null)
          : null;
      return {
        lineId: line.id,
        amountMinor: minorOfAmount(line.amount),
        approved: ctx.approvedLineIds.has(line.id),
        againstLineId: against,
        recovery: line.kind === "recovery",
      };
    });
}

export function liveAmounts(ctx: SendContext): {
  liveLineTransfers: Map<string, number>;
  liveExtraMinor: number;
} {
  const liveLineTransfers = new Map<string, number>();
  let liveExtraMinor = 0;
  for (const row of liveTransfers(ctx.disbursements)) {
    if (row.lineId) liveLineTransfers.set(row.lineId, row.amountMinor);
    else liveExtraMinor += row.amountMinor;
  }
  return { liveLineTransfers, liveExtraMinor };
}

/** The charges of the sales that still need a transfer: only these are asked of Stripe. */
export function chargesToCheck(ctx: SendContext, sales: ReadonlyArray<PlanSale>): string[] {
  const { liveLineTransfers } = liveAmounts(ctx);
  return [
    ...new Set(
      sales.flatMap((sale) =>
        sale.chargeId && !liveLineTransfers.has(sale.lineId) ? [sale.chargeId] : [],
      ),
    ),
  ];
}
