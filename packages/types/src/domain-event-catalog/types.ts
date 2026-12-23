import type { z } from "zod";

/** Known producers that append rows to `domain_events`. */
export type DomainEventProducer =
  | "apps/api"
  | "apps/auth"
  | "apps/worker"
  | "packages/db"
  | "shop-api";

/** Downstream async consumers (projectors, CRM, notifications). */
export type DomainEventConsumer =
  | "zoho"
  | "zoho_artwork_writeback"
  | "zoho_artwork_listing"
  | "zoho_artwork_location"
  | "zoho_fulfilment"
  | "artwork_offer_lock"
  | "xero"
  | "accounting"
  | "notifications"
  | "lot_lifecycle_snapshot"
  | "aml_match_review"
  | "source_of_funds_review"
  | "source_of_funds_documents"
  | "notification_fanout"
  | "admin_impersonation_notify"
  | "clear_artist_blocks"
  | "zoho_campaigns_opt_out_lift"
  | "legal_entity_provisioning"
  | "bid_profile_provisioning"
  | "bid_identity_directory"
  | "lax_auctions_use"
  | "bid_personal_data_anonymisation"
  | "shop_personal_data_anonymisation"
  | "shop_identity_projection"
  | "shop_staff_access"
  | "ssf_transmitter"
  | "subject_data_export"
  | "lot_invoice_initiation"
  | "unsold_choice_deadline"
  | "payment_refund_notify"
  | "payout_transfer_failed_notify"
  | "payout_send"
  | "lot_voided_anti_shilling"
  | "web_public_cache"
  | "audit";

export type PiiClassification = "none" | "operational" | "contains_pii";

/** How producers should dedupe inserts for this event type. */
export type IdempotencyPolicy = "none" | "aggregate_unique" | "aggregate_event_unique";

export type DomainEventDefinition = {
  producers: DomainEventProducer[];
  consumers: DomainEventConsumer[];
  piiClassification: PiiClassification;
  idempotencyPolicy: IdempotencyPolicy;
  payloadSchemas: Readonly<Partial<Record<number, z.ZodTypeAny>>>;
};
