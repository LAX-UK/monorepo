import { LONDON_TIME_ZONE, dayKey } from "@auction/datetime";
import { type StaffRoles, type UserRole, roleHasCapability } from "@auction/types";
import { type Result, err, ok } from "neverthrow";
import { gbpAmountToPence } from "../../lib/decimal-money.js";
import { AuthzError, PaymentProviderError } from "../../lib/errors.js";
import { ensureXeroInvoiceForPayment } from "./ensure-xero-invoice.js";
import { complianceReleaseHold } from "./payment-admin-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";
import { runAfterCapture } from "./run-after-capture.js";

/** A real calendar day written `YYYY-MM-DD` (2026-02-31 is not one). */
function isRealDay(day: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return false;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, date));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === date
  );
}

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
  if (!isRealDay(input.receivedOn)) {
    return err(new AuthzError("Enter the day the transfer arrived as a real date", 400));
  }
  // Compared on the London day, so the hour after midnight in summer is still "today".
  if (input.receivedOn > dayKey(today, LONDON_TIME_ZONE)) {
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
  const lot = await deps.lots.findById(p.lotId);
  if (lot?.endTime && input.receivedOn < dayKey(lot.endTime, LONDON_TIME_ZONE)) {
    return err(new AuthzError("The transfer cannot have arrived before the lot ended", 400));
  }
  const { transactionRunner, domainEventSink, paymentCapture } = deps;
  if (!transactionRunner || !domainEventSink || !paymentCapture) {
    return err(new PaymentProviderError("Payment capture persistence is not configured", 500));
  }

  // The accounting invoice must exist before its payment is recorded against it.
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
  let alreadyRecorded = false;
  await transactionRunner.runInTransaction(async (tx) => {
    const captured = await paymentCapture.capture({
      paymentId,
      via: "admin_manual",
      actorUserId: actor.userId,
      tx,
    });
    // A second request that raced the first applies nothing: it leaves no second audit event.
    if (!captured.captured) {
      alreadyRecorded = true;
      return;
    }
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
  if (alreadyRecorded) {
    return err(new AuthzError("This transfer has already been recorded", 409));
  }
  // Note: an admin_manual capture is recorded in accounting against the Stripe clearing account
  // code today; the Books work must post a recorded bank transfer to the real bank account.
  await runAfterCapture(afterCommit, { paymentId }, deps.checkoutOrchestratorDeps.errorReporter);
  return ok(undefined);
}
