import {
  type StaffRefundSettlement,
  refundablePenceInTransaction,
  settleStaffRefundInTransaction,
} from "@auction/finance-runtime";
import type {
  IPaymentRefundLedger,
  IPaymentWriteRepository,
  PaymentRecord,
} from "@auction/persistence/interfaces";
import type { IStripeRefundWatchRepository } from "@auction/persistence/interfaces";
import { type Result, err, ok } from "neverthrow";
import { gbpPenceToMajorString } from "../../lib/decimal-money.js";
import { PaymentProviderError } from "../../lib/errors.js";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";
import type { IXeroPaymentRecorder } from "../accounting/xero-payment-recorder.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IPayoutAdjustmentService } from "../interfaces/payout-adjustment.js";
import type { StripeRefundGatewayResult } from "../stripe/stripe-payment-gateway.js";
import { isCountedRefund, isReturnedNothing } from "../stripe/stripe-refund-status.js";
import type { PaymentRefundReconcileService } from "./payment-refund-reconcile.service.js";

export type RefundLedgerDeps = {
  payments: IPaymentWriteRepository;
  /** What the buyer was refunded, written with the `payment.refunded` event. */
  paymentRefunds: IPaymentRefundLedger;
  transactionRunner: import("@auction/persistence/interfaces").ITransactionRunner;
  domainEventSink: IDomainEventSink;
  payoutAdjustments: IPayoutAdjustmentService | null;
  paymentRefundReconcile: PaymentRefundReconcileService | null;
  xeroPaymentRecorder: IXeroPaymentRecorder | null;
};

async function recordXeroRefundCreditNote(
  xeroPaymentRecorder: IXeroPaymentRecorder | null,
  paymentId: string,
  amount: string,
  reference: string,
): Promise<void> {
  if (!xeroPaymentRecorder) return;
  const result = await xeroPaymentRecorder.recordRefundCreditNote(paymentId, amount, reference);
  if (!result.ok) {
    recordMoneyPathEvent("xero_refund_credit_note_failed");
  }
}

/** Who made a staff refund and why: everything its record needs except the payment itself. */
export type StaffRefundContext = {
  paymentId: string;
  adminUserId: string;
  via: "admin_manual" | "admin_manual_review";
  eventReason?: "seller_archived";
  /** The staff member's written reason, kept on the audit event. */
  staffReason?: string;
  sourceEventId: string;
  clawbackNote: string;
  logViaField: boolean;
};

export type StaffRefundLedgerInput = Omit<StaffRefundContext, "paymentId"> & {
  payment: PaymentRecord;
  stripeRefundId: string | null;
  /**
   * What was refunded, in pence: the amount Stripe reports for the refund, on every path. It may
   * not exceed what is still refundable once the lock is held.
   */
  amountPence: number;
};

/**
 * The refund Stripe made, as it is recorded: its id and the amount Stripe reports for it. A refund
 * Stripe says was made before (whose amount this call cannot see) is recorded for `fallbackPence`,
 * what was asked for.
 */
export function stripeRefundMade(
  outcome: StripeRefundGatewayResult,
  fallbackPence: number,
): { stripeRefundId: string | null; amountPence: number } {
  return outcome.kind === "created"
    ? { stripeRefundId: outcome.refundId, amountPence: outcome.amountPence }
    : { stripeRefundId: null, amountPence: fallbackPence };
}

/** What a staff refund of a payment may still return, or why nothing can be measured. */
export type StaffRefundable =
  | {
      kind: "refundable";
      /** What may be refunded now. */
      pence: number;
      /** Refunds already asked of Stripe that are not on the record yet (already taken off). */
      unrecordedPence: number;
      /** Direct bank refunds live on the payment (already taken off): that money goes by bank. */
      bankRefundPence: number;
    }
  /** A refund in another currency is on the record, so what is left cannot be measured. */
  | { kind: "other_currency" };

/**
 * What a staff refund of the payment may still return, in pence: the one rule for "full refund",
 * so a payment already partly refunded (one of several invoices paid together, for instance) is
 * never refunded for more than is left. Refunds Stripe was already asked for but that are not on
 * the record yet (still pending at Stripe, for instance) are taken off too, so a second refund
 * asked while the first is unfinished cannot return the same money twice. This decides what
 * Stripe is asked for; the refund is measured again when it is recorded, under the payment's
 * lock. Taking that lock also
 * copies refunds that exist only as payout lines into the buyer's record (idempotent, and needed
 * for the sum to be right), so this runs in a short transaction of its own; it records no refund.
 */
