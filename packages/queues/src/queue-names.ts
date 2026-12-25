/** Shared dead-letter queue for exhausted retries (not a per-queue `-dlq` suffix). */
export const DEAD_LETTER_QUEUE_NAME = "dead-letter" as const;

export const LOT_LIFECYCLE_QUEUE_NAME = "lot-lifecycle" as const;
export const CONSIGNMENT_REPLY_DELIVERY_QUEUE_NAME = "consignment-reply-delivery" as const;
export const EMAIL_QUEUE_NAME = "email" as const;
export const VALIDATE_UPLOAD_QUEUE_NAME = "validate-upload" as const;
export const PROCESS_IMAGE_QUEUE_NAME = "process-image" as const;
export const IMAGE_CLEANUP_QUEUE_NAME = "image-cleanup" as const;
export const COVER_ANALYSIS_QUEUE_NAME = "cover-analysis" as const;
export const MARKETING_SYNC_QUEUE_NAME = "marketing-sync" as const;
export const MARKETING_EVENTS_QUEUE_NAME = "marketing-events" as const;
export const MARKETING_EVENTS_CAPI_BATCH_QUEUE_NAME = "marketing-events-capi-batch" as const;
export const MARKETING_OUTBOX_POLLER_QUEUE_NAME = "marketing-outbox-poller" as const;
export const PURGE_MARKETING_CLICK_IDS_QUEUE_NAME = "purge-marketing-click-ids" as const;
export const QR_CODE_SCAN_QUEUE_NAME = "qr-code-scan" as const;
export const PURGE_QR_CODE_SCANS_QUEUE_NAME = "purge-qr-code-scans" as const;
export const PURGE_KYC_RETENTION_QUEUE_NAME = "purge-kyc-retention" as const;
export const PURGE_ALERT_RETENTION_QUEUE_NAME = "purge-alert-retention" as const;
/** Clears the kept record of who collected works once its retention has passed. */
export const PURGE_COLLECTION_HANDOVER_QUEUE_NAME = "purge-collection-handover" as const;
/** Clears the recipient address and variables kept on sent mail once its 30 days are up. */
export const PURGE_EMAIL_SNAPSHOTS_QUEUE_NAME = "purge-email-snapshots" as const;
/** Deletes used large-bid confirmation token ids once the token has long expired. */
export const PURGE_BID_LARGE_CONFIRMATIONS_QUEUE_NAME = "purge-bid-large-confirmations" as const;
/** Clears the stored payload of retried and discarded failed jobs after 90 days. */
export const PURGE_FAILED_JOB_PAYLOADS_QUEUE_NAME = "purge-failed-job-payloads" as const;
/** Deletes inbound enquiry mail held in quarantine once its `purge_at` (30 days) has passed. */
export const PURGE_ENQUIRY_INBOUND_QUARANTINE_QUEUE_NAME =
  "purge-enquiry-inbound-quarantine" as const;
export const WEBHOOK_EVENTS_QUEUE_NAME = "webhook-events" as const;
export const GC_PENDING_UPLOADS_QUEUE_NAME = "gc-pending-uploads" as const;
export const IMPERSONATION_SWEEPER_QUEUE_NAME = "impersonation-sweeper" as const;
/** The daily alert digest: one repeat job at 08:00 London time. */
export const ALERT_DIGEST_QUEUE_NAME = "alert-digest" as const;
/** Watches Failed jobs (Needs review) for new or growing kinds of failure: daily, 08:00 London. */
export const FAILED_JOBS_WATCH_QUEUE_NAME = "failed-jobs-watch" as const;
export const PAYOUT_SETTLEMENT_QUEUE_NAME = "payout-settlement" as const;
/**
 * The hourly step that adds what has cleared to each seller's open payout. Its own queue, so a
 * worker that predates it never takes its jobs and runs the weekly settlement in their place.
 */
export const PAYOUT_PREPARATION_QUEUE_NAME = "payout-preparation" as const;
/**
 * Every five minutes: finishes a payout whose send stopped part-way (nothing touched it for fifteen
 * minutes). Its own queue, so it can never be taken for the weekly settlement.
 */
export const PAYOUT_SEND_SWEEP_QUEUE_NAME = "payout-send-sweep" as const;
/**
 * Every five minutes: asks Stripe again about seller transfers whose outcome was never confirmed,
 * and records those it finds. Its own queue, for the same reason.
 */
export const PAYOUT_SEND_RECONCILE_QUEUE_NAME = "payout-send-reconcile" as const;
/**
 * Sends one payout's transfers: one job for each `payout.send_requested`, fed from the outbox by the
 * `payout_send` projector. Its own queue, so a payout whose send keeps failing never holds up the
 * others, and a worker from before it existed never takes its jobs.
 */
export const PAYOUT_SEND_QUEUE_NAME = "payout-send" as const;
export const PAYOUT_STATEMENTS_QUEUE_NAME = "payout-statements" as const;
export const LEGAL_ENTITY_ARCHIVE_QUEUE_NAME = "legal-entity-archive" as const;
export const DATA_EXPORT_QUEUE_NAME = "data-export" as const;
/** "Download my data": assembles one person's ZIP and removes stored copies once they lapse. */
export const SUBJECT_DATA_EXPORT_QUEUE_NAME = "subject-data-export" as const;
export const ATG_SYNC_QUEUE_NAME = "atg-sync" as const;
