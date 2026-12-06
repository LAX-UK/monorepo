import type { IPayoutRecoveryRepository, IPayoutRepository } from "@auction/persistence/interfaces";
import type { OpenPayoutLookup } from "./payout-open.js";
import { recomputePayoutTotals } from "./payout-open.js";

const DEFAULT_CURRENCY = "GBP";

/** Why a credit line waits: the seller's payout was being paid, so it takes no line. */
const HELD_WHILE_FROZEN_REASON = "Added while the seller's payout was being paid";

export type CreditLineInput = {
  legalEntityId: string;
  /** Positive pence put on the seller's ledger, as a decimal string. */
  amount: string;
  note: string;
  /** The line's own key (a Stripe reversal ID, or a recovery's): it is put on a ledger once. */
  sourceEventId: string;
  createdByUserId: string | null;
};

export type CreditLinePlacement =
  | { placed: "on_payout"; payoutId: string; lineId: string }
  | { placed: "held"; lineId: string }
  | { placed: "already_recorded" };

/**
 * Puts a credit that clears money a seller owed back (a reversal, or money received) on their
 * ledger: on the open payout (or the newest of several that still take lines), on a new payout when
 * none is open, or held for their next payout while the open one is being paid. Called from the
 * slot's holder with the position `resolveOpenPayout` read, so no second payout is opened and no
 * payout being paid is changed. The payout's figures are worked again from its lines.
 */
export async function placeCreditLine(
  r: IPayoutRepository,
  records: Pick<IPayoutRecoveryRepository, "findLineIdBySourceEvent">,
  position: OpenPayoutLookup,
  input: CreditLineInput,
): Promise<CreditLinePlacement> {
  if (await r.lineExistsForSourceEvent(input.sourceEventId)) return { placed: "already_recorded" };
  const target =
    position.state === "open"
      ? position.payout.id
      : position.state === "needs_combining"
        ? [...position.payouts].reverse().find((p) => position.takingLines.includes(p.id))?.id
        : undefined;
  if (target) {
    const line = await r.insertLine({
      payoutId: target,
      paymentId: null,
      amount: input.amount,
      kind: "reversal",
      createdByUserId: input.createdByUserId,
      note: input.note,
      sourceEventId: input.sourceEventId,
    });
    await recomputePayoutTotals(r, target);
    return { placed: "on_payout", payoutId: target, lineId: line.id };
  }
  if (position.state === "none") {
    const now = new Date();
    const created = await r.create({
      legalEntityId: input.legalEntityId,
      periodStart: new Date(now.getTime() - 1),
      periodEnd: now,
      grossAmount: "0.00",
      platformFee: "0.00",
      stripeFee: "0.00",
      netAmount: "0.00",
      currency: DEFAULT_CURRENCY,
    });
    // What was held for the seller joins the payout just opened, as for every path that opens one.
    await r.joinHeldLinesToPayout(input.legalEntityId, created.id);
    const line = await r.insertLine({
      payoutId: created.id,
      paymentId: null,
      amount: input.amount,
      kind: "reversal",
      createdByUserId: input.createdByUserId,
      note: input.note,
      sourceEventId: input.sourceEventId,
    });
    await recomputePayoutTotals(r, created.id);
    return { placed: "on_payout", payoutId: created.id, lineId: line.id };
  }
  await r.holdLine({
    legalEntityId: input.legalEntityId,
    paymentId: null,
    amount: input.amount,
    kind: "reversal",
    note: input.note,
    sourceEventId: input.sourceEventId,
    cause: "recovery",
    reason: HELD_WHILE_FROZEN_REASON,
  });
  const held = await records.findLineIdBySourceEvent(input.sourceEventId);
  if (!held) throw new Error("payout_credit_line_not_held");
  return { placed: "held", lineId: held };
}
