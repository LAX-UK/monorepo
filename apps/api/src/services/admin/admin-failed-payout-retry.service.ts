import type { PayoutSendService } from "@auction/finance-runtime";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import type { Payout } from "@auction/types";
import type { AppLogger } from "../../lib/logger.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import { PayoutNotFoundError, PayoutStatusTransitionError } from "../interfaces/payout.js";
import type { IConnectTransferInitiator } from "../interfaces/stripe-connect.js";

export type FailedPayoutRetryOutcome =
  | { ok: true; payout: Payout }
  | { ok: false; reason: string; stripeErrorMessage?: string; message?: string };

/** Stripe may still be finishing the last attempt for this long after a payout failed. */
export const FAILED_PAYOUT_RETRY_COOL_OFF_MS = 5 * 60_000;
export const FAILED_PAYOUT_RETRY_TOO_SOON_MESSAGE =
  "Wait a few minutes: Stripe may still be finishing the last attempt";

/**
 * Lets staff send the Stripe transfer again for a payout whose transfer failed. The payout is
 * only picked up while it is failed, and it stays failed until Stripe accepts the new transfer,
 * so the settlement cron cannot send it at the same time. Each retry is recorded against the
 * person who asked for it before the transfer is attempted.
 */
export class AdminFailedPayoutRetryService {
  constructor(
    private readonly payouts: Pick<IPayoutRepository, "findById" | "hasLineTransfers">,
    private readonly transfers: Pick<IConnectTransferInitiator, "initiateTransfer">,
    private readonly events: IDomainEventSink,
    private readonly sender: Pick<PayoutSendService, "request">,
    private readonly now: () => Date = () => new Date(),
    private readonly log?: Pick<AppLogger, "info" | "error">,
  ) {}

  async retry(
    actorUserId: string,
    payoutId: string,
    reason: string,
  ): Promise<FailedPayoutRetryOutcome> {
    const payout = await this.payouts.findById(payoutId);
    if (!payout) throw new PayoutNotFoundError();
    // A payout still `sending` is one whose send stopped before it could finish; the send refuses
    // it while any transfer is waiting on Stripe, and otherwise starts a new round.
    if (payout.status !== "failed" && payout.status !== "sending") {
      throw new PayoutStatusTransitionError("payout_not_failed");
    }
    // A failure Stripe is still settling can turn out to have a live transfer, so a retry right
    // after it could race that transfer. Nothing is recorded or sent until the cool-off is over.
    if (
      payout.status === "failed" &&
      payout.processedAt &&
      this.now().getTime() - payout.processedAt.getTime() < FAILED_PAYOUT_RETRY_COOL_OFF_MS
    ) {
      return {
        ok: false,
        reason: "retry_too_soon",
        message: FAILED_PAYOUT_RETRY_TOO_SOON_MESSAGE,
      };
    }

    // A payout that went through the per-line send (pay was pressed on it, even if it failed before
    // any transfer was written) is retried only by that send: it sends what is left, under new keys.
    // The request is recorded once the send accepts it; a refusal is logged, not recorded as a
    // retry. Only a payout from before it, or one that carries a legacy transfer, takes the old
    // path, which moves money in one call and so is recorded before it.
    if (await this.payouts.hasLineTransfers(payout.id)) {
      return await this.retryUnsent(actorUserId, payout, reason);
    }

    // Only the per-line send ever leaves a payout in `sending`; one that somehow has no line
    // transfer record is not sent by the single-transfer path.
    if (payout.status === "sending") throw new PayoutStatusTransitionError("payout_state_changed");
    await this.publishRetryRequested(actorUserId, payout, reason);

    const result = await this.transfers.initiateTransfer(payout.id, { retryFailed: true });
    if (!result.ok) {
      if (result.reason === "payout_already_processed") {
        throw new PayoutStatusTransitionError("payout_state_changed");
      }
      return {
        ok: false,
        reason: result.reason,
        ...(result.stripeErrorMessage ? { stripeErrorMessage: result.stripeErrorMessage } : {}),
      };
    }

    const updated = await this.payouts.findById(payout.id);
    if (!updated) throw new PayoutNotFoundError();
    return { ok: true, payout: updated };
  }

  /** Sends the lines of a part-sent payout that have no transfer, and settles the payout. */
  private async retryUnsent(
    actorUserId: string,
    seen: Payout,
    reason: string,
  ): Promise<FailedPayoutRetryOutcome> {
    const payoutId = seen.id;
    const requested = await this.sender.request({
      payoutId,
      actorUserId,
      retry: true,
      expectedNetAmount: seen.netAmount,
      // Stored on the `payout.send_requested` event in the same transaction as the press. The
      // `payout.transfer_retry_requested` audit event below still records the previous state.
      note: reason,
    });
    if (!requested.ok) {
      if (requested.reason === "payout_state_changed") {
        throw new PayoutStatusTransitionError("payout_state_changed");
      }
      this.log?.info(
        {
          payoutId,
          actorUserId,
          previousStatus: seen.status,
          refusal: requested.reason,
          message: requested.message,
        },
        "payout_transfer_retry_refused",
      );
      return { ok: false, reason: requested.reason, message: requested.message };
    }
    // The press moved the payout to `sending` and wrote the event the worker sends from.
    // The send is already queued, so a failure to record the request must not read as a refusal.
    try {
      await this.publishRetryRequested(actorUserId, seen, reason);
    } catch (error) {
      this.log?.error(
        { payoutId, actorUserId, err: error instanceof Error ? error.message : String(error) },
        "payout_transfer_retry_record_failed",
      );
    }
    const updated = await this.payouts.findById(payoutId);
    if (!updated) throw new PayoutNotFoundError();
    return { ok: true, payout: updated };
  }

  /** Records who asked for a retry, and why, with where the payout stood when they did. */
  private async publishRetryRequested(
    actorUserId: string,
    payout: Payout,
    reason: string,
  ): Promise<void> {
    await this.events.publish({
      aggregateType: "payout",
      aggregateId: payout.id,
      eventType: "payout.transfer_retry_requested",
      payload: {
        legalEntityId: payout.legalEntityId,
        netAmount: payout.netAmount,
        currency: payout.currency,
        previousFailureReason: payout.failureReason,
        previousStatus: payout.status,
        ...(payout.sendNeedsAttentionAt
          ? { sendNeedsAttentionSince: payout.sendNeedsAttentionAt.toISOString() }
          : {}),
        reason,
      },
      actorUserId,
      actingLegalEntityId: payout.legalEntityId,
    });
  }
}
