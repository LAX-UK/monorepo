import { type StaffRoles, type UserRole, roleHasCapability } from "@auction/types";
import { type Result, err, ok } from "neverthrow";
import { gbpAmountToPence } from "../../lib/decimal-money.js";
import { AuthzError, PaymentProviderError } from "../../lib/errors.js";
import { ensureXeroInvoiceForPayment } from "./ensure-xero-invoice.js";
import { complianceReleaseHold } from "./payment-admin-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";
import { runAfterCapture } from "./run-after-capture.js";

export type RecordBankTransferInput = {
  /** The bank's reference for the transfer, kept on the audit record. */
  reference: string;
  /** The day the money arrived, `YYYY-MM-DD`. */
  receivedOn: string;
};

/**
 * Finance records the bank transfer for an invoice above the online limit. The invoice stays held
 * until the money has arrived, so it is never opened for a checkout that cannot take it; this
 * marks it paid straight from the hold, with the accounting invoice raised first and the
 * reference and day kept on the audit event in the same transaction as the capture.
 */
export async function recordBankTransferReceived(
  deps: PaymentServiceDeps,
  actor: { userId: string; role: string; staffRoles?: StaffRoles | undefined },
  paymentId: string,
  input: RecordBankTransferInput,
  today: Date = new Date(),
): Promise<Result<void, AuthzError | PaymentProviderError>> {
  if (!roleHasCapability(actor.role as UserRole, "finance.platform.write", actor.staffRoles)) {
    return err(new AuthzError("Forbidden", 403));
  }
  if (input.receivedOn > today.toISOString().slice(0, 10)) {
    return err(new AuthzError("The transfer cannot have arrived in the future", 400));
  }
  const p = await deps.payments.findById(paymentId);
  if (!p) return err(new AuthzError("Payment not found", 404));
  if (p.status !== "requires_manual_review") {
    return err(new AuthzError("Only a held invoice can have a transfer recorded", 409));
  }
  const amountPence = gbpAmountToPence(p.amount);
  if (!deps.paymentTierPolicy.exceedsOnlineLimit(amountPence)) {
    return err(
      new AuthzError(
        "This invoice can be paid online. Release it for checkout instead of recording a transfer.",
        409,
        { code: "payment_within_online_limit" },
      ),
    );
  }
  const held = await complianceReleaseHold(deps, p, paymentId);
  if (held) return err(held);
  const { transactionRunner, domainEventSink, paymentCapture } = deps;
  if (!transactionRunner || !domainEventSink || !paymentCapture) {
    return err(new PaymentProviderError("Payment capture persistence is not configured", 500));
  }

  // The accounting invoice must exist before its payment is recorded against it.
  const lot = await deps.lots.findById(p.lotId);
  const buyerId = p.paidByUserId ?? p.buyerId ?? null;
  if (lot && buyerId) {
    const invoice = await ensureXeroInvoiceForPayment(
      deps.accounting,
      deps.users,
      paymentId,
      lot,
      buyerId,
      p.amount,
    );
    if (!invoice.ok && deps.xeroInvoiceBlocking) {
      return err(
        new PaymentProviderError(
          invoice.error ?? "Accounting invoice unavailable",
          503,
          "accounting_unavailable",
        ),
      );
    }
  }

  let afterCommit: (() => Promise<void>) | undefined;
  await transactionRunner.runInTransaction(async (tx) => {
    const captured = await paymentCapture.capture({
      paymentId,
      via: "admin_manual",
      actorUserId: actor.userId,
      tx,
      requireApply: true,
    });
    afterCommit = captured.afterCommit;
    await domainEventSink.withTx(tx).publish({
      aggregateType: "payment",
      aggregateId: paymentId,
      eventType: "payment.bank_transfer_recorded",
      payload: {
        paymentId,
        lotId: p.lotId,
        amountCents: amountPence,
        reference: input.reference,
        receivedOn: input.receivedOn,
      },
      actorUserId: actor.userId,
      actingLegalEntityId: p.sellerLegalEntityId ?? null,
    });
  });
  await runAfterCapture(afterCommit, { paymentId }, deps.checkoutOrchestratorDeps.errorReporter);
  return ok(undefined);
}
