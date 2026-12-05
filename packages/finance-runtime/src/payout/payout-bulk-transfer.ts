import { type PayoutSettlementDeps, listSettlementEntityIds } from "./payout-helpers.js";
import { createSettlement } from "./payout-settlement.js";
import type {
  BulkPayoutSettlementResult,
  BulkSettlementEntityOutcomeLog,
  BulkSettlementTransferPort,
  BulkSettlementWithTransfersResult,
  InitiateTransferResult,
} from "./types.js";

export function outcomeFromTransfer(
  legalEntityId: string,
  payoutId: string,
  tr: InitiateTransferResult,
  resume: boolean,
): BulkSettlementEntityOutcomeLog {
  if (tr.ok) {
    if (tr.stripeTransferId === "zero_amount_skipped") {
      return {
        legalEntityId,
        payoutId,
        resume,
        outcome: "committed_no_transfer",
        reason: "zero_amount_skipped",
      };
    }
    return {
      legalEntityId,
      payoutId,
      resume,
      outcome: "transfer_initiated",
      stripeTransferId: tr.stripeTransferId,
    };
  }
  if (tr.reason === "connect_not_ready") {
    return { legalEntityId, payoutId, resume, outcome: "connect_not_ready" };
  }
  if (tr.reason === "transfer_blocked") {
    return { legalEntityId, payoutId, resume, outcome: "transfer_blocked", reason: tr.reason };
  }
  if (tr.reason === "stripe_error") {
    return {
      legalEntityId,
      payoutId,
      resume,
      outcome: "transfer_failed",
      ...(tr.stripeErrorMessage !== undefined ? { reason: tr.stripeErrorMessage } : {}),
      ...(tr.stripeErrorCode !== undefined ? { stripeErrorCode: tr.stripeErrorCode } : {}),
    };
  }
  if (
    tr.reason === "payout_already_processed" ||
    tr.reason === "dispute_awaiting_allocation" ||
    tr.reason === "paid_outside_stripe"
  ) {
    return { legalEntityId, payoutId, resume, outcome: "transfer_skipped", reason: tr.reason };
  }
  return {
    legalEntityId,
    payoutId,
    resume,
    outcome: "committed_no_transfer",
    reason: tr.reason,
  };
}

function summarizeTransferOutcomes(
  items: BulkSettlementEntityOutcomeLog[],
): Record<string, number> {
  const by: Record<string, number> = {};
  for (const i of items) {
    by[i.outcome] = (by[i.outcome] ?? 0) + 1;
  }
  return by;
}

export async function runBulkSettlementWithTransfers(
  deps: PayoutSettlementDeps,
  actorUserId: string | null,
  port: BulkSettlementTransferPort,
  opts?: { periodEnd?: Date },
): Promise<BulkSettlementWithTransfersResult> {
  const periodEnd = opts?.periodEnd ?? new Date();
  const settlementItems: BulkPayoutSettlementResult["items"] = [];
  const transferLog: BulkSettlementEntityOutcomeLog[] = [];
  const attemptedTransferPayoutIds = new Set<string>();

  const pushTransferLog = (row: BulkSettlementEntityOutcomeLog) => {
    transferLog.push(row);
    port.onEntityOutcome?.(row);
  };

  const legalEntityIds = await listSettlementEntityIds(deps);

  for (const legalEntityId of legalEntityIds) {
    try {
      const result = await createSettlement(deps, actorUserId, { legalEntityId, periodEnd });
      if (!result.ok) {
        settlementItems.push({ legalEntityId, outcome: "skipped", reason: result.reason });
        pushTransferLog({
          legalEntityId,
          outcome: "settlement_skipped",
          reason: result.reason,
          resume: false,
        });
        continue;
      }
      settlementItems.push({
        legalEntityId,
        outcome: "created",
        payoutId: result.payout.id,
      });
      const payoutId = result.payout.id;
      attemptedTransferPayoutIds.add(payoutId);
      const tr = await port.initiateTransfer(payoutId, {
        keepScheduledOnTransferFailure: true,
      });
      pushTransferLog(outcomeFromTransfer(legalEntityId, payoutId, tr, false));
    } catch (err) {
      settlementItems.push({
        legalEntityId,
        outcome: "error",
        message: err instanceof Error ? err.message : String(err),
      });
      pushTransferLog({
        legalEntityId,
        outcome: "settlement_db_error",
        reason: err instanceof Error ? err.message : String(err),
        resume: false,
      });
    }
  }

  const resumePayouts = await deps.repo.listScheduledPayoutsAwaitingTransfer(1000);
  for (const p of resumePayouts) {
    if (attemptedTransferPayoutIds.has(p.id)) {
      continue;
    }
    attemptedTransferPayoutIds.add(p.id);
    const tr = await port.initiateTransfer(p.id, { keepScheduledOnTransferFailure: true });
    pushTransferLog(outcomeFromTransfer(p.legalEntityId, p.id, tr, true));
  }

  // Last, the payouts a refund or dispute line made with a negative net (it found no open payout
  // to go on). Lines that landed on one during this run are already in its net: one netted to zero
  // or more is sent above or next run, and one still negative goes to `clawback_pending` through
  // the transfer step's own negative-net path (read again under the payout's lock), where staff
  // see it in the clawback views. Left scheduled, nothing would ever pick it up.
  const negativePayouts = await deps.repo.listScheduledPayoutsWithNegativeNet(1000);
  for (const p of negativePayouts) {
    if (attemptedTransferPayoutIds.has(p.id)) {
      continue;
    }
    attemptedTransferPayoutIds.add(p.id);
    const tr = await port.initiateTransfer(p.id, { keepScheduledOnTransferFailure: true });
    pushTransferLog(outcomeFromTransfer(p.legalEntityId, p.id, tr, true));
  }

  const createdCount = settlementItems.filter((i) => i.outcome === "created").length;
  return {
    settlement: {
      eligibleEntityCount: legalEntityIds.length,
      createdCount,
      items: settlementItems,
    },
    transfers: {
      items: transferLog,
      summary: {
        totalTransferAttempts: transferLog.length,
        byOutcome: summarizeTransferOutcomes(transferLog),
      },
    },
  };
}