export async function staffRefundablePence(
  deps: Pick<RefundLedgerDeps, "paymentRefunds" | "transactionRunner">,
  payment: PaymentRecord,
): Promise<StaffRefundable> {
  return deps.transactionRunner.runInTransaction(async (tx) => {
    await deps.paymentRefunds.lockPaymentInTransaction(tx, payment.id);
    const { refundablePence, otherCurrencies } = await refundablePenceInTransaction(
      deps,
      tx,
      payment,
    );
    if (otherCurrencies.length > 0) return { kind: "other_currency" };
    const unrecordedPence = await deps.paymentRefunds.sumUnrecordedRefundPenceInTransaction(tx, {
      id: payment.id,
      stripeChargeId: payment.stripeChargeId ?? null,
      paymentGroupId: payment.paymentGroupId ?? null,
    });
    // Money a direct bank refund is already sending back (requested, approved or paid) is not
    // refundable here: the buyer would be paid twice. Read under the same payment lock the bank
    // refund's request and approval take, so the two cannot both count the same money.
    const bankRefundPence = await deps.paymentRefunds.sumLiveBankRefundPenceInTransaction(
      tx,
      payment.id,
    );
    return {
      kind: "refundable",
      pence: Math.max(0, refundablePence - unrecordedPence - bankRefundPence),
      unrecordedPence,
      bankRefundPence,
    };
  });
}

/** Why a refund in another currency on the record stops a staff refund being recorded. */
const OTHER_CURRENCY_REASON =
  "another refund in a different currency is already on its record, so what is left cannot be measured";

/** The error for a refund staff asked for before Stripe was asked, when nothing can be refunded. */
export function staffRefundBlocked(refundable: StaffRefundable): PaymentProviderError | null {
  if (refundable.kind === "other_currency") {
    return new PaymentProviderError(
      `Cannot refund: ${OTHER_CURRENCY_REASON}. Nothing was refunded; finance needs to review it.`,
      409,
    );
  }
  if (refundable.pence > 0) return null;
  if (refundable.bankRefundPence > 0) {
    return new PaymentProviderError(
      "Cannot refund: a bank refund of this payment is waiting or already paid. Nothing was refunded; withdraw it first if the money should go back through Stripe.",
      409,
    );
  }
  return refundable.unrecordedPence > 0
    ? new PaymentProviderError(
        "Cannot refund: a refund of this payment is still being completed by Stripe. Nothing was refunded; check it in Stripe once it has finished.",
        409,
      )
    : new PaymentProviderError("Cannot refund: this payment is already fully refunded", 409);
}

/**
 * A staff refund is recorded, announced and clawed back only once Stripe says it succeeded.
 * Answers `null` when it has (record it now). A refund Stripe did not make is an error, and
 * nothing is recorded. One still pending is watched with who made it and why, and the refund
 * reconcile job records it as this staff refund once it succeeds. One Stripe reports was already
 * made (whose status this call cannot see) is left to the refund webhooks, which count it once
 * it has succeeded; for money held in manual review, which they never touch, it is recorded here
 * as before. A deferred refund succeeds now with nothing recorded yet.
 */
export async function deferUnlessRefundSucceeded(
  refundWatch: Pick<IStripeRefundWatchRepository, "watch"> | null,
  input: {
    /** The charge refunded; for a refund made by PaymentIntent, left to the refund's own. */
    chargeId: string | null;
    outcome: StripeRefundGatewayResult;
    context: StaffRefundContext;
  },
): Promise<Result<void, PaymentProviderError> | null> {
  const { outcome, context } = input;
  if (outcome.kind === "already_refunded") {
    recordMoneyPathEvent("staff_refund_already_made");
    // Money held in manual review was never applied to the invoice, so the refund webhooks leave
    // it alone: only this call can record it, as before.
    return context.via === "admin_manual_review" ? null : ok(undefined);
  }
  if (isCountedRefund(outcome.status)) return null;
  if (isReturnedNothing(outcome.status)) {
    recordMoneyPathEvent("staff_refund_not_made");
    return err(new PaymentProviderError(`Stripe did not make the refund (${outcome.status})`, 502));
  }
  const chargeId = input.chargeId ?? outcome.chargeId ?? null;
  if (!chargeId) {
    // A refund still pending that cannot be tied to a charge cannot be watched, so it would never
    // be recorded: staff are told rather than shown a success.
    recordMoneyPathEvent("staff_refund_pending_untracked");
    return err(
      new PaymentProviderError(
        "Stripe has not finished the refund and it could not be tracked. Check it in Stripe before refunding again.",
        502,
      ),
    );
  }
  recordMoneyPathEvent("staff_refund_pending_at_provider");
  await refundWatch?.watch([
    {
      stripeRefundId: outcome.refundId,
      stripeChargeId: chargeId,
      status: outcome.status,
      amountPence: outcome.amountPence,
      paymentId: context.paymentId,
      staffRefund: context,
    },
  ]);
  console.info(
    JSON.stringify({
      msg: "staff_refund_pending_at_provider",
      paymentId: context.paymentId,
      stripeRefundId: outcome.refundId,
      status: outcome.status,
      adminUserId: context.adminUserId,
      via: context.via,
    }),
  );
  return ok(undefined);
}

