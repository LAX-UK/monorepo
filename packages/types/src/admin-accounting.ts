import { formatMoneyPence } from "./money-display.js";
/**
 * Finance › Accounting: the documents LAX sends to the books (Zoho Books), as staff see them. This
 * is the contract between the API and the Bid admin screen. The tabs follow the accounting
 * domain's `queueTabFor`; a document is tried again under the same LAX reference, never as a new
 * document.
 */

export const ACCOUNTING_QUEUE_TABS = ["needs_person", "failed", "waiting", "issued"] as const;
export type AccountingQueueTab = (typeof ACCOUNTING_QUEUE_TABS)[number];

export const ACCOUNTING_QUEUE_TAB_LABELS: Readonly<Record<AccountingQueueTab, string>> = {
  needs_person: "Needs a person",
  failed: "Failed",
  waiting: "Waiting",
  issued: "Issued",
};

export function isAccountingQueueTab(value: string): value is AccountingQueueTab {
  return (ACCOUNTING_QUEUE_TABS as readonly string[]).includes(value);
}

/** The two companies whose books LAX keeps. */
export const ACCOUNTING_ORGANISATIONS = ["london_auction_xchange", "london_art_exchange"] as const;
export type AccountingOrganisation = (typeof ACCOUNTING_ORGANISATIONS)[number];

/** The companies whose records Bid admin may read. */
export const BID_ADMIN_COMPANIES: readonly AccountingOrganisation[] = ["london_auction_xchange"];

export const ACCOUNTING_ORGANISATION_LABELS: Readonly<Record<AccountingOrganisation, string>> = {
  london_auction_xchange: "London Auction Xchange",
  london_art_exchange: "London Art Exchange",
};

export function isAccountingOrganisation(value: string): value is AccountingOrganisation {
  return (ACCOUNTING_ORGANISATIONS as readonly string[]).includes(value);
}

export const ACCOUNTING_DOCUMENT_TYPES = [
  "invoice",
  "payment",
  "credit_note",
  "bill",
  "contact",
  "expense",
  "transfer",
  "bill_payment",
] as const;
export type AccountingDocumentType = (typeof ACCOUNTING_DOCUMENT_TYPES)[number];

export const ACCOUNTING_DOCUMENT_TYPE_LABELS: Readonly<Record<AccountingDocumentType, string>> = {
  invoice: "Invoice",
  payment: "Payment",
  credit_note: "Credit note",
  bill: "Bill",
  contact: "Contact",
  /** Stripe's fees, booked as an expense paid from Stripe clearing (flow 25). */
  expense: "Stripe fees",
  /** A Stripe payout, booked as a transfer from Stripe clearing to the bank (flow 25). */
  transfer: "Stripe payout",
  /** A seller's or artist's payout paid: their bill paid from Stripe clearing (PR 12). */
  bill_payment: "Payout payment",
};

export const ACCOUNTING_PRODUCTS = ["bid", "shop", "lax_art"] as const;
export type AccountingProduct = (typeof ACCOUNTING_PRODUCTS)[number];

/** The names the accounting design uses (`LAX-SHOP-…` and `LAX-ART-…` references): Bid, Shop, Art. */
export const ACCOUNTING_PRODUCT_LABELS: Readonly<Record<AccountingProduct, string>> = {
  bid: "Bid",
  shop: "Shop",
  lax_art: "Art",
};

export type AccountingDocumentState =
  | "pending"
  | "sending"
  | "issued"
  | "unknown"
  | "needs_review"
  | "failed"
  | "cancelled";

/** How the document was sent: a rehearsal that reaches no books, the test books or the real ones. */
export type AccountingTargetMode = "dry_run" | "test_org" | "live";

/** Why a document is parked: kept here and never sent until the accountant or a person decides. */
export const ACCOUNTING_PARK_REASONS = [
  "vat_on_delivery",
  "invoice_cancelled",
  "vat_on_outside_uk_delivery",
  "buyer_default_treatment",
  "credited_invoice_cancelled",
  "refund_outside_stripe",
  "seller_payout_treatment",
  "artist_payout_treatment",
  "payout_lines_unmapped",
  "payout_paid_outside_stripe",
] as const;
export type AccountingParkReason = (typeof ACCOUNTING_PARK_REASONS)[number];

