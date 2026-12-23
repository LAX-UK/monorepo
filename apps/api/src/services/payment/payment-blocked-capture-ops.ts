import type { StaffRoles, UserRole } from "@auction/types";
import { roleHasCapability } from "@auction/types";
import { type Result, err, ok } from "neverthrow";
import { gbpAmountToPence } from "../../lib/decimal-money.js";
import { AuthzError, PaymentProviderError } from "../../lib/errors.js";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";
import { captureBlockForPayment } from "./payment-capture-block.js";
import type { PaymentCaptureBlock } from "./payment-eligibility.gate.js";
import { paymentProviderErrorFromUnknown } from "./payment-service-errors.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

/**
 * Money Stripe took on a payment that had already been closed (an abandoned checkout, say) sits
 * in finance's inbox. Finance either reinstates the payment, so the buyer gets what they paid
 * for, or sends the money back.
 */

type BlockedCaptureDeps = Pick<
  PaymentServiceDeps,
  | "payments"
  | "paymentCapture"
  | "stripePayments"
  | "transactionRunner"
  | "domainEventSink"
  | "paymentRefunds"
  | "paymentEligibility"
  | "checkoutOrchestratorDeps"
>;

type Outcome = Result<void, AuthzError | PaymentProviderError>;

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: string; cause?: { code?: string } } | null)?.code;
  return (
    code === UNIQUE_VIOLATION ||
    (e as { cause?: { code?: string } })?.cause?.code === UNIQUE_VIOLATION
  );
}

async function loadBlocked(
  deps: BlockedCaptureDeps,
  role: string,
  staffRoles: StaffRoles | undefined,
  paymentId: string,
) {
  if (!roleHasCapability(role as UserRole, "finance.platform.write", staffRoles)) {
    return err(new AuthzError("Forbidden", 403));
  }
  const payment = await deps.payments.findById(paymentId);
  if (!payment) return err(new AuthzError("Payment not found", 404));
  return ok(payment);
}

/** What finance is told when the payer may not be paid yet. Reinstating is a capture like any other. */
function reinstateRefusal(block: PaymentCaptureBlock): AuthzError {
  if (block.kind === "held") {
    return new AuthzError(
      "Cannot reinstate: the payer is on an AML/sanctions compliance hold. MLRO must clear the screening first.",
      403,
      { code: "payment_release_blocked_aml_hold" },
    );
  }
  return new AuthzError(
    "Cannot reinstate: the payer's account cannot pay yet. Resolve that first, or refund the payment.",
    409,
    { code: "payment_release_blocked_account" },
  );
}

function moneyAppliedRefusal(): AuthzError {
  return new AuthzError(
    "This money now pays the new invoice. Check that the refund shows on that invoice.",
    409,
    {
      code: "blocked_capture_money_applied",
    },
  );
}

export async function reinstateBlockedCapture(
  deps: BlockedCaptureDeps,
  adminUserId: string,
  role: string,
  paymentId: string,
  staffRoles?: StaffRoles | undefined,
): Promise<Outcome> {
  const loaded = await loadBlocked(deps, role, staffRoles, paymentId);
  if (loaded.isErr()) return err(loaded.error);
  const payment = loaded.value;
  if (payment.status === "captured") return ok(undefined);
  if (payment.status !== "cancelled") {
    return err(new AuthzError("This payment is no longer closed", 409));
  }
  if (await deps.payments.isVoidedByBuyerDefault(paymentId)) {
    return err(
      new AuthzError(
        "This sale was cancelled after the buyer did not pay. Refund the payment instead.",
        409,
      ),
    );
  }
  const blocked = await deps.payments.findBlockedCapture(paymentId);
  if (!blocked) return err(new AuthzError("No payment was taken on this one", 409));
  if (!deps.paymentCapture || !deps.transactionRunner) {
    return err(new PaymentProviderError("Payment capture persistence is not configured", 500));
  }
  // The same gate the webhook asks, so no way of capturing skips an AML hold or sanctions block.
  const block = await captureBlockForPayment(deps.paymentEligibility, payment);
  if (block) return err(reinstateRefusal(block));

  let reopened: boolean;
  try {
    reopened = await deps.transactionRunner.runInTransaction((tx) =>
      deps.payments.applyReopenedFromCancelledInTransaction(tx, paymentId),
    );
  } catch (e) {
    if (isUniqueViolation(e)) {
      return err(
        new AuthzError("A newer payment exists for this lot. Refund this one instead.", 409),
      );
    }
    throw e;
  }
  if (!reopened) return err(new AuthzError("This payment is no longer closed", 409));

  try {
    await deps.paymentCapture.capture({
      paymentId,
      via: "admin_manual",
      stripeChargeId: blocked.stripeChargeId,
      stripePaymentIntentId: blocked.stripePaymentIntentId,
      actorUserId: adminUserId,
      requireApply: true,
    });
  } catch (e) {
    // Put it back as it was, so a buyer can never pay a second time for a lot already paid. Only
    // an invoice still pending is put back: one that was captured has its money recorded, and
    // closing it would let "try again" capture it a second time.
    const current = await deps.payments.findById(paymentId);
    if (current?.status === "pending") await deps.payments.updateStatus(paymentId, "cancelled");
    recordMoneyPathEvent("blocked_capture_reinstate_failed");
    console.error(
      JSON.stringify({
        msg: "blocked_capture_reinstate_failed",
        paymentId,
        error: e instanceof Error ? e.message : String(e),
      }),
    );
    return err(new PaymentProviderError("The payment could not be reinstated. Try again.", 500));
  }
  recordMoneyPathEvent("blocked_capture_reinstated");
  return ok(undefined);
}

