import type { Database } from "@auction/db";
import type {
  UnappliedMoneyPayload,
  UnappliedMoneyReason,
  UnappliedRefundFigures,
} from "@auction/domain";

/** A finance task for money we could not apply, still open. */
export type OpenUnappliedMoney = UnappliedMoneyPayload & {
  eventId: number;
  receivedAt: Date;
};

/** Narrows open tasks: by the Stripe money (intent or charge, either matches), reason or key. */
export type OpenUnappliedMoneyFilter = {
  paymentIntentId?: string | null;
  chargeId?: string | null;
  reasons?: readonly UnappliedMoneyReason[];
  excludeReasons?: readonly UnappliedMoneyReason[];
  dedupeKey?: string;
  /** The payment the money was received for. */
  paymentId?: string;
  /** Balance money: one Stripe customer's open tasks. */
  stripeCustomerId?: string;
  /** One currency's tasks (case-insensitive): a balance in one currency never closes another's. */
  currency?: string;
};

export interface IUnappliedMoneyReader {
  /** Whether this money was already reported (any state), so it is never reported twice. */
  exists(dedupeKey: string, tx?: Database): Promise<boolean>;
  /**
   * Whether any task, of any reason, was already opened for this Shop payment: by its
   * PaymentIntent, or by its Checkout Session when it has none. One payment is one task, however
   * many ways it is found.
   */
  existsForShopPayment(
    payment: { paymentIntentId: string | null; sessionId: string },
    tx?: Database,
  ): Promise<boolean>;
  /** Open tasks for one Stripe charge, so a full refund of that charge can close them. */
  listOpenByChargeId(chargeId: string): Promise<OpenUnappliedMoney[]>;
  /** One open task, by its key (what staff close by hand). */
  findOpen(dedupeKey: string): Promise<OpenUnappliedMoney | null>;
  /**
   * Whether the charge pays a captured (or since refunded) invoice: it is that invoice's money.
   * Matched by the invoice's recorded charge, or by its recorded payment intent when it recorded
   * no charge (the charge id lookup can fail at capture): the same rule as the refund handler's.
   * Pass the caller's transaction to read it as that transaction sees it (under its locks).
   */
  isChargeOfPaidInvoice(
    charge: { chargeId: string; paymentIntentId: string | null },
    tx?: Database,
  ): Promise<boolean>;
  /**
   * Whether the charge was ever reported as unapplied money, open or closed, by its charge id or
   * by its payment intent (a task recorded before the charge id was known carries only the
   * intent). Such a charge is never an invoice's own money, so its refund never claws back a seller.
   */
  wasEverUnapplied(charge: { chargeId: string; paymentIntentId: string | null }): Promise<boolean>;
  /**
   * Serialises reports of one piece of money inside the caller's transaction, so two deliveries
   * at once cannot both open a task. Released when the transaction ends.
   */
  lockKey(tx: Database, dedupeKey: string): Promise<void>;
  /**
   * What the latest report of a refund of the task's charge said (what went back, what is still
   * pending), or null when none was ever reported. A task still open may then no longer hold all
   * of its money. The latest report wins, so a refund that later failed (nothing back, nothing
   * pending) no longer counts. Pass the caller's transaction to read it under the task's lock.
   */
  latestRefundSeen(dedupeKey: string, tx?: Database): Promise<UnappliedRefundFigures | null>;
  /** Open tasks, newest first. Pass the caller's transaction to read what it has locked. */
  listOpen(
    input: OpenUnappliedMoneyFilter & { limit: number },
    tx?: Database,
  ): Promise<OpenUnappliedMoney[]>;
}
