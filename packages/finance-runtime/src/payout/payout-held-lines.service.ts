import {
  type FreezeFacts,
  type MoveRefusal,
  evaluateMoveBack,
  evaluateMoveToNextPayout,
} from "@auction/domain";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import type { Payout } from "@auction/types";
import type { PayoutSettlementDeps } from "./payout-helpers.js";
import { recomputePayoutTotals } from "./payout-open.js";

/**
 * Moving a lot's sale out of the seller's open payout to wait for their next one, and back.
 *
 * A held line is on no payout, so no payout's figures count it; it keeps its pay-by date wherever it
 * goes. A sale moves with every refund or dispute line for the same payment that is on the payout,
 * because those net with it and a payout holding the charge without the sale would be wrong. The
 * merged domain rules decide whether a move is allowed; this only reads the facts and does it.
 *
 * Locks are taken in the order every other path takes them: the payment, then the seller's payout
 * slot, then the payout row.
 */
export type MoveToNextPayoutInput = {
  payoutId: string;
  lineId: string;
  reason: string;
  actorUserId: string;
};

export type MoveHeldLineBackInput = {
  lineId: string;
  reason: string;
  actorUserId: string;
};

export type HeldLineRefusal =
  | MoveRefusal
  | { code: "not_found"; message: string }
  | { code: "not_a_lot_sale"; message: string };

export type HeldLineMoveResult =
  | {
      ok: true;
      /** The lines that moved: the sale and the lines for the same payment that go with it. */
      lineIds: string[];
      /** The payout whose figures changed (the one the lot left, or the one it joined). */
      payout: Payout;
    }
  | { ok: false; refusal: HeldLineRefusal };

const notFound = { code: "not_found", message: "That lot is not on a payout." } as const;
const notALotSale = {
  code: "not_a_lot_sale",
  message: "Only a lot's sale can be moved to the next payout.",
} as const;

function refuse(refusal: HeldLineRefusal): HeldLineMoveResult {
  return { ok: false, refusal };
}

export async function moveLineToNextPayout(
  deps: PayoutSettlementDeps,
  input: MoveToNextPayoutInput,
): Promise<HeldLineMoveResult> {
  const { transactionRunner: runner, domainEventSink: sink } = deps;
  if (!runner) throw new Error("payout_transactions_not_configured");
  return await runner.runInTransaction(async (tx) => {
    const r = deps.payoutRepoForTx(tx);
    const line = await r.findLineLocation(input.lineId);
    if (!line) return refuse(notFound);
    if (line.kind !== "sale" || line.paymentId === null) return refuse(notALotSale);
    // The payment first, then the seller's payout slot, then the payout: the order every path uses.
    await r.lockPayment(line.paymentId);
    await r.lockOpenPayoutSlot(line.legalEntityId);
    const payout = await r.findPayoutFreezeFacts(input.payoutId);
    if (!payout) return refuse(notFound);
    const disbursements = await r.listDisbursementsOfPayout(input.payoutId);
    const decision = evaluateMoveToNextPayout({
      payout: freezeFactsOf(payout),
      lineId: input.lineId,
      lineOnThisPayout: line.payoutId === input.payoutId,
      disbursements,
      reason: input.reason,
    });
    if (!decision.ok) return refuse(decision.refusal);
    const lineIds = await r.holdLinesOfPayment({
      payoutId: input.payoutId,
      paymentId: line.paymentId,
      legalEntityId: payout.legalEntityId,
      cause: "staff",
      reason: input.reason.trim(),
    });
    const after = await recomputePayoutTotals(r, input.payoutId);
    await sink?.withTx(tx).publish({
      aggregateType: "payout",
      aggregateId: input.payoutId,
      eventType: "payout.line_deferred",
      payload: {
        lineId: input.lineId,
        paymentId: line.paymentId,
        movedLineIds: lineIds,
        reason: input.reason.trim(),
        netBefore: payout.netAmount,
        netAfter: after.netAmount,
      },
      actorUserId: input.actorUserId,
      actingLegalEntityId: payout.legalEntityId,
    });
    return { ok: true, lineIds, payout: after };
  });
}

export async function moveHeldLineBack(
  deps: PayoutSettlementDeps,
  input: MoveHeldLineBackInput,
): Promise<HeldLineMoveResult> {
  const { transactionRunner: runner, domainEventSink: sink } = deps;
  if (!runner) throw new Error("payout_transactions_not_configured");
  return await runner.runInTransaction(async (tx) => {
    const r = deps.payoutRepoForTx(tx);
    const line = await r.findLineLocation(input.lineId);
    if (!line) return refuse(notFound);
    if (line.kind !== "sale" || line.paymentId === null) return refuse(notALotSale);
    const seller = line.heldLegalEntityId ?? line.legalEntityId;
    await r.lockPayment(line.paymentId);
    await r.lockOpenPayoutSlot(seller);
    const position = await r.findOpenPayoutPosition(seller);
    const open = openPayoutFacts(position);
    const facts = await r.findPaymentOpenFacts(line.paymentId);
    const decision = evaluateMoveBack({
      line: { payoutId: line.payoutId, heldFor: line.heldLegalEntityId },
      reason: input.reason,
      openPayout: open,
      disputeOpen: facts.disputeOpen,
      refundOpen: facts.refundOpen,
    });
    if (!decision.ok) return refuse(decision.refusal);
    if (position.state !== "open") return refuse(notFound);
    const netBefore = position.payout.netAmount;
    const lineIds = await r.joinHeldLinesOfPayment({
      legalEntityId: seller,
      paymentId: line.paymentId,
      payoutId: position.payout.id,
    });
    const after = await recomputePayoutTotals(r, position.payout.id);
    await sink?.withTx(tx).publish({
      aggregateType: "payout",
      aggregateId: position.payout.id,
      eventType: "payout.line_returned",
      payload: {
        lineId: input.lineId,
        paymentId: line.paymentId,
        movedLineIds: lineIds,
        reason: input.reason.trim(),
        netBefore,
        netAfter: after.netAmount,
      },
      actorUserId: input.actorUserId,
      actingLegalEntityId: seller,
    });
    return { ok: true, lineIds, payout: after };
  });
}

function freezeFactsOf(payout: {
  status: FreezeFacts["status"];
  failureReason: string | null;
  outsideStripeApproved: boolean;
}): FreezeFacts {
  return {
    status: payout.status,
    failureReason: payout.failureReason,
    outsideStripeApproved: payout.outsideStripeApproved,
  };
}

/** The seller's open payout as the freeze rule reads it, or null when they have none. */
function openPayoutFacts(
  position: Awaited<ReturnType<IPayoutRepository["findOpenPayoutPosition"]>>,
): FreezeFacts | null {
  switch (position.state) {
    case "none":
      return null;
    case "open":
      return {
        status: "scheduled",
        failureReason: position.payout.failureReason,
        outsideStripeApproved: false,
      };
    case "frozen":
      return {
        status: "scheduled",
        failureReason: position.payout.failureReason,
        outsideStripeApproved: true,
      };
    case "needs_combining":
      // Several open payouts: none is the open one until they are combined.
      return { status: "scheduled", failureReason: null, outsideStripeApproved: true };
  }
}
