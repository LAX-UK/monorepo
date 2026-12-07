export type FinanceCronInternalJobPath =
  | "expire-stale-payments"
  | "retry-refund-reconciles"
  | "refresh-xero-tokens"
  | "retry-xero-webhook-failures"
  | "retry-xero-stripe-capture-sync"
  | "retry-xero-invoice-creation"
  | "ensure-lot-invoices"
  | "process-notification-outbox"
  | "cleanup-display-pairings"
  | "bulk-payout-settlement";

export type IFinanceCronHandlers = {
  expireStalePayments(pendingDays: number, authorizedDays: number): Promise<unknown>;
  retryRefundReconciles(): Promise<unknown>;
  refreshXeroTokens(): Promise<unknown>;
  retryXeroWebhookFailures(): Promise<unknown>;
  retryXeroStripeCaptureSync(): Promise<unknown>;
  retryXeroInvoiceCreation(): Promise<unknown>;
  ensureLotInvoices(): Promise<unknown>;
  processNotificationOutbox(): Promise<unknown>;
  cleanupDisplayPairings(): Promise<unknown>;
  runBulkPayoutSettlement(): Promise<unknown>;
  /** Adds what has cleared to each seller's open payout; moves no money (worker only). */
  runPayoutPreparation(): Promise<unknown>;
  /** Finishes payouts whose send stopped part-way (worker only). */
  runPayoutSendSweep(): Promise<unknown>;
  /** Settles seller transfers whose outcome was never confirmed (worker only). */
  runPayoutSendReconcile(): Promise<unknown>;
};
