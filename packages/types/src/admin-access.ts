import { type CapabilityRequirement, requirementCapabilities } from "./role-policy.js";

/**
 * The read rule for a page whose write rule is `write`: anyone who may change what the page shows
 * may open it, and so may anyone holding `admin.read`. The write rule still guards every action.
 */
export function readOrWrite(write: CapabilityRequirement): CapabilityRequirement {
  return { anyOf: [...requirementCapabilities(write), "admin.read"] };
}

/** Minimum access to show the staff admin home link in the shell. */
export const STAFF_OVERVIEW_ACCESS: CapabilityRequirement = {
  anyOf: [
    "auction.manage",
    "saleroom.operate",
    "catalogue.write",
    "specialist.appraise",
    "operations.fulfilment",
    "support.respond",
    "finance.read",
    "platform.admin.full",
    "legal_entity.read",
    "artist.read",
    "client.read",
    "aml.review",
    "admin.read",
  ],
};

/** AML / sanctions watchlist queue + first-line analyst triage; SoF list/triage. */
export const AML_REVIEW_ACCESS: CapabilityRequirement = {
  anyOf: ["aml.review", "compliance.mlro", "platform.admin.full"],
};

/**
 * Binding MLRO decision (checker) on a flagged screening or SoF case. Distinct
 * from `AML_REVIEW_ACCESS` so maker-checker can separate first-line triage from
 * the final clear/block decision.
 */
export const MLRO_DECISION_ACCESS: CapabilityRequirement = {
  anyOf: ["compliance.mlro", "platform.admin.full"],
};

/**
 * Requests for a copy of someone's data: the list, a person's details and every action. The page
 * is personal data throughout, so read-only staff do not get it through `admin.read`.
 */
export const DATA_REQUESTS_MANAGE_ACCESS: CapabilityRequirement = {
  anyOf: ["data_requests.manage", "platform.admin.full"],
};

/** Admin dashboard widgets (attention feed, live metrics). */
export const ADMIN_DASHBOARD_ACCESS: CapabilityRequirement = STAFF_OVERVIEW_ACCESS;

/**
 * The numbers behind the Bid admin home (`GET /admin/home/metrics`): the home page's own rule, so
 * the page and its data can never disagree. What comes back narrows further by role, and amounts
 * need `finance.read`.
 */
export const ADMIN_HOME_METRICS_ACCESS: CapabilityRequirement = ADMIN_DASHBOARD_ACCESS;

/**
 * What needs people on the Bid admin home (`GET /admin/home/summary` and `GET /admin/home/today`):
 * the home page's own rule. Each queue and each kind of event narrows further by its own page's
 * capability, so a person is only ever told about work they may open.
 */
export const ADMIN_HOME_SUMMARY_ACCESS: CapabilityRequirement = ADMIN_DASHBOARD_ACCESS;

export const SUBMISSIONS_ACCESS: CapabilityRequirement = {
  anyOf: ["specialist.appraise", "catalogue.write", "auction.manage"],
};
export const SUBMISSIONS_READ_ACCESS: CapabilityRequirement = readOrWrite(SUBMISSIONS_ACCESS);

/**
 * Consignment messages in Bid admin. Answering a client, assigning a thread and closing it belong
 * to the people who own the client relationship: specialists, client services, sales managers and
 * administrators.
 */
export const CONSIGNMENT_INBOX_REPLY_ACCESS: CapabilityRequirement = {
  anyOf: ["specialist.appraise", "support.respond", "auction.manage", "platform.admin.full"],
};

/**
 * Reading the inbox and its threads: everyone who replies, plus the teams who need the context
 * (cataloguing, finance, compliance, fulfilment) and read-only staff. The saleroom clerk holds
 * none of these, so never sees client messages.
 */
export const CONSIGNMENT_INBOX_READ_ACCESS: CapabilityRequirement = {
  anyOf: [
    ...requirementCapabilities(CONSIGNMENT_INBOX_REPLY_ACCESS),
    "catalogue.write",
    "finance.read",
    "aml.review",
    "operations.fulfilment",
    "admin.read",
  ],
};

/** The team's saved replies are written and retired by sales managers and administrators. */
export const CONSIGNMENT_SAVED_REPLIES_MANAGE_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "platform.admin.full"],
};

