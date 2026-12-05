import { payoutTotals } from "@auction/domain";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import type { Payout, PayoutSellerTermsTotals } from "@auction/types";

const DEFAULT_CURRENCY = "GBP";

/**
 * Where a seller's open payout stands for a path that wants to add a line to it.
 * - `open`: it takes lines.
 * - `none`: the seller has no scheduled payout; the caller opens one only if it has something to
 *   put on it.
 * - `frozen`: a payout is scheduled but takes no line and loses none (an approval to pay it outside
 *   Stripe is in force, or its last transfer's outcome is unknown).
 * - `needs_combining`: the seller has several scheduled payouts, a leftover from before one open
 *   payout per seller. A run adds nothing until the reviewed backfill has combined them; a refund
 *   or dispute line still goes on the newest, as it always did.
 */
export type OpenPayoutLookup =
  | { state: "open"; payout: Payout }
  | { state: "none" }
  | { state: "frozen"; payout: Payout }
  | { state: "needs_combining"; payouts: Payout[] };

/**
 * Finds the seller's open payout with its row locked. Every path that opens a payout goes through
 * the same slot lock first (after the payment rows, before the payout rows), so two of them never
 * both find none and both create one.
 */
export async function lookupOpenPayout(
  r: IPayoutRepository,
  legalEntityId: string,
): Promise<OpenPayoutLookup> {
  await r.lockOpenPayoutSlot(legalEntityId);
  return await r.findOpenPayoutPosition(legalEntityId);
}

/**
 * Opens a payout for the seller with the figures of the lines about to be put on it, and joins what
 * was held for the seller: refund and dispute lines waiting because the previous payout was
 * frozen. Call it only from the slot lock's holder, after `lookupOpenPayout` said `none`. When held
 * lines joined, the payout's figures are not final: the caller works them again from its lines.
 */
export async function openPayout(
  r: IPayoutRepository,
  input: {
    legalEntityId: string;
    periodStart: Date;
    periodEnd: Date;
    totals: {
      grossAmount: string;
      platformFee: string;
      stripeFee: string;
      netAmount: string;
      sellerTermsTotals: PayoutSellerTermsTotals | null;
    };
  },
): Promise<{ payout: Payout; heldJoined: number }> {
  const created = await r.create({
    legalEntityId: input.legalEntityId,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    ...input.totals,
    currency: DEFAULT_CURRENCY,
  });
  const heldJoined = await r.joinHeldLinesToPayout(input.legalEntityId, created.id);
  return { payout: created, heldJoined };
}

/**
 * Puts a payout's stored figures right: gross, fees and net are its lines added up (held lines are
 * on no payout), and the hammer, commission and VAT totals are its sale lines' snapshots added up.
 * Always worked from the lines, never from the previous totals, so a payout that takes lines over
 * days cannot drift from what it holds.
 */
export async function recomputePayoutTotals(
  r: IPayoutRepository,
  payoutId: string,
): Promise<Payout> {
  const payout = await r.findById(payoutId);
  if (!payout) throw new Error("payout_not_found");
  const lines = await r.listLines(payoutId);
  const totals = payoutTotals(lines, payout.stripeFee);
  return await r.updateTotals(payoutId, {
    grossAmount: totals.gross,
    platformFee: totals.platformFee,
    netAmount: totals.net,
    sellerTermsTotals: await r.sumSellerTermsOfPayout(payoutId),
  });
}
