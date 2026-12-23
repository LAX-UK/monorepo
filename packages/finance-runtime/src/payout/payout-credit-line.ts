import type { IPayoutRepository } from "@auction/persistence/interfaces";
import { recomputePayoutTotals } from "./payout-open.js";

/** Why a reversal waits: Stripe took money back that the seller was not found to owe. */
export const UNMATCHED_REVERSAL_REASON = "Stripe reversal not matched to money owed";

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
  | { placed: "on_payout"; lineId: string }
  | { placed: "held"; lineId: string }
  | { placed: "already_recorded" };

/**
 * Puts a `recovery` credit, which clears money a seller owed, on the payout that carries the debt.
 * The caller holds the seller's slot and has locked the payout; its figures are worked again from
 * its lines.
 */
export async function placeRecoveryCredit(
  r: IPayoutRepository,
  payoutId: string,
  input: CreditLineInput,
): Promise<CreditLinePlacement> {
  if (await r.lineExistsForSourceEvent(input.sourceEventId)) return { placed: "already_recorded" };
  const line = await r.insertLine({
    payoutId,
    paymentId: null,
    amount: input.amount,
    kind: "recovery",
    createdByUserId: input.createdByUserId,
    note: input.note,
    sourceEventId: input.sourceEventId,
  });
  await recomputePayoutTotals(r, payoutId);
  return { placed: "on_payout", lineId: line.id };
}

/**
 * Holds a Stripe reversal that matches nothing the seller owes on no payout at all. It never joins
 * a payout, nets against a balance or opens one by itself: it waits for a finance decision.
 */
export async function holdUnmatchedRecovery(
  r: IPayoutRepository,
  input: CreditLineInput,
): Promise<CreditLinePlacement> {
  if (await r.lineExistsForSourceEvent(input.sourceEventId)) return { placed: "already_recorded" };
  await r.holdLine({
    legalEntityId: input.legalEntityId,
    paymentId: null,
    amount: input.amount,
    kind: "recovery",
    note: input.note,
    sourceEventId: input.sourceEventId,
    cause: "recovery",
    reason: UNMATCHED_REVERSAL_REASON,
  });
  const held = await r.findLineIdBySourceEvent(input.sourceEventId);
  if (!held) throw new Error("payout_credit_line_not_held");
  return { placed: "held", lineId: held };
}
