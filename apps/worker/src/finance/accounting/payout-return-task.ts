import type { PayoutReturn, PayoutReturnKind } from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import type { UnappliedMoney, UnappliedMoneyReason } from "@auction/domain";
import type { IUnappliedMoneyRecorder } from "@auction/finance-runtime";

/** Opens the finance task (and its alert) for returned payout money; a repeat opens nothing. */
export interface PayoutReturnTaskOpener {
  open(money: UnappliedMoney): Promise<void>;
}

const REASON: Readonly<Record<PayoutReturnKind, UnappliedMoneyReason>> = {
  payout_reversed: "books_payout_reversed",
  transfer_reversed: "books_payout_transfer_reversed",
  money_recovered: "books_payout_money_recovered",
};

/** The task for one return, keyed by the event that reported it. */
export function payoutReturnTask(returned: PayoutReturn, eventId: number): UnappliedMoney {
  return {
    reason: REASON[returned.kind],
    paymentId: null,
    paymentGroupId: null,
    stripePaymentIntentId: null,
    stripeChargeId: null,
    stripeCustomerId: null,
    stripeEventId: `payout_return:${eventId}`,
    payoutId: returned.payoutId,
    payoutSellerLegalEntityId: returned.sellerId,
    stripeTransferId: returned.stripeTransferId,
    accountingReference: returned.billPaymentReference,
    amountCents: returned.amountPence,
    currency: "GBP",
  };
}

/** The tasks written as every unapplied-money task is: a domain event, in its own transaction. */
export function payoutReturnTaskOpener(
  recorder: Pick<IUnappliedMoneyRecorder, "record">,
  transactions: { runInTransaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> },
): PayoutReturnTaskOpener {
  return {
    open: (money) => transactions.runInTransaction((tx) => recorder.record(tx, money, null)),
  };
}