/** One invoice a payment is applied to, and how much of the payment it takes. */
export type AccountingAppliedTo = { reference: string; amountPence: number };

/**
 * A document a queued one waits for (a payment's invoice, an invoice's contact) and its state in
 * the same books; null when nothing is registered under that reference there yet.
 */
export type AccountingWaitingFor = { reference: string; state: AccountingDocumentState | null };

/** Two calendar days, "YYYY-MM-DD": the one a document had and the one it moves to. */
export type AccountingDateMove = { from: string; to: string };

/** One document on the page. */
export type AccountingQueueRow = {
  id: string;
  /** The LAX reference, e.g. LAX-BID-INV-01h…; the same for every try. */
  reference: string;
  documentType: AccountingDocumentType;
  /** What it is, in a few words: "Payment · Pay several", "Delivery · Pay several". */
  label: string;
  /** Kept here and never sent until this is settled; null when it goes to Books as usual. */
  parked: AccountingParkReason | null;
  /** A payment's invoices and what it applies to each, to the penny; empty for other documents. */
  appliedTo: AccountingAppliedTo[];
  /** For a queued document: what it still waits for before it can be sent; empty otherwise. */
  waitingFor: AccountingWaitingFor[];
  product: AccountingProduct;
  organisation: AccountingOrganisation;
  state: AccountingDocumentState;
  targetMode: AccountingTargetMode | null;
  /** The document's total in pence, VAT included. */
  grossPence: number;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  /** What went wrong, in plain English; null when nothing has. */
  problem: string | null;
  /** The provider's own code behind `problem`, for support; never shown on its own. */
  problemCode: string | null;
  /** Refused because its date is in a locked period: a person must confirm booking it today. */
  lockedPeriod: boolean;
  /** The Books document, once it exists there. `url` is null in a rehearsal or when unknown. */
  books: { number: string; id: string; url: string | null } | null;
  /** The person may try this document again now. */
  canTryAgain: boolean;
  /**
   * The person may ask to release this parked document (they hold the finance write permission).
   * Whether its reason is settled is checked when they ask, against the stored rows.
   */
  canRelease: boolean;
  /**
   * "Book on today's date" may be used (a locked-period refusal, and the person may act): the day
   * the document is dated now and the day it would be booked on. Null otherwise.
   */
  bookToday: AccountingDateMove | null;
  /** Staff moved its booked date: the day it was made for and the day it is booked on. */
  redated: AccountingDateMove | null;
};

/**
 * A bank transfer that has partly arrived. It makes no Books document: the payment reaches Books
 * once the whole amount has arrived and been applied. Listed here so finance can reconcile it.
 */
export type AccountingPartFundedTransfer = {
  /** The LAX reference its payment will carry once it is booked. */
  reference: string;
  /** One transfer for several invoices ("Pay several"). */
  paySeveral: boolean;
  /** The paying account's name. */
  buyer: string;
  receivedPence: number;
  totalPence: number;
  /** When the provider last reported money arriving. */
  since: string | null;
};

/** The last document that reached Books (or, in a rehearsal, was rehearsed), for the header. */
export type AccountingLastSent = { at: string; rehearsal: boolean };

export type AccountingQueuePage = {
  tab: AccountingQueueTab;
  /** The LAX reference search in force, as validated; null when there is none. */
  reference: string | null;
  rows: AccountingQueueRow[];
  /** Documents in this tab under the search. */
  total: number;
  counts: Record<AccountingQueueTab, number>;
  /** Documents that reached Books today (London). */
  issuedToday: number;
  /** The latest document issued for the company, whatever the search; null for none. */
  lastSent: AccountingLastSent | null;
  limit: number;
  offset: number;
  /** Stored rows that could not be read back; they are counted but not listed. */
  unreadable: number;
  /** The person may try documents again (they hold the finance write permission). */
  canAct: boolean;
  /** Bank transfers that have only partly arrived (Bid), oldest first; no Books document yet. */
  partFundedTransfers: AccountingPartFundedTransfer[];
  /** "Pay several" refunds no invoice or courier quote could take (Bid): need a person to assign. */
  unattributedRefunds: AccountingUnattributedRefund[];
};

