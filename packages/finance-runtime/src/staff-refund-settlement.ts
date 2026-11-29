import type { Database } from "@auction/db";
import { refundableAfterRefunds } from "@auction/domain";
import type {
  IPaymentRefundLedger,
  IPaymentWriteRepository,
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
  /** The payment is marked refunded and the buyer's record holds `refundPence`. */
  | { kind: "recorded"; refundPence: number }
  /** This refund is already on the record (an earlier attempt, or a card refund event first). */
  | { kind: "already_recorded" }
  /** The refund would take the payment's refunds above what it captured; nothing was written. */
  | { kind: "exceeds_payment"; requestedPence: number; refundablePence: number }
  /** A refund in another currency is on the record, so what is left cannot be measured. */
  | { kind: "other_currency"; currencies: readonly string[] }
  /** The payment is not in a state a refund applies to; nothing was written. */
  | { kind: "not_refundable"; status: string };

/**
 * What the payment captured less what the buyer was already given back, in pence. Call it while
 * the payment is locked: the sum is only right then.
 */
export async function refundablePenceInTransaction(
  deps: Pick<StaffRefundSettlementDeps, "paymentRefunds">,
  tx: Database,
  payment: { id: string; amount: string },
): Promise<{ refundablePence: number; otherCurrencies: readonly string[] }> {
  const { pence, otherCurrencies } = await deps.paymentRefunds.sumRefundedPenceInTransaction(
    tx,
    payment.id,
  );
  return {
    refundablePence: refundableAfterRefunds(gbpAmountToPence(payment.amount), pence),
    otherCurrencies,
  };
}

/**
 * The one rule for recording a staff refund, shared by the refund itself and by the replay of a
 * refund that could not be recorded. Under the payment's lock it answers, in order:
 * - the refund is already recorded (the payment is already refunded, or the Stripe refund is on
 *   its record): there is nothing left to do, and that is a success;
 * - a refund in another currency is on the record, or this one would take the refunds above what
 *   was captured: nothing is written, and the caller flags it for a person;
 * - otherwise the payment is marked refunded and the buyer's record is written.
 * The seller's payout line and the announcement stay with the caller, in the same transaction.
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
  if (
    stripeRefundId &&
    (await deps.paymentRefunds.hasStripeRefundInTransaction(tx, paymentId, stripeRefundId))
  ) {
    // A card refund event recorded it first. If that refund took the last of the payment, the
    // payment is refunded too; a partial one leaves it as it was.
    const left = await refundablePenceInTransaction(deps, tx, current);
    if (left.otherCurrencies.length === 0 && left.refundablePence === 0) {
      await deps.payments.applyRefundedInTransaction(tx, paymentId, stripeRefundId);
    }
    return { kind: "already_recorded" };
  }

  const { refundablePence, otherCurrencies } = await refundablePenceInTransaction(
    deps,
    tx,
    current,
  );
  if (otherCurrencies.length > 0) return { kind: "other_currency", currencies: otherCurrencies };
  const refundPence = input.requestedPence ?? refundablePence;
  if (refundPence <= 0 || refundPence > refundablePence) {
    return { kind: "exceeds_payment", requestedPence: refundPence, refundablePence };
  }
  if (!(await deps.payments.applyRefundedInTransaction(tx, paymentId, stripeRefundId))) {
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