export const CONDITION_REPORTS_ACCESS: CapabilityRequirement = {
  anyOf: ["catalogue.write", "specialist.appraise", "platform.admin.full"],
};
export const CONDITION_REPORTS_READ_ACCESS: CapabilityRequirement =
  readOrWrite(CONDITION_REPORTS_ACCESS);

export const LOTS_ACCESS: CapabilityRequirement = {
  anyOf: ["catalogue.write", "auction.manage", "platform.admin.full"],
};
export const LOTS_READ_ACCESS: CapabilityRequirement = readOrWrite(LOTS_ACCESS);

/**
 * What the ATG routes check (`/integrations/atg/*`): only sales management itself. Not
 * `SALES_ACCESS`, which also lets full platform administrators through, so a control for ATG is
 * never offered to someone the route would refuse.
 */
export const ATG_ADMIN_ACCESS: CapabilityRequirement = "auction.manage";

export const SALES_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "platform.admin.full"],
};
export const SALES_READ_ACCESS: CapabilityRequirement = readOrWrite(SALES_ACCESS);

/** View draft sales and work on catalog prep / lots in sale setup. */
export const SALE_CATALOG_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "catalogue.write", "platform.admin.full"],
};
export const SALE_CATALOG_READ_ACCESS: CapabilityRequirement = readOrWrite(SALE_CATALOG_ACCESS);

/** Change catalogue records (sales, lots, media). Matches the catalogue upload policy. */
export const CATALOGUE_WRITE_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "catalogue.write"],
};
/** See catalogue records that are not public yet (drafts, withdrawn, admin detail). */
export const CATALOGUE_READ_ACCESS: CapabilityRequirement = readOrWrite(CATALOGUE_WRITE_ACCESS);

/**
 * A sale's admin record with its lots: catalogue readers, and the saleroom, whose console is
 * built on it.
 */
export const SALE_ADMIN_DETAIL_ACCESS: CapabilityRequirement = {
  anyOf: [...requirementCapabilities(CATALOGUE_READ_ACCESS), "saleroom.operate"],
};

/** Lot documents, lifecycle and the staff lot browser. */
export const LOT_WORK_ACCESS: CapabilityRequirement = {
  anyOf: ["specialist.appraise", "catalogue.write", "auction.manage"],
};
export const LOT_WORK_READ_ACCESS: CapabilityRequirement = readOrWrite(LOT_WORK_ACCESS);

export const ARTISTS_ACCESS: CapabilityRequirement = {
  anyOf: ["artist.read", "artist.review", "catalogue.write", "platform.admin.full"],
};

export const ARTIST_WRITE_ACCESS: CapabilityRequirement = {
  anyOf: ["catalogue.write", "artist.review", "artist.merge", "platform.admin.full"],
};

export const ARTIST_REVIEW_ACCESS: CapabilityRequirement = {
  anyOf: ["artist.review", "platform.admin.full"],
};

export const ARTIST_MERGE_ACCESS: CapabilityRequirement = {
  anyOf: ["artist.merge", "platform.admin.full"],
};

export const ARTIST_DELETE_ACCESS: CapabilityRequirement = {
  anyOf: ["artist.delete", "platform.admin.full"],
};

export const CATEGORIES_ACCESS: CapabilityRequirement = {
  anyOf: ["catalogue.write", "platform.admin.full"],
};
export const CATEGORIES_READ_ACCESS: CapabilityRequirement = readOrWrite(CATEGORIES_ACCESS);

/** The cover pictures of the Sell, About and Private sales pages: catalogue editors and admins. */
export const PAGE_COVERS_ACCESS: CapabilityRequirement = {
  anyOf: ["catalogue.write", "platform.admin.full"],
};
// Marked pure so a bundle that never reads it (the public site's shared navigation) drops it.
export const PAGE_COVERS_READ_ACCESS: CapabilityRequirement =
  /*#__PURE__*/ readOrWrite(PAGE_COVERS_ACCESS);

export const VENUES_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "catalogue.write", "platform.admin.full"],
};
export const VENUES_READ_ACCESS: CapabilityRequirement = readOrWrite(VENUES_ACCESS);

/**
 * The live saleroom: its pages and its actions (telephone bids, paddles, check-in). A saleroom
 * clerk runs it without `auction.manage`, so cannot edit sales.
 */