export type AccountingTryAgainOutcome = "requeued" | "already_queued";

export type AccountingTryAgainResult = {
  id: string;
  reference: string;
  outcome: AccountingTryAgainOutcome;
};

/** "Book on today's date": queued again, dated `bookedOn`. The same refusals as a try again. */
export type AccountingBookTodayResult = AccountingTryAgainResult & {
  /** The day it is booked on now; null only for a queued document whose date was never moved. */
  bookedOn: string | null;
};

/** Said when today is no longer the day the person confirmed (the page was open past midnight). */
export const ACCOUNTING_BOOK_TODAY_DATE_CHANGED_TEXT =
  "The date has changed since you opened this. Refresh the page and confirm the new date.";

/** Why a try again was refused; the route words each one for staff. */
export type AccountingTryAgainRefusal = "not_found" | "not_allowed" | "unreadable";

export type AccountingReleaseOutcome = "released" | "already_queued";

export type AccountingReleaseResult = {
  id: string;
  reference: string;
  outcome: AccountingReleaseOutcome;
  /** The parked draft was replaced by the document rebuilt from the stored rows. */
  rebuilt: boolean;
};

/** Why a release was refused. `unresolved`: the reason it is parked is not settled yet. */
export type AccountingReleaseRefusal = "not_found" | "not_allowed" | "unreadable" | "unresolved";

/**
 * A Shop refund staff settled outside Stripe: credited, but the account the money went back from is
 * not held in LAX, so no refund is recorded in Books and the credit note is not sent.
 */
const ACCOUNTING_PARKED_TEXT_OUTSIDE_STRIPE =
  "This refund was settled outside Stripe, and LAX does not hold the account it was paid from, so this credit note is not sent to Books. Do not cancel it (it keeps the invoice from being credited twice); ask engineering (see the runbook).";

const ACCOUNTING_PARKED_TEXT_SELLER_PAYOUT =
  "Waiting for the accountant: how a seller payout is booked. This bill (or its payment) stays out of Books until they confirm it; releasing it needs engineering.";
const ACCOUNTING_PARKED_TEXT_ARTIST_PAYOUT =
  "Waiting for the accountant: whether LAX sells an artist's work as principal or agent, and so how the payout is booked. This stays out of Books until they confirm it; releasing it needs engineering.";
const ACCOUNTING_PARKED_TEXT_PAYOUT_UNMAPPED =
  "This payout holds lines a bill cannot list (a refund, an adjustment, a private sale or a Stripe fee), so it is not sent to Books. Book it by hand (see the runbook); do not cancel it.";
const ACCOUNTING_PARKED_TEXT_PAYOUT_OUTSIDE_STRIPE =
  "This payout was marked paid outside Stripe, and LAX does not hold the account it was paid from, so this payment is not sent to Books. Do not cancel it; ask engineering (see the runbook).";

/** What staff are told when a parked document cannot be released yet, by why it is parked. */
export const ACCOUNTING_RELEASE_UNRESOLVED_TEXT: Readonly<Record<AccountingParkReason, string>> = {
  vat_on_delivery:
    "The accountant has not yet confirmed how delivery is booked, so this stays out of Books.",
  invoice_cancelled:
    "The invoice this pays is still cancelled. Reinstate it in Bid first, or refund the buyer.",
  vat_on_outside_uk_delivery:
    "The accountant has not yet confirmed how outside-UK delivery is booked, so this stays out of Books.",
  buyer_default_treatment:
    "No treatment is set for buyer defaults, so this stays out of Books. Ask engineering.",
  credited_invoice_cancelled:
    "The invoice this credits was cancelled in Accounting, so it cannot be sent to Books.",
  refund_outside_stripe: ACCOUNTING_PARKED_TEXT_OUTSIDE_STRIPE,
  seller_payout_treatment: ACCOUNTING_PARKED_TEXT_SELLER_PAYOUT,
  artist_payout_treatment: ACCOUNTING_PARKED_TEXT_ARTIST_PAYOUT,
  payout_lines_unmapped: ACCOUNTING_PARKED_TEXT_PAYOUT_UNMAPPED,
  payout_paid_outside_stripe: ACCOUNTING_PARKED_TEXT_PAYOUT_OUTSIDE_STRIPE,
};