/** The staff context kept on a watched refund, or null when the row holds none (or another shape). */
export function staffRefundContextOf(value: unknown): StaffRefundContext | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const via = v.via;
  if (
    typeof v.paymentId !== "string" ||
    typeof v.adminUserId !== "string" ||
    typeof v.sourceEventId !== "string" ||
    typeof v.clawbackNote !== "string" ||
    (via !== "admin_manual" && via !== "admin_manual_review")
  ) {
    return null;
  }
  return {
    paymentId: v.paymentId,
    adminUserId: v.adminUserId,
    via,
    ...(v.eventReason === "seller_archived" ? { eventReason: "seller_archived" as const } : {}),
    ...(typeof v.staffReason === "string" ? { staffReason: v.staffReason } : {}),
    sourceEventId: v.sourceEventId,
    clawbackNote: v.clawbackNote,
    logViaField: v.logViaField === true,
  };
}

export async function executePaymentRefundLedger(
  deps: RefundLedgerDeps,
  input: StaffRefundLedgerInput,
): Promise<Result<void, PaymentProviderError>> {
  const { payment, adminUserId, stripeRefundId, via, sourceEventId, clawbackNote } = input;
  const paymentId = payment.id;
  const intendedPence = input.amountPence;
  // One key per refund, so a second part refund of the payment is its own record and payout line
  // and never taken for a replay of the first.
  const refundKey = stripeRefundId ? `${sourceEventId}:${stripeRefundId}` : sourceEventId;

  let settled: StaffRefundSettlement;
  try {
    settled = await deps.transactionRunner.runInTransaction(async (tx) => {
      // The same row a card refund event locks, so the two never record side by side. When a card
      // refund event recorded this refund first, there is nothing left to record.
      const outcome = await settleStaffRefundInTransaction(
        { payments: deps.payments, paymentRefunds: deps.paymentRefunds },
        tx,
        {
          paymentId,
          stripeRefundId,
          // The key of the payout line below, so a backfill from payout lines knows this refund.
          idempotencyKey: refundKey,
          requestedPence: intendedPence,
        },
      );
      if (outcome.kind !== "recorded") return outcome;
      const { refundPence } = outcome;
      // The buyer's record does not depend on the seller: a payment with no payout line to
      // reverse (no seller, or no adjustment service) was still refunded.
      if (deps.payoutAdjustments && payment.sellerLegalEntityId) {
        await deps.payoutAdjustments.addPaymentLineToOpenPayoutOrCreateClawback({
          legalEntityId: payment.sellerLegalEntityId,
          paymentId,
          amount: `-${gbpPenceToMajorString(refundPence)}`,
          kind: "refund",
          sourceEventId: refundKey,
          note: clawbackNote,
          tx,
        });
      }
      const payload: {
        amount: string;
        currency: "GBP";
        sellerLegalEntityId: string | null;
        via: "admin_manual" | "admin_manual_review";
        stripeRefundId: string | null;
        reason?: "seller_archived";
        staffReason?: string;
      } = {
        amount: gbpPenceToMajorString(refundPence),
        currency: "GBP",
        sellerLegalEntityId: payment.sellerLegalEntityId ?? null,
        via,
        stripeRefundId,
      };
      if (input.eventReason !== undefined) {
        payload.reason = input.eventReason;
      }
      if (input.staffReason !== undefined) {
        payload.staffReason = input.staffReason;
      }
      await deps.domainEventSink.withTx(tx).publish({
        aggregateType: "payment",
        aggregateId: paymentId,
        eventType: "payment.refunded",
        payload,
        actorUserId: adminUserId,
        actingLegalEntityId: payment.sellerLegalEntityId ?? null,
      });
      return outcome;
    });
  } catch (persistErr) {
    recordMoneyPathEvent("refund_db_persist_failed");
    const logPayload: {
      msg: string;
      paymentId: string;
      stripeRefundId: string | null;
      amountPence: number;
      via: string;
      sellerLegalEntityId: string | null;
      error: string;
    } = {
      msg: "refund_db_persist_failed",
      paymentId,
      stripeRefundId,
      amountPence: intendedPence,
      via,
      sellerLegalEntityId: payment.sellerLegalEntityId ?? null,
      error: persistErr instanceof Error ? persistErr.message : String(persistErr),
    };
    // Written first: if the queue below cannot take the refund, this line is the money trail.
    console.error(JSON.stringify(logPayload));
    await queueForFinance(
      () =>
        deps.paymentRefundReconcile?.enqueue({
          paymentId,
          stripeRefundId,
          adminUserId,
          payload: {
            sellerLegalEntityId: payment.sellerLegalEntityId ?? null,
            amount: gbpPenceToMajorString(intendedPence),
            stripeRefundId,
            via,
          },
        }),
      logPayload,
    );
    return err(
      new PaymentProviderError(
        "Stripe refund succeeded but local ledger update failed — manual reconciliation required",
        500,
      ),
    );
  }

  if (settled.kind === "already_recorded") {
    // A card refund event recorded this refund first, or an earlier attempt did: it is done.
    recordMoneyPathEvent("refund_already_recorded");
    return ok(undefined);
  }
  if (settled.kind !== "recorded") {
    // Stripe has refunded, but the record cannot take it. Retrying cannot change that, so the row
    // finance works from is written already stopped, with the reason: it settles it by hand.
    const notRecordableLog = {
      msg: "refund_not_recordable",
      reason: settled.kind,
      paymentId,
      stripeRefundId,
      amountPence: intendedPence,
      via,
      sellerLegalEntityId: payment.sellerLegalEntityId ?? null,
      ...(settled.kind === "exceeds_payment"
        ? { requestedPence: settled.requestedPence, refundablePence: settled.refundablePence }
        : {}),
    };
    console.error(JSON.stringify(notRecordableLog));
    await queueForFinance(
      () =>
        deps.paymentRefundReconcile?.flagNotRecordable({
          paymentId,
          stripeRefundId,
          adminUserId,
          payload: {
            sellerLegalEntityId: payment.sellerLegalEntityId ?? null,
            amount: gbpPenceToMajorString(intendedPence),
            stripeRefundId,
            via,
          },
          kind: settled.kind,
        }),
      notRecordableLog,
    );
    recordMoneyPathEvent(
      settled.kind === "exceeds_payment" ? "refund_exceeds_payment" : "refund_not_recordable",
    );
    return err(new PaymentProviderError(notRecordableMessage(settled), 409));
  }

  await recordXeroRefundCreditNote(
    deps.xeroPaymentRecorder,
    paymentId,
    gbpPenceToMajorString(settled.refundPence),
    refundKey,
  );
  return ok(undefined);
}