export const SALEROOM_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "saleroom.operate", "platform.admin.full"],
};

export const LOT_FULFILMENT_ACCESS: CapabilityRequirement = {
  anyOf: ["operations.fulfilment", "platform.admin.full"],
};

/**
 * Collections: the hours and rules for collecting works, closures, and the day's visits. It is the
 * Fulfilment role's work, as lot fulfilment is; read-only staff see it without the actions.
 */
export const COLLECTIONS_ACCESS: CapabilityRequirement = LOT_FULFILMENT_ACCESS;
export const COLLECTIONS_READ_ACCESS: CapabilityRequirement = readOrWrite(COLLECTIONS_ACCESS);

/**
 * Deliveries (docs/design/staff-gaps-delivery-zoho-alerts.md, D5): courier quotes buyers asked
 * for on won lots, from the price to the door. Pricing them is the Fulfilment role's work, as lot
 * fulfilment is.
 *
 * D5 word for word: the page "is hidden from roles without `LOT_FULFILMENT_ACCESS`", and View
 * only is for "roles that can read Lot fulfilment but not write". So reading Deliveries is exactly
 * reading Lot fulfilment, not `readOrWrite`: `admin.read` (the read-only role) cannot open Lot
 * fulfilment, and the list carries buyers' delivery addresses. Today every role that can read Lot
 * fulfilment can also write it, so nobody is View only yet; the two stay separate names so a
 * read-only Lot fulfilment capability would give View only here without another change.
 */
export const DELIVERIES_ACCESS: CapabilityRequirement = LOT_FULFILMENT_ACCESS;
export const DELIVERIES_READ_ACCESS: CapabilityRequirement = LOT_FULFILMENT_ACCESS;

/**
 * A place's storage terms and its "Raise storage invoices" switch (docs/design/storage-terms.md,
 * ST10): Finance and Administrators. The routes also ask for a recent sign-in.
 */
export const COLLECTION_STORAGE_ACCESS: CapabilityRequirement = {
  anyOf: ["finance.platform.write", "platform.admin.full"],
};

/** The Storage tab: everyone who sees Collections (Fulfilment views it), and Finance. */
export const COLLECTION_STORAGE_READ_ACCESS: CapabilityRequirement = {
  anyOf: [
    ...requirementCapabilities(COLLECTIONS_READ_ACCESS),
    ...requirementCapabilities(COLLECTION_STORAGE_ACCESS),
  ],
};

/**
 * The Collections page and its list of places: everyone with a tab on it. Finance sees only the
 * Storage tab; the visits, hours and closures keep `COLLECTIONS_READ_ACCESS`.
 */
export const COLLECTIONS_PAGE_ACCESS: CapabilityRequirement = COLLECTION_STORAGE_READ_ACCESS;

/**
 * Record a buyer default: void an unpaid sale and decide where the lot goes. It cancels a sale
 * and releases the lot, so it belongs to the sales managers who run the lot and to finance, who
 * own the invoice. The administrator holds both.
 */
export const BUYER_DEFAULT_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "finance.platform.write"],
};

/**
 * Raise a new invoice for a sale whose invoice a credit note cancelled (a buyer who paid after a
 * default). It makes an invoice and takes the lot's sale up again, so it needs the platform-wide
 * finance write that releases a credit note and refunds a payment, not the sales managers' access.
 */
export const REINVOICE_ACCESS: CapabilityRequirement = "finance.platform.write";

/**
 * Ask for, approve and record a bank refund, and record the account a payment came from. These are
 * existing finance capabilities, not a new one: refunding a payment already needs the platform-wide
 * finance write. A second person is required by the rule (requester and approver differ), not by
 * a second capability.
 */
export const DIRECT_BANK_REFUND_ACCESS: CapabilityRequirement = "finance.platform.write";
/** See the bank refunds and their trail. */
export const DIRECT_BANK_REFUND_READ_ACCESS: CapabilityRequirement = "finance.read";

/** Finance shell: payments, disputes, payouts, integrations. */
export const FINANCE_ACCESS: CapabilityRequirement = "finance.read";

/**
 * Capture and refund a payment from the admin payments screens. Finance holds
 * `finance.platform.write`; the administrator also holds `finance.entity.write`. Bid staff only:
 * a seller organisation's members never capture or refund, on any path.
 */
