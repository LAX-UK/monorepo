import type { ILateCaptureGate } from "@auction/finance-runtime";
import type { IPaymentWriteRepository } from "@auction/persistence/interfaces";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import { captureBlockForPayment } from "./payment-capture-block.js";
import type { IPaymentCaptureGate } from "./payment-eligibility.gate.js";

/**
 * The shared capture gate for money found late by the stale-payment expiry. Asks the same helper
 * as the webhook and the staff paths and maps a block to the webhook's manual-review reason: a
 * hold gives its own reason, a refused (closed) account needs finance to release it.
 */
export class LateCaptureGate implements ILateCaptureGate {
  constructor(
    private readonly payments: Pick<
      IPaymentWriteRepository,
      "findById" | "applyHeldMoneyInTransaction"
    >,
    private readonly gate: IPaymentCaptureGate,
    private readonly events: IDomainEventSink,
  ) {}

  async blockReason(paymentId: string): Promise<string | null> {
    const row = await this.payments.findById(paymentId);
    // An invoice that cannot be read cannot be cleared: fail closed.
    if (!row) return "finance_release_required";
    const block = await captureBlockForPayment(this.gate, row);
    if (!block) return null;
    return block.kind === "held" ? block.reason : "finance_release_required";
  }

  async moveToManualReview(
    tx: Parameters<ILateCaptureGate["moveToManualReview"]>[0],
    input: Parameters<ILateCaptureGate["moveToManualReview"]>[1],
  ): Promise<boolean> {
    const moved = await this.payments.applyHeldMoneyInTransaction(tx, input.paymentId, {
      stripePaymentIntentId: input.stripePaymentIntentId,
      stripeChargeId: input.stripeChargeId,
    });
    if (!moved) return false;
    recordMoneyPathEvent("payment_held_money_to_manual_review");
    const row = await this.payments.findById(input.paymentId);
    await this.events.withTx(tx).publish({
      aggregateType: "payment",
      aggregateId: input.paymentId,
      eventType: "payment.requires_manual_review",
      payload: {
        paymentId: input.paymentId,
        lotId: row?.lotId ?? null,
        buyerUserId: row?.paidByUserId ?? row?.buyerId ?? null,
        buyerLegalEntityId: row?.buyerLegalEntityId ?? null,
        sellerLegalEntityId: row?.sellerLegalEntityId ?? null,
        amount: row?.amount ?? null,
        currency: "GBP",
        reason: input.reason,
      },
      actorUserId: null,
      actingLegalEntityId: row?.buyerLegalEntityId ?? null,
    });
    return true;
  }
}