/**
 * Puts a refund Stripe made but the record could not take on finance's list. The caller has
 * already logged it in full, so when the queue cannot take it (the write fails) the money trail
 * is in that log and an alert is raised. The staff request still gets its own "recorded nothing,
 * finance will review" answer instead of a bare server error.
 */
async function queueForFinance(
  write: () => Promise<void> | undefined,
  logged: { paymentId: string; stripeRefundId: string | null },
): Promise<void> {
  try {
    await write();
  } catch (e) {
    recordMoneyPathEvent("refund_reconcile_queue_failed");
    console.error(
      JSON.stringify({
        msg: "refund_reconcile_queue_failed",
        paymentId: logged.paymentId,
        stripeRefundId: logged.stripeRefundId,
        error: e instanceof Error ? e.message : String(e),
      }),
    );
  }
}

function notRecordableMessage(
  settled: Exclude<StaffRefundSettlement, { kind: "recorded" | "already_recorded" }>,
): string {
  switch (settled.kind) {
    case "exceeds_payment":
      return "Stripe refunded this payment, but recording it would take the refunds above what the payment captured. Nothing was recorded; finance needs to review it.";
    case "other_currency":
      return `Stripe refunded this payment, but ${OTHER_CURRENCY_REASON}, so this one was not recorded. Finance needs to review it.`;
    case "not_refundable":
      return "Stripe refunded this payment, but it is no longer in a state a refund can be recorded against. Nothing was recorded; finance needs to review it.";
  }
}
