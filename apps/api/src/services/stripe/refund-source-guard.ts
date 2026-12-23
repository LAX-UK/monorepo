import type Stripe from "stripe";
import type { IStripeClientFactory } from "../../lib/stripe-client.js";
import { executeWithStripeRetries } from "../../lib/stripe-retries.js";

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

/**
 * Stripe could not be read to check the sending account (no answer, rate limit, an outage). Nothing
 * was sent: the guard runs before a refund is made, so no refund exists and no money is held for it.
 * Callers treat it as "not sent", never as an unanswered refund, and a person may simply try again.
 */
export class RefundSourceCheckFailedError extends Error {
  readonly code = "source_check_failed" as const;
  constructor() {
    super("source_check_failed");
    this.name = "RefundSourceCheckFailedError";
  }
}

/** Whether a refund was stopped by the source check before Stripe was asked to make it. */
export function isRefundNotSent(
  e: unknown,
): e is RefundSourceAccountUnknownError | RefundSourceCheckFailedError {
  return e instanceof RefundSourceAccountUnknownError || e instanceof RefundSourceCheckFailedError;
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
  /**
   * Throws `RefundSourceAccountUnknownError` when the account is not known, and
   * `RefundSourceCheckFailedError` when Stripe could not be read; passes silently for a card or a
   * known sender. Either way no refund was made.
   */
  assertKnown(target: RefundSourceTarget): Promise<void>;
}

/** Reads the charge, and for a customer-balance (bank transfer) charge, the funding senders. */
export class StripeRefundSourceGuard implements IRefundSourceGuard {
  constructor(private readonly stripeFactory: IStripeClientFactory) {}

  async assertKnown(target: RefundSourceTarget): Promise<void> {
    const stripe = this.stripeFactory.get();
    if (!stripe) return;
    const charge = await this.read(() => this.charge(stripe, target));
    if (charge?.payment_method_details?.type !== "customer_balance") return;
    const customerId =
      typeof charge.customer === "string" ? charge.customer : (charge.customer?.id ?? null);
    if (customerId === null) throw new RefundSourceAccountUnknownError();
    // One page only: a customer with more transfers than that is not guessed at.
    const page = await this.read(() =>
      stripe.customers.listCashBalanceTransactions(customerId, { limit: 100 }),
    );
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

  /** A Stripe read, retried like every other Stripe call; a failure that outlasts that is "not sent". */
  private async read<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await executeWithStripeRetries(call);
    } catch {
      throw new RefundSourceCheckFailedError();
    }
  }

  private async charge(stripe: Stripe, target: RefundSourceTarget): Promise<Stripe.Charge | null> {
    if (target.chargeId !== undefined) return stripe.charges.retrieve(target.chargeId);
    const intent = await stripe.paymentIntents.retrieve(target.paymentIntentId, {
      expand: ["latest_charge"],
    });
    return typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  }
}
