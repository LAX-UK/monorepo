import type { AccountingOrganisation } from "../admin-accounting.js";
import type { LiveDomainEventType } from "./registry.js";

/**
 * Which company a domain event belongs to, by its namespace (the part before the first dot).
 * `platform` events (identity, access, shared catalogue and staff operations) belong to both.
 * `per_record` events are written for both companies, so each stored record says which one it is.
 */
export type EventCompany = AccountingOrganisation | "platform" | "per_record";

type EventNamespace = LiveDomainEventType extends `${infer Namespace}.${string}`
  ? Namespace
  : never;

/** Exhaustive over the catalogue: an event in a new namespace does not compile until it is placed. */
const COMPANY_BY_NAMESPACE = {
  admin: "platform",
  alert: "london_art_exchange",
  aml: "london_auction_xchange",
  artist: "platform",
  artwork_register: "platform",
  auth: "platform",
  bid: "london_auction_xchange",
  bidding_setting: "london_auction_xchange",
  accounting_document: "per_record",
  books_connection: "per_record",
  category: "platform",
  collection: "london_auction_xchange",
  condition_report: "london_auction_xchange",
  data_request: "platform",
  delivery_quote: "london_auction_xchange",
  dispute_case: "london_auction_xchange",
  email: "platform",
  enquiry_routing: "platform",
  export: "platform",
  failed_job: "platform",
  invoice: "london_auction_xchange",
  item_submission: "london_auction_xchange",
  kyc: "london_auction_xchange",
  lax: "platform",
  legal_entity: "london_auction_xchange",
  lot: "london_auction_xchange",
  marketing_enquiry: "platform",
  page_cover: "london_auction_xchange",
  payment: "london_auction_xchange",
  payment_group: "london_auction_xchange",
  payout: "london_auction_xchange",
  private_sale_deal: "london_auction_xchange",
  purchase_problem: "london_auction_xchange",
  sale: "london_auction_xchange",
  sale_registration: "london_auction_xchange",
  saleroom: "london_auction_xchange",
  shop: "london_art_exchange",
  source_of_funds: "london_auction_xchange",
  staff: "platform",
  subject: "platform",
  user: "platform",
  venue: "platform",
} as const satisfies Readonly<Record<EventNamespace, EventCompany>>;

/** The namespaces whose company is read from the record itself. */
export type PerRecordEventNamespace = {
  [Namespace in EventNamespace]: (typeof COMPANY_BY_NAMESPACE)[Namespace] extends "per_record"
    ? Namespace
    : never;
}[EventNamespace];

/** The company of an event type, or undefined where its namespace has not been placed. */
export function eventCompanyOf(eventType: string): EventCompany | undefined {
  const namespace = eventType.split(".", 1)[0] ?? "";
  return Object.hasOwn(COMPANY_BY_NAMESPACE, namespace)
    ? COMPANY_BY_NAMESPACE[namespace as EventNamespace]
    : undefined;
}

/**
 * The namespaces a viewer limited to `companies` must not see. Expressed as what is hidden, so
 * stored events from before the current catalogue stay readable.
 */
export function eventNamespacesHiddenFrom(companies: readonly AccountingOrganisation[]): string[] {
  return Object.entries(COMPANY_BY_NAMESPACE)
    .filter(
      ([, company]) =>
        company !== "platform" && company !== "per_record" && !companies.includes(company),
    )
    .map(([namespace]) => namespace);
}
