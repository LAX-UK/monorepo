import type { Database } from "@auction/db";
import { paymentRefundLeftPence } from "@auction/domain";
import type {
  IPaymentRefundLedger,
  IPaymentWriteRepository,
  PaymentRecord,
} from "@auction/persistence/interfaces";
import { gbpAmountToPence } from "./decimal-money.js";

/** What the staff refund paths need to settle a refund against the payment's own record. */
export type StaffRefundSettlementDeps = {
  payments: Pick<IPaymentWriteRepository, "findByIdInTransaction" | "applyRefundedInTransaction">;
  paymentRefunds: IPaymentRefundLedger;
};

export type StaffRefundSettlementInput = {
  paymentId: string;
  /** The Stripe refund being recorded, when one was made. */
  stripeRefundId: string | null;
  /** The key the buyer's record is written under; a replay of the same key writes nothing. */
  idempotencyKey: string;
  /** What to record, in pence. Left out, everything still refundable. */
  requestedPence: number | null;
};

export type StaffRefundSettlement =
  /**
   * The buyer's record holds `refundPence`; the payment is marked refunded when that was the last
   * of what could be refunded.
   */
  | { kind: "recorded"; refundPence: number }
  /** This refund is already on the record (an earlier attempt, or a card refund event first). */
  | { kind: "already_recorded" }
  /** The refund would take the payment's refunds above what it captured; nothing was written. */
  | { kind: "exceeds_payment"; requestedPence: number; refundablePence: number }
  /** A refund in another currency is on the record, so what is left cannot be measured. */
  | { kind: "other_currency"; currencies: readonly string[] }
  /** The payment is not in a state a refund applies to; nothing was written. */
  | { kind: "not_refundable"; status: string };

/** The payment fields the refund measure reads. */
export type RefundMeasuredPayment = Pick<
  PaymentRecord,
  "id" | "amount" | "status" | "stripeChargeId" | "transferReceivedPence" | "heldMoneyReceivedAt"
>;

/**
 * What is still refundable on the payment, in pence: what it captured (or, for money held in
 * review, what arrived) less what the buyer was already given back. Call it while the payment is
 * locked: the sum is only right then.
 */
export async function refundablePenceInTransaction(
  deps: Pick<StaffRefundSettlementDeps, "paymentRefunds">,
  tx: Database,
  payment: RefundMeasuredPayment,
): Promise<{
  refundablePence: number;
  refundedPence: number;
  otherCurrencies: readonly string[];
}> {
  const { pence, otherCurrencies } = await deps.paymentRefunds.sumRefundedPenceInTransaction(
    tx,
    payment.id,
  );
  return {
    refundablePence: refundLeftPence(payment, pence),
    refundedPence: pence,
    otherCurrencies,
  };
}

/** What is left to refund of the payment once `refundedPence` is on its record. */
function refundLeftPence(payment: RefundMeasuredPayment, refundedPence: number): number {
  return paymentRefundLeftPence(
    {
      status: payment.status,
      stripeChargeId: payment.stripeChargeId,
      transferReceivedPence: payment.transferReceivedPence ?? 0,
      heldMoneyReceivedAt: payment.heldMoneyReceivedAt ?? null,
    },
    gbpAmountToPence(payment.amount),
    refundedPence,
  );
}

/** The statuses a refund applies to. A payment already refunded has nothing left to refund. */
const REFUND_RECORDABLE_STATUSES: ReadonlySet<string> = new Set([
  "captured",
  "requires_manual_review",
]);

/**
 * The one rule for recording a staff refund, shared by the refund itself and by the replay of a
 * refund that could not be recorded. Under the payment's lock it answers, in order:
 * - the refund is already recorded (the payment is already refunded, or its Stripe refund id is on
 *   the payment's record): there is nothing left to do, and that is a success;
 * - a refund in another currency is on the record, or this one would take the refunds above what
 *   is left to refund: nothing is written, and the caller flags it for a person;
 * - otherwise the refund is written to the buyer's record, and the payment is marked refunded
 *   only when its refunds now reach what it captured (what arrived, for money held in review). A
 *   part refund leaves the payment as it was, so the rest can still be refunded.
 * A payment is refunded only in full, so a part-refunded one is still captured and a further
 * refund of it is told apart from an earlier one by its Stripe refund id. The seller's payout line
 * and the announcement stay with the caller, in the same transaction.
 */
export async function settleStaffRefundInTransaction(
  deps: StaffRefundSettlementDeps,
  tx: Database,
  input: StaffRefundSettlementInput,
): Promise<StaffRefundSettlement> {
  const { paymentId, stripeRefundId } = input;
  if (!(await deps.paymentRefunds.lockPaymentInTransaction(tx, paymentId))) {
    return { kind: "not_refundable", status: "missing" };
  }
  const current = await deps.payments.findByIdInTransaction(tx, paymentId);
  if (!current) return { kind: "not_refundable", status: "missing" };

  if (current.status === "refunded") return { kind: "already_recorded" };

  const { refundablePence, refundedPence, otherCurrencies } = await refundablePenceInTransaction(
    deps,
    tx,
    current,
  );
  if (
    stripeRefundId &&
    (await deps.paymentRefunds.hasStripeRefundInTransaction(tx, paymentId, stripeRefundId))
  ) {
    // A card refund event recorded it first. If that refund took the last of the payment, the
    // payment is refunded too; a part one leaves it as it was.
    if (otherCurrencies.length === 0 && refundablePence === 0) {
      await deps.payments.applyRefundedInTransaction(tx, paymentId, stripeRefundId);
    }
    return { kind: "already_recorded" };
  }
  if (!REFUND_RECORDABLE_STATUSES.has(current.status)) {
    return { kind: "not_refundable", status: current.status };
  }
  if (otherCurrencies.length > 0) return { kind: "other_currency", currencies: otherCurrencies };
  const refundPence = input.requestedPence ?? refundablePence;
  if (refundPence <= 0 || refundPence > refundablePence) {
    return { kind: "exceeds_payment", requestedPence: refundPence, refundablePence };
  }
  const reachesAll = refundLeftPence(current, refundedPence + refundPence) === 0;
  if (
    reachesAll &&
    !(await deps.payments.applyRefundedInTransaction(tx, paymentId, stripeRefundId))
  ) {
    return { kind: "not_refundable", status: current.status };
  }
  await deps.paymentRefunds.recordInTransaction(tx, {
    paymentId,
    idempotencyKey: input.idempotencyKey,
    stripeRefundId,
    amountPence: refundPence,
    currency: "GBP",
    source: "staff",
  });
  return { kind: "recorded", refundPence };
}
