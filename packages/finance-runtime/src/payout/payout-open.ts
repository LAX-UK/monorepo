import { parseMoneyToMinorUnits, payoutTotals } from "@auction/domain";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import type { Payout, PayoutLine, PayoutLineKind, PayoutSellerTermsTotals } from "@auction/types";
import { sumDecimal } from "../decimal-money.js";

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
  | { state: "needs_combining"; payouts: Payout[]; takingLines: string[] };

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
  return await resolveOpenPayout(r, legalEntityId);
}

/**
 * The seller's open payout, read under the slot and its row lock (the caller holds the slot). A
 * payout that is open again after being frozen takes back the refund and dispute lines held for the
 * seller meanwhile, here, at the one point every path asks, in the one lock order (slot, then row):
 * the status writes that thaw it take no lock of their own, so a transfer holding the row across a
 * Stripe call can never wait for a slot a run holds while it waits for that row.
 */
export async function resolveOpenPayout(
  r: IPayoutRepository,
  legalEntityId: string,
): Promise<OpenPayoutLookup> {
  const position = await r.findOpenPayoutPosition(legalEntityId);
  if (position.state !== "open") return position;
  const taken = await r.takeBackHeldLines(legalEntityId, position.payout.id);
  if (taken.length === 0) return position;
  return { state: "open", payout: await recomputePayoutTotals(r, position.payout.id) };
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

/** The buyer refund a refund line answers for; a line from before that was recorded, its amount. */
export function buyerRefundAnsweredBy(line: {
  amount: string;
  buyerRefundPence?: number | null;
}): number {
  return line.buyerRefundPence ?? Number(-parseMoneyToMinorUnits(line.amount));
}

/** Kinds of line a payout holds one of per payment: a second charge is added to the first. */
export const AGGREGATED_LINE_KINDS: readonly PayoutLineKind[] = ["refund", "dispute"];

/**
 * Puts a refund, dispute or similar line on a payout that takes lines: added to the payment's line
 * of the same kind there (a payout holds one line per payment and kind), or as a line of its own.
 * The caller works the payout's figures again.
 */
export async function addOrAggregateLine(
  r: IPayoutRepository,
  payoutId: string,
  line: {
    paymentId: string;
    kind: PayoutLineKind;
    amount: string;
    note: string | null;
    sourceEventId?: string | null;
    buyerRefundPence: number | null;
  },
): Promise<PayoutLine | null> {
  if (AGGREGATED_LINE_KINDS.includes(line.kind)) {
    const existing = await r.findLineForPaymentAndKind(payoutId, line.paymentId, line.kind);
    if (existing) {
      return await r.updateLineAmount(
        existing.id,
        sumDecimal([existing.amount, line.amount]),
        line.sourceEventId ?? null,
        line.buyerRefundPence === null
          ? undefined
          : buyerRefundAnsweredBy(existing) + line.buyerRefundPence,
      );
    }
  }
  return await r.insertLine({
    payoutId,
    paymentId: line.paymentId,
    amount: line.amount,
    kind: line.kind,
    createdByUserId: null,
    note: line.note,
    sourceEventId: line.sourceEventId ?? null,
    buyerRefundPence: line.buyerRefundPence,
  });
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