/** A payment applied to an invoice that was cancelled in Accounting cannot be sent. */
export const ACCOUNTING_RELEASE_INVOICE_CANCELLED_TEXT =
  "An invoice this pays was cancelled in Accounting, so it cannot be sent to Books. Refund the buyer.";

/** Rebuilt from what Bid holds now, the document is not the one that was parked. */
export const ACCOUNTING_RELEASE_CHANGED_TEXT =
  "This no longer matches what Bid holds for it. Ask engineering to look at it before it is released.";

const ACCOUNTING_PARKED_TEXT_VAT =
  "VAT on delivery. This stays out of Books until the accountant confirms how delivery is booked. Then press Release.";
const ACCOUNTING_PARKED_TEXT_CANCELLED =
  "The invoice this pays was cancelled after it was paid, so this is not sent to Books. Refund the buyer, or reinstate the invoice in Bid and press Release.";

const ACCOUNTING_PARKED_TEXT_OUTSIDE_UK =
  "Waiting for the accountant: VAT on outside-UK delivery. This stays out of Books until they confirm how it is booked. Then press Release.";

const ACCOUNTING_PARKED_TEXT_DEFAULT =
  "An issued invoice cancelled after a buyer default. Release this full credit note to send it to Books.";

const ACCOUNTING_PARKED_TEXT_CREDITED_CANCELLED =
  "The invoice this credits was cancelled in Accounting, so this is not sent to Books. Cancel it, or ask engineering.";

const KIND_NAME: Readonly<Record<string, string>> = {
  auth: "Books would not accept our sign-in",
  rate_limited: "Books asked us to slow down",
  budget_exhausted: "Today's Books call allowance is used up",
  server: "Books had a problem on its side",
  network: "Books could not be reached",
  unknown: "Books did not give a clear answer",
  not_found: "Books could not find something this document refers to",
  conflict: "Books holds a conflicting record",
};

/** Each refusal ends with the next step, so a row says what will happen and what a person can do. */
const KIND_NEXT_STEP: Readonly<Record<string, string>> = {
  auth: "Ask engineering to reconnect Books.",
  rate_limited: "We'll keep trying; you can also try now.",
  budget_exhausted: "It sends again once the allowance resets; you can also try now.",
  server: "We'll keep trying; you can also try now.",
  network: "We'll keep trying; you can also try now.",
  unknown: "Check Books for this reference, then try again.",
  not_found: "Check Books, then try again.",
  conflict: "Check Books for this reference, then try again.",
};

