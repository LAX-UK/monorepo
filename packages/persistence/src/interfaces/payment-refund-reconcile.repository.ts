/**
 * How many times a queued refund is replayed. A row that reaches it is left for a person: it is
 * no longer listed as pending, and `lastError` says why.
 */
export const PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS = 10;

export type PaymentRefundReconcilePayload = {
  sellerLegalEntityId: string | null;
  amount: string;
  stripeRefundId: string | null;
  via: "admin_manual" | "admin_manual_review";
};

export type PaymentRefundReconcileRow = {
  id: string;
  paymentId: string;
  stripeRefundId: string | null;
  adminUserId: string | null;
  payload: PaymentRefundReconcilePayload;
  attempts: number;
  lastError: string | null;
  reconciledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type PaymentRefundReconcileInput = {
  paymentId: string;
  stripeRefundId: string | null;
  adminUserId: string | null;
  payload: PaymentRefundReconcilePayload;
};

export interface IPaymentRefundReconcileRepository {
  /** Queues a refund to replay. One row per payment and Stripe refund; queuing it again updates it. */
  enqueue(input: PaymentRefundReconcileInput): Promise<void>;

  /**
   * Writes a refund that cannot be recorded as one already stopped (pending no more, attempts at
   * their limit, `error` kept) in a single statement, so it is never left hidden as reconciled or
   * queued as pending. It touches only the row of this payment and Stripe refund.
   */
  flagStopped(input: PaymentRefundReconcileInput & { error: string }): Promise<void>;

  /** Rows still to replay: not reconciled, and below `PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS`. */
  listPending(limit: number): Promise<PaymentRefundReconcileRow[]>;

  markReconciled(id: string): Promise<void>;

  markFailed(id: string, error: string, attempts: number): Promise<void>;

  listPendingStripeCaptureSync(
    limit: number,
  ): Promise<Array<{ paymentId: string; amount: string }>>;

  listPaymentsMissingXeroInvoice(limit: number): Promise<
    Array<{
      paymentId: string;
      lotId: string;
      buyerId: string;
      amount: string;
    }>
  >;
}

/**
 * The payment's queue row belongs to a different refund and, until the old one-row-per-payment key
 * is dropped, a payment has room for one. Nothing is written: another refund's row is never
 * overwritten. The caller logs the refund so finance can settle it from the log.
 */
export class ReconcileQueueOccupied extends Error {
  constructor(
    readonly paymentId: string,
    readonly stripeRefundId: string | null,
  ) {
    super(
      `The refund queue of payment ${paymentId} already holds a different refund (${stripeRefundId ?? "no refund id"} was not queued)`,
    );
    this.name = "ReconcileQueueOccupied";
  }
}