export async function refundBlockedCapture(
  deps: BlockedCaptureDeps,
  adminUserId: string,
  role: string,
  paymentId: string,
  staffRoles: StaffRoles | undefined,
  reason: string | undefined,
): Promise<Outcome> {
  const loaded = await loadBlocked(deps, role, staffRoles, paymentId);
  if (loaded.isErr()) return err(loaded.error);
  const payment = loaded.value;
  if (payment.status === "refunded") return ok(undefined);
  if (payment.status !== "cancelled") {
    return err(new AuthzError("This payment is no longer closed", 409));
  }
  const blocked = await deps.payments.findBlockedCapture(paymentId);
  if (!blocked) return err(new AuthzError("No payment was taken on this one", 409));
  const chargeId = blocked.stripeChargeId ?? payment.stripeChargeId;
  if (!chargeId) {
    return err(new PaymentProviderError("Cannot refund: no Stripe charge was recorded", 400));
  }
  if (!deps.stripePayments?.isConfigured()) {
    return err(new PaymentProviderError("Stripe is not configured for this environment", 503));
  }
  if (!deps.transactionRunner || !deps.domainEventSink || !deps.paymentRefunds) {
    return err(new PaymentProviderError("Payment refund persistence is not configured", 500));
  }
  const { transactionRunner, domainEventSink, paymentRefunds } = deps;
  const refundedPence =
    blocked.amountCents > 0 ? blocked.amountCents : gbpAmountToPence(payment.amount);

  // After a re-invoice the money pays the new invoice: refunding the charge from here would take
  // it back from a paid invoice. It is refunded from that invoice instead. Asked under the
  // payment's lock, so a re-invoice applying the money cannot slip in unseen; the lock is let go
  // before Stripe is called.
  const appliedBeforeStripe = await transactionRunner.runInTransaction(async (tx) => {
    await paymentRefunds.lockPaymentInTransaction(tx, paymentId);
    return deps.payments.isBlockedMoneyAppliedInTransaction(tx, paymentId, chargeId);
  });
  if (appliedBeforeStripe) return err(moneyAppliedRefusal());

  let stripeRefundId: string | null = null;
  try {
    // Stripe's idempotency key is built from the charge, this payment and the amount, so a retry
    // of the same refund is the same refund.
    const outcome = await deps.stripePayments.createRefund({
      chargeId,
      amount: refundedPence,
      reason: "requested_by_customer",
      paymentId,
    });
    stripeRefundId = outcome.kind === "created" ? outcome.refundId : null;
  } catch (e) {
    return err(paymentProviderErrorFromUnknown(e));
  }

  let appliedMeanwhile = false;
  try {
    await transactionRunner.runInTransaction(async (tx) => {
      await paymentRefunds.lockPaymentInTransaction(tx, paymentId);
      // A re-invoice may have applied the money since the check above. Nothing is recorded on
      // this closed payment then: the charge.refunded webhook records the refund on the payment
      // that holds the charge.
      if (await deps.payments.isBlockedMoneyAppliedInTransaction(tx, paymentId, chargeId)) {
        appliedMeanwhile = true;
        return;
      }
      const refunded = await deps.payments.applyRefundedFromCancelledInTransaction(
        tx,
        paymentId,
        stripeRefundId,
      );
      if (!refunded) return;
      await paymentRefunds.recordInTransaction(tx, {
        paymentId,
        // No payout line exists for a closed payment, so this is the refund's only key.
        idempotencyKey: `blocked_capture_refund:${paymentId}`,
        stripeRefundId,
        amountPence: refundedPence,
        currency: "GBP",
        source: "blocked_capture",
      });
      await domainEventSink.withTx(tx).publish({
        aggregateType: "payment",
        aggregateId: paymentId,
        eventType: "payment.refunded",
        payload: {
          amount: payment.amount,
          currency: "GBP",
          sellerLegalEntityId: payment.sellerLegalEntityId ?? null,
          via: "admin_manual",
          stripeRefundId,
          ...(reason ? { staffReason: reason } : {}),
        },
        actorUserId: adminUserId,
        actingLegalEntityId: payment.sellerLegalEntityId ?? null,
      });
    });
  } catch (e) {
    recordMoneyPathEvent("refund_db_persist_failed");
    console.error(
      JSON.stringify({
        msg: "refund_db_persist_failed",
        paymentId,
        stripeRefundId,
        error: e instanceof Error ? e.message : String(e),
      }),
    );
    return err(
      new PaymentProviderError(
        "Stripe refund succeeded but the ledger update failed. Reconcile manually.",
        500,
      ),
    );
  }
  if (appliedMeanwhile) {
    recordMoneyPathEvent("blocked_capture_refund_after_reinvoice");
    console.error(
      JSON.stringify({
        msg: "blocked_capture_refund_after_reinvoice",
        paymentId,
        stripeRefundId,
        chargeId,
        amountPence: refundedPence,
      }),
    );
    deps.checkoutOrchestratorDeps?.errorReporter?.report({
      message:
        "A refund of the money taken on a closed payment was sent to Stripe after a re-invoice applied that money to the new invoice. The charge.refunded webhook records the refund on the new invoice, with the seller's clawback, once it is handled. Check that the refund shows on that invoice.",
      status: 409,
      code: "blocked_capture_refund_after_reinvoice",
      severity: "error",
      cause: new Error(
        JSON.stringify({ paymentId, stripeRefundId, chargeId, amountPence: refundedPence }),
      ),
    });
    return err(
      new PaymentProviderError(
        "This money was applied to the new invoice while the refund was being sent, and Stripe has been asked to refund it. Check that the refund shows on the new invoice.",
        409,
      ),
    );
  }
  recordMoneyPathEvent("blocked_capture_refunded");
  return ok(undefined);
}
