import type { PaymentRecord } from "@auction/persistence/interfaces";
import type { IPaymentCaptureGate, PaymentCaptureBlock } from "./payment-eligibility.gate.js";

/**
 * Asks the capture gate whether money for this invoice may be captured now. Every path that
 * captures money (the Stripe webhook, "Reinstate payment") asks through here, so they all apply
 * the same account, AML hold and sanctions checks. Null means the money may be captured.
 */
export function captureBlockForPayment(
  gate: IPaymentCaptureGate,
  row: Pick<PaymentRecord, "buyerLegalEntityId" | "paidByUserId" | "buyerId">,
): Promise<PaymentCaptureBlock | null> {
  const payerUserId = row.paidByUserId ?? row.buyerId;
  if (!row.buyerLegalEntityId || !payerUserId) return Promise.resolve(null);
  return gate.captureBlock({
    payerUserId,
    buyerLegalEntityId: row.buyerLegalEntityId,
    alsoUserIds: [row.buyerId],
  });
}
