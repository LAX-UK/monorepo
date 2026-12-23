import type Stripe from "stripe";
import type { IStripeClientFactory } from "../../lib/stripe-client.js";

/**
 * A refund of a Stripe bank transfer goes back to whichever account Stripe holds for it, and when
 * Stripe did not report the sending account it asks the buyer for one by email. That could pay a
 * different account, so such a refund is refused here and finance pays it straight from the bank,
 * to the source account, with a second person approving (Finance › Bank refunds).
 */
export class RefundSourceAccountUnknownError extends Error {
  readonly code = "source_account_unknown" as const;
  constructor() {
    super("source_account_unknown");
    this.name = "RefundSourceAccountUnknownError";
  }
}

/** What Stripe reported of the account a bank transfer came from; never a full account number. */
export interface ReportedSender {
  readonly sortCode: string | null;
  readonly accountLast4: string | null;
}

const SORT_CODE = /^\d{6}$/;
const LAST4 = /^\d{4}$/;

function isUsable(sender: ReportedSender): boolean {
  return (
    sender.sortCode !== null &&
    sender.accountLast4 !== null &&
    SORT_CODE.test(sender.sortCode.replace(/[\s-]/g, "")) &&
    LAST4.test(sender.accountLast4)
  );
}

/**
 * Whether the senders Stripe reported for a customer's bank transfers name one account. Several
 * different accounts, none, or one with a missing part cannot say which account paid this charge,
 * so the source is unknown and the refund is refused (never guessed).
 */
export function senderIsKnown(senders: readonly ReportedSender[]): boolean {
  if (senders.length === 0 || !senders.every(isUsable)) return false;
  const distinct = new Set(
    senders.map((s) => `${(s.sortCode as string).replace(/[\s-]/g, "")}:${s.accountLast4}`),
  );
  return distinct.size === 1;
}

/** What a refund is made against: the charge, else the PaymentIntent that took the money. */
export type RefundSourceTarget =
  | { readonly chargeId: string; readonly paymentIntentId?: undefined }
  | { readonly paymentIntentId: string; readonly chargeId?: undefined };

/** Checks, before a refund is made, that a bank-transfer payment's source account is known. */
export interface IRefundSourceGuard {
  /** Throws `RefundSourceAccountUnknownError`; passes silently for a card or a known sender. */
  assertKnown(target: RefundSourceTarget): Promise<void>;
}

/** Reads the charge, and for a customer-balance (bank transfer) charge, the funding senders. */
export class StripeRefundSourceGuard implements IRefundSourceGuard {
  constructor(private readonly stripeFactory: IStripeClientFactory) {}

  async assertKnown(target: RefundSourceTarget): Promise<void> {
    const stripe = this.stripeFactory.get();
    if (!stripe) return;
    const charge = await this.charge(stripe, target);
    if (charge?.payment_method_details?.type !== "customer_balance") return;
    const customerId =
      typeof charge.customer === "string" ? charge.customer : (charge.customer?.id ?? null);
    if (customerId === null) throw new RefundSourceAccountUnknownError();
    // One page only: a customer with more transfers than that is not guessed at.
    const page = await stripe.customers.listCashBalanceTransactions(customerId, { limit: 100 });
    const senders: ReportedSender[] = [];
    for (const transaction of page.data) {
      if (transaction.type !== "funded") continue;
      const gb = transaction.funded?.bank_transfer?.gb_bank_transfer;
      senders.push({
        sortCode: gb?.sort_code ?? null,
        accountLast4: gb?.account_number_last4 ?? null,
      });
    }
    if (page.has_more || !senderIsKnown(senders)) throw new RefundSourceAccountUnknownError();
  }

  private async charge(stripe: Stripe, target: RefundSourceTarget): Promise<Stripe.Charge | null> {
    if (target.chargeId !== undefined) return stripe.charges.retrieve(target.chargeId);
    const intent = await stripe.paymentIntents.retrieve(target.paymentIntentId, {
      expand: ["latest_charge"],
    });
    return typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  }
}