const CODE_TEXT: Readonly<Record<string, string>> = {
  zoho_books_organisation_not_configured: "This company's Books organisation is not set up yet.",
  zoho_books_entity_mismatch:
    "The document and what it refers to belong to different companies' books.",
  zoho_books_writes_disabled:
    "Sending to Books is switched off for this company, so this was only rehearsed.",
  zoho_books_test_stamp_missing:
    "This test company's Books settings have no test data tag, so nothing was sent. Ask engineering.",
  zoho_books_validation_test_stamp_missing:
    "This test company's Books settings have no test data tag, so nothing was sent. Ask engineering.",
  zoho_books_mapping_vat_on_unregistered_entity:
    "A line carries VAT, but this company is not registered for VAT in Books.",
  zoho_books_mapping_no_tax_id: "A line carries VAT, but Books has no VAT rate set up for it.",
  zoho_books_mapping_vat_differs_from_books:
    "Books would work out a different VAT for a line than LAX did.",
  zoho_books_mapping_mixed_basis: "The lines mix prices with and without VAT.",
  zoho_books_mapping_unresolved_invoice: "A payment refers to an invoice that is not in Books yet.",
  zoho_books_contact_not_customer: "The contact in Books is not set up as a customer.",
  zoho_books_contact_not_vendor: "The contact in Books is not set up as a supplier.",
  zoho_books_contact_ambiguous: "More than one contact in Books carries this reference.",
  zoho_books_duplicate_ambiguous: "More than one document in Books carries this reference.",
  zoho_books_payment_mismatch:
    "Books already holds a payment under this reference that differs from ours.",
  zoho_books_reference_not_confirmed: "Books did not confirm the LAX reference on the document.",
  zoho_books_validation_invalid_request: "Books refused the document as it was sent.",
  zoho_books_validation_rejected_by_zoho: "Books refused the document as it was sent.",
  accounting_no_adapter_for_mode: "Nothing is set up to send documents for this mode.",
  accounting_parked_vat_on_delivery: ACCOUNTING_PARKED_TEXT_VAT,
  accounting_parked_invoice_cancelled: ACCOUNTING_PARKED_TEXT_CANCELLED,
  accounting_parked_vat_on_outside_uk_delivery: ACCOUNTING_PARKED_TEXT_OUTSIDE_UK,
  accounting_parked_buyer_default_treatment: ACCOUNTING_PARKED_TEXT_DEFAULT,
  accounting_parked_credited_invoice_cancelled: ACCOUNTING_PARKED_TEXT_CREDITED_CANCELLED,
  accounting_parked_refund_outside_stripe: ACCOUNTING_PARKED_TEXT_OUTSIDE_STRIPE,
  accounting_parked_seller_payout_treatment: ACCOUNTING_PARKED_TEXT_SELLER_PAYOUT,
  accounting_parked_artist_payout_treatment: ACCOUNTING_PARKED_TEXT_ARTIST_PAYOUT,
  accounting_parked_payout_lines_unmapped: ACCOUNTING_PARKED_TEXT_PAYOUT_UNMAPPED,
  accounting_parked_payout_paid_outside_stripe: ACCOUNTING_PARKED_TEXT_PAYOUT_OUTSIDE_STRIPE,
  zoho_books_bill_payment_mismatch:
    "Books already holds a payout payment under this reference that differs from ours.",
  zoho_books_bill_missing: "The bill this pays is not in Books yet.",
  accounting_refund_reversed_after_credit:
    "The refund this credit note is for failed after the credit note was issued in Books, so the buyer did not get the money. Nothing is reversed automatically: ask the accountant how to reverse it in Books, and check whether it was already refunded from Stripe clearing.",
  accounting_credit_note_refund_refused:
    "Books refused to refund this credit note from Stripe clearing. Refund it by hand in Books from Stripe clearing (see the runbook).",
  accounting_direct_bank_refund_refused:
    "Books refused to record the bank refund against this credit note. The money has already left the bank: record the refund by hand in Books against this credit note, from the bank account (see the runbook).",
};

/** What a person is told about a parked document, by why it is parked. */
export const ACCOUNTING_PARKED_TEXT: Readonly<Record<AccountingParkReason, string>> = {
  vat_on_delivery: ACCOUNTING_PARKED_TEXT_VAT,
  invoice_cancelled: ACCOUNTING_PARKED_TEXT_CANCELLED,
  vat_on_outside_uk_delivery: ACCOUNTING_PARKED_TEXT_OUTSIDE_UK,
  buyer_default_treatment: ACCOUNTING_PARKED_TEXT_DEFAULT,
  credited_invoice_cancelled: ACCOUNTING_PARKED_TEXT_CREDITED_CANCELLED,
  refund_outside_stripe: ACCOUNTING_PARKED_TEXT_OUTSIDE_STRIPE,
  seller_payout_treatment: ACCOUNTING_PARKED_TEXT_SELLER_PAYOUT,
  artist_payout_treatment: ACCOUNTING_PARKED_TEXT_ARTIST_PAYOUT,
  payout_lines_unmapped: ACCOUNTING_PARKED_TEXT_PAYOUT_UNMAPPED,
  payout_paid_outside_stripe: ACCOUNTING_PARKED_TEXT_PAYOUT_OUTSIDE_STRIPE,
};

