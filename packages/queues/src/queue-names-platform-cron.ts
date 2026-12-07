export const LOT_LIFECYCLE_TICK_QUEUE_NAME = "lot-lifecycle-tick" as const;
export const PROCESS_NOTIFICATION_OUTBOX_QUEUE_NAME = "process-notification-outbox" as const;
export const STALE_SUBMISSION_DRAFT_REMINDERS_QUEUE_NAME =
  "stale-submission-draft-reminders" as const;
/** Daily removal of drafts their clients deleted more than 30 days ago, with their photos. */
export const PURGE_DELETED_SUBMISSION_DRAFTS_QUEUE_NAME =
  "purge-deleted-submission-drafts" as const;
export const CONSIGNMENT_AGREEMENT_REMINDERS_QUEUE_NAME =
  "consignment-agreement-reminders" as const;
export const PAYMENT_REMINDERS_QUEUE_NAME = "payment-reminders" as const;
export const WATCHED_LOT_REMINDERS_QUEUE_NAME = "watched-lot-reminders" as const;
export const COLLECTION_REMINDERS_QUEUE_NAME = "collection-reminders" as const;
export const REOFFER_SWEEP_QUEUE_NAME = "reoffer-sweep" as const;
/** Alerts staff when a saleroom session is left open after its sale should have ended. */
export const SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME = "saleroom-session-open-sweep" as const;
export const STAFF_ROLE_EXPIRY_QUEUE_NAME = "staff-role-expiry" as const;
/** Daily check for settled private sales whose artwork the register does not show as sold. */
export const PRIVATE_SALE_SETTLEMENT_FOLLOW_UPS_QUEUE_NAME =
  "private-sale-settlement-follow-ups" as const;
/** Re-reads Stripe refunds that were not final and settles each one once it is. */
export const STRIPE_REFUND_RECONCILE_QUEUE_NAME = "stripe-refund-reconcile" as const;
export const CONSIGNMENT_THREAD_SWEEP_QUEUE_NAME = "consignment-thread-sweep" as const;
export const SHOP_STOCK_RECONCILIATION_QUEUE_NAME = "shop-stock-reconciliation" as const;
/** Refreshes the Zoho listing of lots whose sale has just started on its own time. */
export const ZOHO_LISTING_SALE_START_QUEUE_NAME = "zoho-listing-sale-start" as const;
/**
 * The Zoho catalogue sync's scheduled passes (15-minute check, nightly pass) and its retention
 * purge, off the single-concurrency webhook queue so a long pass never delays inbound webhooks.
 */
export const ZOHO_CATALOGUE_SYNC_QUEUE_NAME = "zoho-catalogue-sync" as const;