export const PAYMENT_WRITE_ACCESS: CapabilityRequirement = "finance.platform.write";

/**
 * Release or refund a payment held for manual review. Platform-wide finance write only:
 * a held payment is not yet any seller entity's to act on.
 */
export const PAYMENT_MANUAL_REVIEW_WRITE_ACCESS: CapabilityRequirement = "finance.platform.write";

/**
 * Allocate a card dispute to the invoices it falls on. It moves each seller's payout, so it is
 * platform-wide finance write, like releasing or refunding a held payment.
 */
export const DISPUTE_ALLOCATION_WRITE_ACCESS: CapabilityRequirement = "finance.platform.write";

/** Finance › Accounting: see the documents sent to the books, like every Finance page. */
export const ACCOUNTING_QUEUE_READ_ACCESS: CapabilityRequirement = FINANCE_ACCESS;

/** Try a refused accounting document again. Platform-wide finance write, like the Xero sync. */
export const ACCOUNTING_QUEUE_WRITE_ACCESS: CapabilityRequirement = "finance.platform.write";

/**
 * Connect, reconnect and disconnect either company's Zoho Books organisation, and remove a stored
 * connection that belongs to no company (Finance › Integrations › Zoho Books). A capability of its
 * own, not part of the Accounting view: the Accounting page names one company, this page names both.
 */
export const BOOKS_CONNECTION_MANAGE_ACCESS: CapabilityRequirement = "books_connection.manage";

/**
 * Approve or decline a seller's request to withdraw a lot. Withdrawing cancels the lot and
 * can pull it out of a sale, so it follows `auction.manage`, not the wider catalogue access.
 */
export const WITHDRAWAL_DECISION_ACCESS: CapabilityRequirement = "auction.manage";

/**
 * Replay a dead-lettered domain-event delivery or retry a webhook. These re-run side effects
 * (emails, ledger writes), so they are an operations action, not an audit read.
 */
export const DELIVERY_REPLAY_ACCESS: CapabilityRequirement = "platform.admin.full";

/**
 * Retry a failed background job or set it aside with a reason. A retry runs the job again, which
 * can repeat something a client sees, so it is an operations action for administrators.
 */
export const FAILED_JOBS_WRITE_ACCESS: CapabilityRequirement = "platform.admin.full";

/** Open the failed jobs list and a job: administrators, and read-only staff who may look but not act. */
export const FAILED_JOBS_READ_ACCESS: CapabilityRequirement = readOrWrite(FAILED_JOBS_WRITE_ACCESS);

export const PAYOUT_PROCESS_ACCESS: CapabilityRequirement = {
  anyOf: ["payout.process", "platform.admin.full"],
};

/**
 * The seller's side of a sold lot (its commission, VAT on commission and what the seller
 * receives): whoever can open the lot, and finance, who pay it out.
 */
export const SELLER_PROCEEDS_READ_ACCESS: CapabilityRequirement = {
  anyOf: [...requirementCapabilities(LOTS_READ_ACCESS), "finance.read", "payout.read"],
};

/**
 * Recording a seller's signed consignment agreement so a held sale can be paid: the sales team
 * who hold the paper, and finance, who run the payout. Replacing one already on record is
 * Administrator only (`PLATFORM_ADMIN_ACCESS`).
 */
export const SELLER_AGREEMENT_RECORD_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "payout.process", "platform.admin.full"],
};

export const PAYOUT_REVERSE_ACCESS: CapabilityRequirement = {
  anyOf: ["payout.reverse", "platform.admin.full"],
};

/** QR code list/read on lot and sale detail pages. */
export const QR_CODES_ACCESS: CapabilityRequirement = LOTS_ACCESS;
export const QR_CODES_READ_ACCESS: CapabilityRequirement = LOTS_READ_ACCESS;

/** Admin home dashboard and widget preferences. */
export const ADMIN_HOME_ACCESS: CapabilityRequirement = STAFF_OVERVIEW_ACCESS;

/** Full platform administration (clients, staff, impersonation). */
export const PLATFORM_ADMIN_ACCESS: CapabilityRequirement = "platform.admin.full";