/** The status a parked document shows instead of "Needs a person". */
export const ACCOUNTING_PARKED_STATUS: Readonly<Record<AccountingParkReason, string>> = {
  vat_on_delivery: "Waiting for the accountant",
  invoice_cancelled: "Needs a person",
  vat_on_outside_uk_delivery: "Waiting for the accountant",
  buyer_default_treatment: "Ready to release",
  credited_invoice_cancelled: "Needs a person",
  refund_outside_stripe: "Needs a person",
  seller_payout_treatment: "Waiting for the accountant",
  artist_payout_treatment: "Waiting for the accountant",
  payout_lines_unmapped: "Needs a person",
  payout_paid_outside_stripe: "Needs a person",
};

/** Said of every payment in the details: the order the sender keeps. */
export const ACCOUNTING_PAYMENT_ORDER_TEXT = "Sent once each invoice it pays is in Books.";

/** Said of a queued invoice or credit note in the details: it follows its contact. */
export const ACCOUNTING_CONTACT_ORDER_TEXT = "Sent once its contact is in Books.";

/** Said of a queued credit note in the details: it follows its contact and the invoice it credits. */
export const ACCOUNTING_CREDIT_NOTE_ORDER_TEXT =
  "Sent once its contact and the invoice it credits are in Books.";

/**
 * Refunds on a "Pay several" charge that name no invoice or courier quote (or the part above what
 * one was charged): nothing goes to Books until a person assigns them. Listed on the Accounting
 * page under the existing "Assign refund" wording.
 */
export const ACCOUNTING_UNATTRIBUTED_REFUNDS_TITLE = "Refunds not matched to an invoice";
export const ACCOUNTING_UNATTRIBUTED_REFUNDS_ACTION = "Assign refund";
export const ACCOUNTING_UNATTRIBUTED_REFUNDS_TEXT =
  "Nothing goes to Books until the refund is assigned to the invoice or courier quote it was for. Once it is, its credit note follows.";

/** One "Pay several" group holding refunds no invoice or courier quote could take. */
export type AccountingUnattributedRefund = {
  paymentGroupId: string;
  /** What the group holds unassigned, in pence (its running total). */
  amountPence: number;
  /** The buyer account, as staff know it. */
  buyerName: string;
  /** When the group was settled, ISO. */
  settledAt: string | null;
};

/** The details' title over the order note for a document queued and not tried yet. */
export const ACCOUNTING_QUEUED_TITLE = "Not sent yet";

/** The part-funded bank transfers panel. */
export const ACCOUNTING_PART_FUNDED_TITLE = "Bank transfers part received";
export const ACCOUNTING_PART_FUNDED_TEXT =
  "Nothing goes to Books until the whole amount has arrived and been applied.";

/**
 * A row's few words: "Payment · Pay several" for one payment of several invoices, "Delivery
 * · Pay several" (a delivery invoice) for a courier quote paid with them, otherwise "Invoice · Bid". Read from
 * the LAX reference, which says where the document comes from.
 */
export function accountingDocumentLabel(
  documentType: AccountingDocumentType,
  product: AccountingProduct,
  reference: string,
): string {
  const sourceId = /^LAX-[A-Z]+-[A-Z]+-(.+)$/.exec(reference)?.[1] ?? "";
  if (documentType === "payment" && sourceId.startsWith("grp-")) return "Payment · Pay several";
  if (documentType === "invoice" && sourceId.startsWith("dlv-")) {
    return "Delivery · Pay several";
  }
  if (documentType === "credit_note" && sourceId.startsWith("dlv-")) return "Refund · Pay several";
  if (documentType === "credit_note" && sourceId.startsWith("dft-")) {
    return "Credit note · Buyer default";
  }
  if (documentType === "credit_note" && product === "bid") return "Refund · Bid";
  return `${ACCOUNTING_DOCUMENT_TYPE_LABELS[documentType]} · ${ACCOUNTING_PRODUCT_LABELS[product]}`;
}

