import type { Database } from "@auction/db";
import { latestAttemptPerTarget, minorOfAmount, settleSendOutcome } from "@auction/domain";
import type {
  IPayoutRepository,
  IPayoutSendRepository,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { Payout } from "@auction/types";
import type { IDomainEventSinkPort } from "../../domain-event-sink-port.js";
import { LIVE_STATUSES, targetOf } from "./payout-send-context.js";
import { settlePaidIfConfirmed } from "./payout-send-paid.js";
import type { IPayoutSendAlerts } from "./payout-send-recovery.service.js";

/** What Stripe's `transfer.created` event says about a transfer. */
export type TransferCreatedFacts = {
  stripeTransferId: string;
  /** The disbursement ID the transfer was created with, in its metadata. */
  disbursementId: string | null;
  amountMinor: number;
  occurredAt: Date;
};

export type TransferConfirmationOutcome =
  | { known: false }
  | {
      known: true;
      payout: Payout;
      becamePaid: boolean;
      /**
       * The transfer was for a line that was not live (refused, or never sent). `conflict`: another
       * transfer is live for the line, so this one was not recorded against the payout.
       */
      late?: { conflict: boolean; disbursementId: string };
    };

/** The event names a transfer that does not match what was written for it: a person looks. */
export class TransferConfirmationMismatch extends Error {
  constructor(
    readonly stripeTransferId: string,
    readonly cause_: "amount" | "transfer_id" | "payout_missing",
  ) {
    super(`payout_transfer_confirmation_mismatch:${cause_}:${stripeTransferId}`);
    this.name = "TransferConfirmationMismatch";
  }
}

export type PayoutTransferConfirmationDeps = {
  runner: ITransactionRunner;
  payoutRepoForTx: (tx: Database) => IPayoutRepository;
  sendRepoForTx: (tx: Database) => IPayoutSendRepository;
  events: IDomainEventSinkPort;
  /** Told when a transfer turns up for a line that was not live, so finance and the ops inbox know. */
  alerts: Pick<IPayoutSendAlerts, "lateTransfer">;
};

/**
 * Records Stripe's `transfer.created` for a transfer of a per-line send, found by the disbursement
 * ID it carries (or by its transfer ID). Idempotent and order-free: whichever of the send's own
 * answer and the event is recorded first, the other adds nothing. It may also be the first to learn
 * of a transfer whose outcome was unknown, and then settles that row as created.
 *
 * A payout is `paid` once every one of its transfers is confirmed. Takes the payout's row only (the
 * lock order is payment, slot, row; this takes the last).
 */
export class PayoutTransferConfirmation {
  constructor(private readonly deps: PayoutTransferConfirmationDeps) {}

  async recordTransferCreated(facts: TransferCreatedFacts): Promise<TransferConfirmationOutcome> {
    const outcome = await this.deps.runner.runInTransaction(
      async (tx): Promise<TransferConfirmationOutcome> => {
        const r = this.deps.payoutRepoForTx(tx);
        const s = this.deps.sendRepoForTx(tx);
        const found = facts.disbursementId
          ? await s.findDisbursement(facts.disbursementId)
          : await s.findDisbursementByTransferId(facts.stripeTransferId);
        // A transfer of the one-transfer-per-payout path, or not a payout transfer: not this path's.
        if (!found || found.legacy) return { known: false };
        const payout = await r.findByIdForUpdate(found.payoutId);
        if (!payout)
          throw new TransferConfirmationMismatch(facts.stripeTransferId, "payout_missing");
        // Read again under the lock: the send may have recorded it while this waited.
        const row = (await s.findDisbursement(found.id)) ?? found;
        if (row.amountMinor !== facts.amountMinor) {
          throw new TransferConfirmationMismatch(facts.stripeTransferId, "amount");
        }
        if (row.stripeTransferId !== null && row.stripeTransferId !== facts.stripeTransferId) {
          throw new TransferConfirmationMismatch(facts.stripeTransferId, "transfer_id");
        }
        const events = this.deps.events.withTx(tx);
        let late: { conflict: boolean; disbursementId: string } | undefined;
        if (row.status === "failed") {
          // Not live: a transfer we recorded as refused or never sent has turned up. Where another
          // transfer is live for the line the database allows only one, so this one is not recorded:
          // finance decides what to do with the money. It never throws on the line's unique index.
          const rows = await s.listStripeDisbursements(row.payoutId);
          const conflict = rows.some(
            (other) =>
              other.id !== row.id &&
              !other.legacy &&
              targetOf(other) === targetOf(row) &&
              LIVE_STATUSES.has(other.status),
          );
          late = { conflict, disbursementId: row.id };
          if (conflict) return { known: true, payout, becamePaid: false, late };
        }
        if (row.status !== "created") {
          // Stripe's word is the truth: a transfer that exists is created, whatever was written.
          const settled = await s.settleDisbursement(
            row.id,
            ["pending", "outcome_unknown", "failed"],
            {
              status: "created",
              stripeTransferId: facts.stripeTransferId,
              failureReason: null,
              confirmedAt: facts.occurredAt,
            },
          );
          if (settled) {
            await events.publish({
              aggregateType: "payout",
              aggregateId: payout.id,
              eventType: "payout.disbursement_created",
              payload: {
                legalEntityId: payout.legalEntityId,
                disbursementId: row.id,
                lineId: row.lineId,
                amountMinor: row.amountMinor,
                stripeTransferId: facts.stripeTransferId,
                adopted: true,
              },
              actorUserId: null,
              actingLegalEntityId: payout.legalEntityId,
            });
          }
        } else {
          await s.confirmDisbursement(row.id, facts.occurredAt);
        }
        // A late transfer may complete a payout that was failed for want of it.
        if (late && payout.status === "failed") {
          const onPayout = new Set((await r.listLines(payout.id)).map((line) => line.id));
          const current = (await s.listStripeDisbursements(payout.id)).filter(
            (d) => !d.legacy && (d.lineId === null || onPayout.has(d.lineId)),
          );
          const settledOutcome = settleSendOutcome({
            netMinor: minorOfAmount(payout.netAmount),
            transfers: latestAttemptPerTarget(current).map((d) => ({
              lineId: d.lineId,
              status: d.status,
              amountMinor: d.amountMinor,
              attempt: d.attempt,
            })),
            unsentCount: 0,
          });
          if (settledOutcome.status === "in_transit") {
            await r.updateStatusIfCurrent(payout.id, "failed", {
              status: "in_transit",
              processedAt: null,
              failureReason: null,
            });
          }
        }
        const paid = await settlePaidIfConfirmed({
          r,
          s,
          events,
          payoutId: payout.id,
          now: facts.occurredAt,
        });
        const current = paid ?? (await r.findById(payout.id)) ?? payout;
        return {
          known: true,
          payout: current,
          becamePaid: paid !== null,
          ...(late ? { late } : {}),
        };
      },
    );
    if (outcome.known && outcome.late) {
      await this.deps.alerts.lateTransfer({
        payoutId: outcome.payout.id,
        disbursementId: outcome.late.disbursementId,
        stripeTransferId: facts.stripeTransferId,
        amountMinor: facts.amountMinor,
        currency: outcome.payout.currency,
        conflict: outcome.late.conflict,
      });
    }
    return outcome;
  }
}