/**
 * Put marketing events (conversion signals sent to ad platforms) back on the outbox queue. Replay
 * re-sends them, so it is an administrator action; `admin.read` may look at the stats only.
 */
export const MARKETING_EVENTS_REPLAY_ACCESS: CapabilityRequirement = PLATFORM_ADMIN_ACCESS;

/** Redacted domain-event audit feeds (PII still gated per-request). */
export const AUDIT_DOMAIN_EVENTS_ACCESS: CapabilityRequirement = ADMIN_DASHBOARD_ACCESS;

/** Email outbox, events, and suppression management (mutations). */
export const EMAIL_ADMIN_ACCESS: CapabilityRequirement = PLATFORM_ADMIN_ACCESS;

/** Read-only email outbox, events, and suppression list (no mutations). */
export const EMAIL_OBSERVABILITY_ACCESS: CapabilityRequirement = readOrWrite(EMAIL_ADMIN_ACCESS);

/**
 * Lift a bounce, repeated soft bounces or a manual block on a person's email. A complaint is
 * lifted under EMAIL_ADMIN_ACCESS; nobody lifts an unsubscribe.
 */
export const EMAIL_BLOCK_LIFT_ACCESS: CapabilityRequirement = {
  anyOf: ["support.respond", "platform.admin.full"],
};

/** Read a person's email delivery: their sends and any block on their address. */
export const EMAIL_DELIVERY_READ_ACCESS: CapabilityRequirement =
  readOrWrite(EMAIL_BLOCK_LIFT_ACCESS);

/** Client/staff directory list and detail reads. */
export const USERS_DIRECTORY_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "client.read"],
};

/** Per-client bid transaction history in admin. */
export const CLIENT_BIDS_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "bids.read"],
};

/**
 * KYC verification sessions expose identity PII (name, DOB, ID number, nationality).
 * Deliberately decoupled from {@link USERS_DIRECTORY_ACCESS} so relaxing directory
 * reads (e.g. for client services) never leaks PII. Platform admin only.
 */
export const CLIENT_KYC_ACCESS: CapabilityRequirement = PLATFORM_ADMIN_ACCESS;

/**
 * Session / IP activity history. Decoupled from {@link USERS_DIRECTORY_ACCESS}
 * for the same least-privilege reason as {@link CLIENT_KYC_ACCESS}. Platform admin only.
 */
export const CLIENT_ACTIVITY_ACCESS: CapabilityRequirement = PLATFORM_ADMIN_ACCESS;

/** Onboarding & verification queues. */
export const ONBOARDING_QUEUES_ACCESS: CapabilityRequirement = STAFF_OVERVIEW_ACCESS;

/** Invitations list and mutations. */
export const INVITATIONS_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "user.invite"],
};

/** Set client/staff role and staff-role assignments (API uses user.invite). */
export const USER_ROLE_MANAGEMENT_ACCESS: CapabilityRequirement = INVITATIONS_ACCESS;

/**
 * The access review: every staff member's roles and when each ends. Those who manage roles use
 * it to act; read-only staff (auditors) see it without the actions.
 */
export const STAFF_ACCESS_REVIEW_ACCESS: CapabilityRequirement = readOrWrite(
  USER_ROLE_MANAGEMENT_ACCESS,
);

/** One person's role assignments: on their staff record and in the access review. */
export const STAFF_ROLES_READ_ACCESS: CapabilityRequirement = {
  anyOf: [
    ...new Set([
      ...requirementCapabilities(USERS_DIRECTORY_ACCESS),
      ...requirementCapabilities(STAFF_ACCESS_REVIEW_ACCESS),
    ]),
  ],
};

/** Moving a legal entity through its compliance lifecycle (restrict, lift a restriction). */
export const LEGAL_ENTITY_WRITE_ACCESS: CapabilityRequirement = "legal_entity.write";

/** Legal entity browse and read-only admin views. */
export const LEGAL_ENTITY_BROWSE_ACCESS: CapabilityRequirement = "legal_entity.read";

/** Narrower access for user pickers in catalog/forms (not full directory). */
export const USER_PICKER_ACCESS: CapabilityRequirement = {
  anyOf: ["catalogue.write", "artist.review", "platform.admin.full"],
};