/** The short "Last problem" line for a locked period, approved copy for the row. */
export const ACCOUNTING_LOCKED_PERIOD_PROBLEM =
  "This falls in a period your accountant has closed.";

/**
 * What staff read about a locked period in the list notice and the try-again dialog: the problem,
 * then the two next steps. Trying again before the period is reopened repeats the same refusal.
 */
export const ACCOUNTING_LOCKED_PERIOD_TEXT =
  "This falls in a period your accountant has closed in Books. Book it on today's date, or ask them to reopen the period before you try again.";

/** The acknowledgement a person ticks before trying a locked-period document again. */
export const ACCOUNTING_LOCKED_PERIOD_ACKNOWLEDGEMENT =
  "I've asked the accountant to reopen the period in Books.";

/** Shown for a refused document that Books returned with no reason. */
export const ACCOUNTING_NO_REASON_TEXT = "Books gave no reason.";

const LOCKED_PERIOD_SUFFIX = "_period_locked";

function codeText(code: string): string {
  if (code.endsWith(LOCKED_PERIOD_SUFFIX)) return ACCOUNTING_LOCKED_PERIOD_PROBLEM;
  const known = CODE_TEXT[code];
  if (known) return known;
  const kind = Object.keys(KIND_NAME).find((k) => code.startsWith(`zoho_books_${k}_`));
  if (kind) return `${KIND_NAME[kind]}. ${KIND_NEXT_STEP[kind] ?? ""}`.trim();
  return "Books refused the document.";
}

/**
 * A stored reason in plain English. Reasons are fixed codes (`zoho_books_…`) or the life cycle's
 * own sentences ("refused 8 times: <code>", "provider total differs: grossPence by 1 pence");
 * each is turned into something staff can act on, and an unknown one is never shown raw.
 */
export function accountingProblemText(reason: string): string {
  const refused = /^refused (\d+) times: (.+)$/.exec(reason);
  if (refused?.[2]) return `Refused ${refused[1]} times. ${codeText(refused[2])}`;
  if (/^no answer after \d+ attempts/.test(reason)) {
    return "Books did not answer, several times. Check Books for this reference before anything else.";
  }
  const total = /^provider total differs: (netPence|vatPence|grossPence) by (-?\d+) pence$/.exec(
    reason,
  );
  if (total?.[1] && total[2]) {
    const field = { netPence: "net", vatPence: "VAT", grossPence: "gross" }[total[1]];
    return `Books worked out a ${field} total ${Math.abs(Number(total[2]))}p different from ours. ${TOTALS_MUST_MATCH}`;
  }
  const differs = /^provider document differs from ours: (.+)$/.exec(reason);
  if (differs?.[1]) {
    return `Books holds a document under this reference that differs from ours. ${codeText(differs[1])}`;
  }
  const many = /^(\d+) documents carry this reference$/.exec(reason);
  if (many) return `${many[1]} documents in Books carry this reference. Keep one, then look again.`;
  return codeText(reason);
}

/** What a person is told about a document whose totals Books worked out differently. */
const TOTALS_MUST_MATCH = "The totals must match before it can be issued.";

/**
 * A totals difference, with Books' own figure: "Books worked out £1,500.01. The totals must match
 * before it can be issued." `booksPence` is Books' figure for the field that differs (ours plus
 * the difference); a net or VAT figure says which it is.
 */
export function accountingTotalsMismatchText(
  field: "netPence" | "vatPence" | "grossPence",
  booksPence: number,
): string {
  const amount = formatMoneyPence(booksPence);
  const figure =
    field === "grossPence" ? amount : `${amount} ${field === "netPence" ? "net" : "VAT"}`;
  return `Books worked out ${figure}. ${TOTALS_MUST_MATCH}`;
}

/** The provider code inside a stored reason, if there is one (for support). */
export function accountingProblemCode(reason: string): string | null {
  const code = /(zoho_books_[a-z0-9_]+|fake_[a-z0-9_]+|accounting_[a-z0-9_]+)/.exec(reason);
  return code?.[1] ?? null;
}