/**
 * Contact form enquiries in the staff work inbox: reading what the sender wrote (personal data)
 * and marking an enquiry handled. Client services and administrators.
 */
export const MARKETING_ENQUIRIES_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond"],
};

/**
 * Account deletions the daily purge is holding because the person still has something open.
 * Client services and administrators see the work and contact the person.
 */
export const DELETION_HOLD_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond"],
};

/**
 * Purchase problems buyers report on a paid purchase: what they wrote, the purchase, and the
 * work to resolve it. Client services answer the buyer; administrators hold the same access.
 * Finance reaches the payment itself from the payments screens.
 */
export const PURCHASE_PROBLEMS_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond"],
};

/** Private sale enquiries: the work offered, the budget and how to reach the sender. */
export const PRIVATE_SALE_ENQUIRIES_READ_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "enquiries.private_sale.read"],
};

/** The Enquiries list and record: general enquiries, private sale enquiries, or both. */
export const ENQUIRIES_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond", "enquiries.private_sale.read"],
};

/** Hand an enquiry to a colleague, or take it back. */
export const ENQUIRY_ASSIGN_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond", "private_sale.manage"],
};

/**
 * Answer an enquirer by email from the enquiry page. Today the same people who may work the
 * enquiry, but its own rule so it can change without touching assignment. It is not enough alone:
 * the person must also be able to read that enquiry (`canReplyToEnquiry` in the domain package).
 * Read-only access to an enquiry never allows a reply.
 */
export const ENQUIRY_REPLY_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond", "private_sale.manage"],
};

/** Open a private sale deal and move it through its stages. */
export const PRIVATE_SALE_DEALS_MANAGE_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "private_sale.manage"],
};

/**
 * Read a private sale deal: those who run it, those who answer its enquiries, Finance, who
 * invoice it, Fulfilment, who hand the work over, and Compliance, who decide its checks.
 */
export const PRIVATE_SALE_DEALS_READ_ACCESS: CapabilityRequirement = {
  anyOf: [
    "platform.admin.full",
    "private_sale.manage",
    "enquiries.private_sale.read",
    "finance.read",
    "operations.fulfilment",
    "aml.review",
    "compliance.mlro",
  ],
};

/**
 * See every private sale deal. A specialist holds the same management capability but sees only the
 * deals they own, and fulfilment sees only the deals that are paid and waiting to be handed over.
 */
export const PRIVATE_SALE_DEALS_ALL_ACCESS: CapabilityRequirement = {
  anyOf: [
    "platform.admin.full",
    "auction.manage",
    "support.respond",
    "finance.read",
    "aml.review",
    "compliance.mlro",
  ],
};

/**
 * See how a deal's parties stand on identity, screening and source of funds: those who run the deal
 * and those who decide the checks. Finance and fulfilment work without them.
 */
export const PRIVATE_SALE_DEALS_CHECKS_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "private_sale.manage", "aml.review", "compliance.mlro"],
};

/**
 * Set a deal's VAT treatment, issue its invoice and return the buyer's money. These move money,
 * so they follow platform-wide finance write, like releasing or refunding a held payment.
 */
export const PRIVATE_SALE_DEALS_FINANCE_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "finance.platform.write"],
};

/** Hand a paid work over (collection or shipping), through the same fulfilment role as a lot. */
export const PRIVATE_SALE_DEALS_RELEASE_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "operations.fulfilment"],
};

/** Choose which specialist receives each department's enquiries. */
export const ENQUIRY_ROUTING_MANAGE_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "auction.manage"],
};

/** Suspend, unsuspend, and bulk user moderation. */
export const USER_MODERATION_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond"],
};

/**
 * Moving an account to a new email address for someone who has lost the old inbox. Today the same
 * people as {@link USER_MODERATION_ACCESS}, but it is its own rule: it changes where an account's
 * sign-in and security mail go, so it can be narrowed without touching suspend or unsuspend.
 */
export const STAFF_EMAIL_CHANGE_ACCESS: CapabilityRequirement = {
  anyOf: ["platform.admin.full", "support.respond"],
};

/** Legal entity picker in admin forms. */
export const LEGAL_ENTITY_PICKER_ACCESS: CapabilityRequirement = {
  anyOf: ["legal_entity.read", "catalogue.write", "auction.manage", "platform.admin.full"],
};
