import type {
  AccountingDocument,
  BidDeliveryRefundFacts,
  BidInvoiceFacts,
  BidPaymentFacts,
  BidPaymentGroupFacts,
  BidPayoutFacts,
  BidRefundsFacts,
  BooksStatusDecision,
  BooksStatusSnapshot,
  BooksSwitchConfig,
  CreditNote,
  DateMove,
  DocumentKind,
  DocumentRecord,
  DocumentTarget,
  IssueOutcome,
  LaxPaymentsInBooks,
  LegalEntity,
  LifecycleCode,
  LookupOutcome,
  Mode,
  ParkReason,
  Product,
  QueueTab,
  Result,
  ShopArtistPayoutFacts,
  ShopDeliveryFacts,
  ShopOrderPaidFacts,
  ShopOriginalSalePaidFacts,
  ShopRefundFacts,
  Source,
  StatusCheckedKind,
  SwitchCode,
  SwitchConfig,
  TargetMode,
  Totals,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";

/** The clock the accounting repositories read. Injected so tests and callers choose the time. */
export interface AccountingClock {
  now(): Date;
}

export type AccountingProvider = Source;

/** A stored document: its life-cycle record (as the domain defines it) beside the document itself. */
export interface StoredAccountingDocument {
  readonly id: string;
  readonly product: Product;
  readonly legalEntity: LegalEntity;
  readonly kind: DocumentKind;
  readonly reference: string;
  readonly sourceEventRef: string;
  /** Exactly as it was made. Send, compare with the books or show it through `asBooked`. */
  readonly document: AccountingDocument;
  /** The day it was made for and the day it is booked on instead, when staff moved it. */
  readonly redated?: DateMove;
  readonly totals: Totals;
  /** Where the document was last sent; null until the first claim. */
  readonly provider: AccountingProvider | null;
  /** The provider and mode the document was created for; null if none could be chosen. Never changes. */
  readonly target: DocumentTarget | null;
  readonly record: DocumentRecord;
  /** The last failure's class, kept after a requeue so history is not lost. */
  readonly lastErrorClass: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type StoredDocumentCode = "bad_stored_document";
export type RegisterCode =
  | "bad_document"
  | "reference_in_use"
  /**
   * A credit note that, with the credit notes already registered for its invoice in the same books
   * (any state but cancelled), would credit more than the invoice charged. Checked under a lock per
   * invoice and target, so concurrent registrations cannot pass it together.
   */
  | "credit_exceeds_invoice"
  /** A credit note whose invoice is not registered (or only cancelled) in the same books. */
  | "credit_without_invoice"
  /**
   * The facts a credit note was built from (`CreditBasis`) are no longer what the books and the
   * stored rows hold under the invoice's credit lock: another credit note was registered or
   * cancelled meanwhile, a refund was added or taken back, or a courier quote's refunded total
   * moved. Tried again with the facts read afresh, so the note is always built from the current
   * total.
   */
  | "credit_prior_changed"
  /** A courier refund's credit notes would credit more than the quote's refunded total. */
  | "credit_exceeds_refunded";
export type TransitionCode =
  | LifecycleCode
  | "not_found"
  | StoredDocumentCode
  /** A release whose deciding rows changed after it decided (see `ReleaseBasis`). */
  | "basis_changed";

/**
 * The stored rows a release of a parked document is decided on: a single Bid payment and its
 * invoice, a "Pay several" group with its payments, invoices and delivery rows, or a Shop order's
 * stored delivery.
 */
export type ReleaseBasis =
  | { readonly kind: "bid_payment"; readonly paymentId: string }
  | { readonly kind: "bid_payment_group"; readonly groupId: string }
  /** A Bid invoice and its frozen lines (a buyer default's credit note is decided on these). */
  | { readonly kind: "bid_invoice"; readonly invoiceId: string }
  | { readonly kind: "shop_order"; readonly orderId: string };

/**
 * Reads a release's deciding rows as one text, before the decision. The move reads them again in
 * its own transaction, holding them `FOR SHARE` once the document is locked, and refuses when the
 * text differs (`basis_changed`): the release is atomic with the rows it was decided on.
 */
export interface IAccountingReleaseBasisReader {
  /** Null when a row it needs is missing. */
  read(basis: ReleaseBasis): Promise<string | null>;
}

export interface RegisterInput {
  /** Built by the domain's constructors; checked again against the domain's rules before it is stored. */
  readonly document: AccountingDocument;
  /** The event or row that caused this document, e.g. a domain event id. */
  readonly sourceEventRef: string;
  /**
   * Store it parked (needs_review, never sent) for this reason instead of queueing it. Only a new
   * document is parked; a replay keeps the state it was first stored in.
   */
  readonly park?: ParkReason;
  /**
   * For a credit note: the facts it was built from, checked again under the invoice's credit lock
   * in the registering transaction. Anything different refuses it (`credit_prior_changed`) and the
   * event is projected again from fresh facts, so two projections that interleave never both
   * credit the same money.
   */
  readonly creditBasis?: CreditBasis;
}

/**
 * What a credit note was built from, as the projection read it. Every kind names the other credit
 * already registered for the invoice in the same books (any state but cancelled, this note aside).
 */
export type CreditBasis =
  /** A buyer default's full credit: what was already credited. */
  | { readonly kind: "invoice_credit"; readonly priorCreditPence: number }
  /**
   * A refund of one Bid payment: the payment's `payment_refund` rows (refunds and the reversals
   * that take them back) counted when the facts were read.
   */
  | { readonly kind: "payment_refunds"; readonly paymentId: string; readonly refundRows: number }
  /**
   * A courier quote's refund ("Pay several"): the quote's refunded running total as read, and what
   * was already credited. Under the lock the total is read again and the notes may never credit
   * more than it (capped at what the quote was charged).
   */
  /**
   * The refunds of one Shop order (flow 21): how many had gone through when the facts were read,
   * and the credit already on the invoice when each new credit note was built. Under the lock the
   * count is read again, and a new note's other credit must be exactly what it was built after.
   */
  | {
      readonly kind: "shop_refunds";
      readonly orderId: string;
      readonly succeededRefunds: number;
      readonly builtAfter: readonly {
        readonly reference: string;
        readonly priorCreditPence: number;
      }[];
    }
  | {
      readonly kind: "delivery_refund";
      readonly groupId: string;
      readonly quoteId: string;
      readonly refundedPence: number;
      readonly priorCreditPence: number;
    };

export interface RegisterOutcome {
  /** False when the reference was already registered with the same document (a replay). */
  readonly created: boolean;
  readonly stored: StoredAccountingDocument;
}

/** Add a document to the queue. Idempotent per reference and target (the switch's current one). */
export interface IAccountingDocumentRegistry {
  register(input: RegisterInput): Promise<Result<RegisterOutcome, RegisterCode>>;
  /**
   * Waits until no credit note for the invoice is being registered in that books (takes and
   * releases the invoice's credit lock). A reversal reads the credit notes only after it, so a
   * registration that read its facts before the reversal is either committed and seen, or checks
   * its basis after the reversal and is refused (`credit_prior_changed`).
   */
  awaitCreditRegistrations(
    product: Product,
    invoiceReference: string,
    target: DocumentTarget | null,
  ): Promise<void>;
}

/**
 * Look a document up by its LAX reference (the product says which legal entity's books). A
 * reference is held once per target, so pass the target (null for the row with none) to read that
 * one; without it the most recently created document for the reference is returned.
 */
export interface IAccountingDocumentLookup {
  findByReference(
    product: Product,
    reference: string,
    target?: DocumentTarget | null,
  ): Promise<Result<StoredAccountingDocument | null, StoredDocumentCode>>;
}

/**
 * The credit notes registered for one invoice in one books (provider and mode; null for none),
 * every state but cancelled, oldest first: what a new credit note for it must be built after.
 */
export interface IAccountingCreditNotes {
  creditNotesFor(
    product: Product,
    invoiceReference: string,
    target: DocumentTarget | null,
  ): Promise<Result<readonly CreditNote[], StoredDocumentCode>>;
}

/**
 * One life-cycle move, named after the domain function it calls. `startSending` is not here: the
 * work queue takes the lease.
 */
export type DocumentTransition =
  | { readonly action: "expire_lease" }
  | {
      readonly action: "complete_sending";
      readonly leaseToken: string;
      readonly outcome: IssueOutcome;
    }
  | { readonly action: "apply_lookup"; readonly outcome: LookupOutcome }
  | { readonly action: "escalate"; readonly reason: string }
  /** A claimed send the sender decided not to make; recorded in the history as an escalation. */
  | { readonly action: "withhold"; readonly leaseToken: string; readonly reason: string }
  /** `requestedBy` is the staff user who asked, kept in the history row; absent for the sender's own retries. */
  | { readonly action: "requeue"; readonly requestedBy?: string }
  /**
   * A parked document whose reason is settled, queued again by the staff user who asked. The
   * caller has checked the stored rows (`resolveParked`); `document` replaces the parked draft
   * (same kind and LAX reference) when it was rebuilt, and is absent when it is unchanged.
   */
  | {
      readonly action: "release";
      readonly requestedBy: string;
      readonly document?: AccountingDocument;
      /**
       * The rows the release was decided on and how they read then. Re-read under lock in the
       * move's transaction; any difference refuses the move (`basis_changed`).
       */
      readonly basis?: { readonly of: ReleaseBasis; readonly read: string };
    }
  /** A queued document that can never be sent as it stands, parked for a person. */
  | { readonly action: "park"; readonly reason: ParkReason }
  /**
   * An issued document that can no longer simply stand, held for a person with the provider's
   * document kept (`hold` in the domain): never requeued, released or cancelled from there.
   */
  | { readonly action: "hold"; readonly reason: string }
  | { readonly action: "cancel" }
  /**
   * A document refused for a locked period, queued again by the staff user who asked, booked on
   * `today`. Refused (`bad_state`) unless `bookTodayMove` offers it as the row reads under lock.
   */
  | { readonly action: "book_today"; readonly requestedBy: string; readonly today: string };

/**
 * Move a document along its life cycle. The pure domain function decides; the new state and its
 * history row are written together or not at all. Anything the domain refuses is returned as its
 * refusal and nothing is written. A lookup after an unknown outcome must ask the provider stored
 * on the document (`StoredAccountingDocument.provider`), never whichever provider the switch names
 * now: the first request went to that one.
 */
export interface IAccountingDocumentTransitions {
  apply(
    documentId: string,
    transition: DocumentTransition,
  ): Promise<Result<StoredAccountingDocument, TransitionCode>>;
}

export interface ClaimRequest {
  readonly provider: AccountingProvider;
  /**
   * The target modes the caller can serve. A pending document aimed at any other mode is left
   * alone, so a sender that can only rehearse never takes a document aimed at a test or the live
   * organisation, whatever the switch says.
   */
  readonly targetModes: readonly TargetMode[];
  /** Chosen by the caller (the domain reads no randomness); only its holder may complete the send. */
  readonly leaseToken: string;
  readonly leaseMs: number;
}

/**
 * Hand out the oldest pending document, locked and leased so two callers never get the same one.
 * A document is handed out only to the provider and mode it was created for (its recorded
 * `target`), and only while that provider is still in that mode: a Books claim in `test_org` or
 * `dry_run` never takes a document aimed at Xero live, and a flip of the switch never re-aims an
 * existing document. A document with no target, or whose provider is now `off`, is not handed out. A document whose lease ran
 * out is not handed out again: it becomes unknown and goes through lookup first. A document is not
 * handed out until what it waits for is issued for the same target (`documentsAwaited`: a
 * payment's invoices, a credit note's invoice, an invoice's or credit note's contact); it waits, and the documents behind
 * it are handed out meanwhile.
 */
export interface IAccountingDocumentWorkQueue {
  claimNext(
    request: ClaimRequest,
  ): Promise<Result<StoredAccountingDocument | null, TransitionCode>>;
  /**
   * Does `leaseToken` still hold the document's lease, with at least `minRemainingMs` of it left?
   * Asked immediately before a provider write: false once the lease was swept (the document went
   * unknown), handed to someone else, or is about to run out.
   */
  holdsLease(documentId: string, leaseToken: string, minRemainingMs: number): Promise<boolean>;
  /**
   * Park, for a person, queued payments (aimed at `provider` in one of `targetModes`) applied to
   * an invoice that was cancelled in the same books: they could never be sent, so they go to
   * Needs a person (`invoice_cancelled`) instead of waiting for ever. Returns how many it parked.
   */
  parkStranded(request: StrandedRequest): Promise<number>;
}

export interface StrandedRequest {
  readonly provider: AccountingProvider;
  readonly targetModes: readonly TargetMode[];
  readonly limit: number;
}

export interface DueWorkRequest {
  readonly provider: AccountingProvider;
  readonly targetModes: readonly TargetMode[];
  /**
   * A failed document whose last error starts with one of these was refused for a passing reason
   * (a rate limit, the day's budget) and is retried; any other failure waits for a person.
   */
  readonly transientErrorPrefixes: readonly string[];
  readonly limit: number;
}

export interface DueWork {
  /**
   * Documents due for their next automatic step, oldest first: `unknown` ones whose first request
   * has settled and whose retry wait has passed (they are looked up), and `failed` ones refused for
   * a passing reason whose wait has passed (they are requeued). The wait grows with the attempts
   * made (`retryDelayMs`); a document that has used every attempt is due at once, for a person.
   */
  readonly documents: readonly StoredAccountingDocument[];
  /** Rows the domain would not read back; left untouched and reported, never acted on. */
  readonly unreadable: readonly string[];
}

/** What the sender does between sends: settle unknown outcomes and retry passing refusals. */
export interface IAccountingDocumentDueWork {
  listDue(request: DueWorkRequest): Promise<DueWork>;
}

/** The Books modes, read from `books_mode` alone: every Books decision reads this, never the Xero mode. */
export interface IAccountingSourceSettingReader {
  read(): Promise<Result<BooksSwitchConfig, SwitchCode>>;
}

export interface SourceSettingChange {
  readonly product: Product;
  /** Only the modes given change. */
  readonly xero?: Mode;
  readonly books?: Mode;
  readonly updatedBy: string;
}

/** Staff change the switch here; the domain's rule (one live source per product) decides. */
export interface IAccountingSourceSettingWriter {
  update(change: SourceSettingChange): Promise<Result<SwitchConfig, SwitchCode | "not_found">>;
}

/** Facts for one flow: ready to project, or a plain reason this event gives the books nothing. */
export type FactsRead<T> =
  | { readonly status: "ready"; readonly facts: T }
  | { readonly status: "skip"; readonly reason: string };

/**
 * Reads what a Bid accounting flow needs from the stored rows (the events carry ids only). Money
 * comes back in whole pence, dates as London calendar days, ids lower case.
 */
/** A payment's refunds as the books read them, and the rows they were read from. */
export type BidPaymentRefundsRead = BidRefundsFacts & {
  /**
   * Every `payment_refund` row of the payment (refunds and the reversals that take them back) when
   * read: the basis its credit notes are checked against when registered. Absent: not checked.
   */
  readonly refundRows?: number;
};

export interface IBidAccountingFactsReader {
  invoiceRaised(invoiceId: string): Promise<FactsRead<BidInvoiceFacts>>;
  paymentCaptured(paymentId: string, capturedAt: Date): Promise<FactsRead<BidPaymentFacts>>;
  /**
   * Every refund that went through on one payment (its own invoice's, or one lot's of a "Pay
   * several" charge), oldest first, with what that payment took. A refund counted and later taken
   * back by a `refund_reversal` row is left out with it; a reversal that names no refund of the
   * payment skips with `refund_reversal_unmatched`.
   */
  paymentRefunded(paymentId: string): Promise<FactsRead<BidPaymentRefundsRead>>;
  /**
   * The refunds of one payment that were taken back (each matched to its `refund_reversal` row as
   * `paymentRefunded` matches them), with the invoice they were for. Skips when none was taken
   * back; `refund_reversal_unmatched` when a reversal matches no refund. Absent where the reversal
   * flow is not wired.
   */
  paymentRefundReversals?(
    paymentId: string,
  ): Promise<
    FactsRead<{ readonly invoiceId: string; readonly reversedRefundIds: readonly string[] }>
  >;
  /**
   * A courier quote of a settled "Pay several" group, with its refunded running total. The credit
   * notes already made for it are not read here (`priorCredits` is empty): the caller adds them
   * from the books it projects into.
   */
  deliveryRefunded(
    groupId: string,
    quoteId: string,
    refundedAt: Date,
  ): Promise<FactsRead<BidDeliveryRefundFacts>>;
  /**
   * The invoice a payment was for, once a buyer default voided it: its stored lines (kept when
   * voided) and the London day it was voided. Skips when the invoice stands (not voided).
   */
  defaultedInvoice(
    paymentId: string,
  ): Promise<FactsRead<{ readonly invoice: BidInvoiceFacts; readonly defaultedOn: string }>>;
  /** `defaultedInvoice`, by the invoice's own id (a parked default credit note is rebuilt from it). */
  voidedInvoice(
    invoiceId: string,
  ): Promise<FactsRead<{ readonly invoice: BidInvoiceFacts; readonly defaultedOn: string }>>;
  /** A settled "Pay several" group: its stored total, members and courier quotes. */
  paymentGroupSettled(groupId: string): Promise<FactsRead<BidPaymentGroupFacts>>;
  /** The "Pay several" group a courier quote was charged in; null when it was not. */
  deliveryGroupOf(quoteId: string): Promise<string | null>;
}

/**
 * Reads what the Shop accounting flow needs from the stored order rows (the event carries ids
 * only): the invoice number, every line's price and VAT as sold, the delivery as charged. Money
 * comes back in whole pence, dates as London calendar days, ids lower case.
 */
export interface IShopAccountingFactsReader {
  orderPaid(orderId: string): Promise<FactsRead<ShopOrderPaidFacts>>;
  /** An original sold directly in the Shop, paid, whose invoice Books issues (flow 22). */
  originalSalePaid(originalSaleId: string): Promise<FactsRead<ShopOriginalSalePaidFacts>>;
  /**
   * A Shop refund that went through, with its paid order and every refund of the order that went
   * through, oldest first (flow 21). Absent where the refund flow is not wired (it then skips).
   */
  refundSettled?(refundId: string): Promise<FactsRead<ShopRefundSettledRead>>;
  /**
   * A Shop refund Stripe reported failed after it succeeded (`reversed_at` set), with its order.
   * Absent where the reversal is not wired (it then skips).
   */
  refundReversed?(
    refundId: string,
  ): Promise<
    FactsRead<{ readonly orderId: string; readonly reversedRefundIds: readonly string[] }>
  >;
}

/**
 * Reads what the payout flows need from the stored rows (their events carry ids only): a Bid seller
 * payout with its lot sales from their seller-terms snapshots, and a Shop artist payout from its
 * ledger row. Money in whole pence, dates as London calendar days, ids lower case.
 */
/** A payout that has stopped taking lines but never had its bill announced to the books. */
export interface PayoutBillGap {
  readonly payoutId: string;
  readonly legalEntityId: string;
  /** The payout row's net, as stored (`"1040.48"`). */
  readonly netAmount: string;
  readonly currency: string;
  readonly status: string;
}

/** A payout that was paid: which of its bills is live, and the one transfer it records, if any. */
export interface PaidPayout {
  readonly payoutId: string;
  readonly billVersion: number;
  readonly stripeTransferId: string | null;
}

export interface IPayoutAccountingFactsReader {
  /**
   * Payouts that stopped taking lines (or, with no recorded freeze, were created) since `since` and
   * since the accounting switch for Bid last changed (whichever is later), that are sending, in transit, failed or blocked (never open, void, paid or
   * reversed), owe something, and have no `payout.bill_due` event yet, oldest first, at most `limit`. They are the ones whose
   * announcement was never written (an exit by a release that did not announce, or a lost event).
   */
  payoutsWithoutBillDue(since: Date, limit: number): Promise<readonly PayoutBillGap[]>;
  /**
   * Which of the payout's bills is the live one: 1, or higher once an earlier bill was cancelled
   * before it was sent. 1 for a payout that is not found.
   */
  billVersionOf(payoutId: string): Promise<number>;
  /**
   * The seller's payouts that were paid (whatever happened to them since), newest first; only
   * `payoutId`'s when given.
   */
  paidPayouts(legalEntityId: string, payoutId?: string): Promise<readonly PaidPayout[]>;
  /**
   * A Bid seller payout. `paid` is set only while the payout is `paid` (with the day it was paid,
   * and whether a Stripe transfer paid it). Skips `payout_not_found`, and `payout_nothing_owed`
   * for a payout whose net is zero or below (never billed).
   */
  bidPayout(payoutId: string): Promise<FactsRead<BidPayoutFacts>>;
  /**
   * The same read for a payout whose figures are final (it has stopped taking lines): also skips
   * `payout_not_final` for one still `scheduled` (open) or `void` (nothing was sent).
   */
  bidPayoutOnceFinal(payoutId: string): Promise<FactsRead<BidPayoutFacts>>;
  /**
   * A Shop artist payout that was paid. Skips `payout_not_found`, `payout_not_paid`,
   * `payout_nothing_owed`, and `lax_own_stock` for a row paying LAX itself (nothing is owed to
   * anyone).
   */
  shopArtistPayout(payoutId: string): Promise<FactsRead<ShopArtistPayoutFacts>>;
}

/** What flow 21 reads for one Shop refund; the books' credit notes are added by the projector. */
export interface ShopRefundSettledRead {
  readonly order: ShopOrderPaidFacts;
  readonly refunds: readonly ShopRefundFacts[];
  readonly refundId: string;
}

/** A paid Shop order's delivery as stored: what a parked delivery invoice is rebuilt from. */
export interface IShopDeliveryReader {
  delivery(orderId: string): Promise<FactsRead<ShopDeliveryFacts>>;
}

/** Who a Shop invoice email may go to: the order's owner now, while they can still be reached. */
export interface ShopInvoiceRecipient {
  readonly email: string;
  readonly name: string | null;
}

/** What the Shop "Your invoice" email says, read from the order's own rows. */
export interface ShopInvoiceEmailFacts {
  readonly orderId: string;
  /** "LAX-S-10482": what the buyer quotes for the order. */
  readonly orderReference: string;
  readonly totalPence: number;
  readonly paidAt: Date;
  /**
   * The order was cancelled before its invoice email went. A refund does not cancel an invoice
   * (it is credited later, by a credit note), so a refunded order's invoice is still emailed.
   */
  readonly cancelled: boolean;
  /** The order is still a guest's (no account owns it): its link is requested, not opened. */
  readonly guest: boolean;
  /**
   * The order's owner as it stands now (a guest, or the LAX account that claimed the order),
   * or null when they cannot be reached: an erased guest, or an account that is disabled, being
   * deleted or merged into another. Never someone the order belonged to before.
   */
  readonly recipient: ShopInvoiceRecipient | null;
  /** Set for an original sold directly in the Shop (it has no order page): the work's title. */
  readonly originalTitle?: string;
}

export interface IShopInvoiceEmailFactsReader {
  forOrder(orderId: string): Promise<ShopInvoiceEmailFacts | null>;
  /**
   * The same email's facts for an original sold directly in the Shop: `orderId` is the sale's,
   * `orderReference` its invoice number, and `originalTitle` the work's. Absent where not wired.
   */
  forOriginalSale?(originalSaleId: string): Promise<ShopInvoiceEmailFacts | null>;
}

export interface AccountingQueueQuery {
  readonly tab: QueueTab;
  /** The companies' books to read; null for every company (never from a staff request). */
  readonly legalEntities: readonly LegalEntity[] | null;
  /** A single document by its exact LAX reference, within the tab and company; null for all. */
  readonly reference?: string | null;
  readonly limit: number;
  readonly offset: number;
}

/** The latest document that reached Books (or was rehearsed) for the company (or both). */
export interface AccountingLastSent {
  readonly at: Date;
  readonly rehearsal: boolean;
}

export interface AccountingQueuePage {
  /** The tab's documents under the filter, oldest change first (Issued: newest first). */
  readonly documents: readonly StoredAccountingDocument[];
  /** Rows the domain would not read back; counted in the totals, never shown as documents. */
  readonly unreadable: readonly string[];
  /** Documents in the chosen tab under the filter. */
  readonly total: number;
  /** Documents in each tab under the filter. */
  readonly counts: Readonly<Record<QueueTab, number>>;
  /** Documents issued to Books today (London), under the company filter. */
  readonly issuedToday: number;
  /** The latest issued document for the company filter, whatever the tab; null when there is none. */
  readonly lastSent: AccountingLastSent | null;
}

/** A bank transfer that has partly arrived; no Books document is made for it. */
export interface PartFundedTransfer {
  /** An invoice's own payment, or a "Pay several" group. */
  readonly source: "payment" | "payment_group";
  readonly id: string;
  /** The paying account's name. */
  readonly buyer: string;
  readonly receivedPence: number;
  readonly totalPence: number;
  /** When the provider last reported money arriving, where it is stored. */
  readonly since: Date | null;
}

/** Bank transfers part received, oldest first, for the Accounting page (read only). */
/** A "Pay several" group's refunds that no invoice or courier quote could take. */
export interface UnattributedRefund {
  readonly paymentGroupId: string;
  /** The group's unattributed running total, in pence. */
  readonly amountPence: number;
  readonly buyer: string;
  readonly settledAt: Date | null;
}

/** Refunds waiting for a person to assign them, oldest group first (the Accounting page). */
export interface IUnattributedRefundsReader {
  list(limit: number): Promise<readonly UnattributedRefund[]>;
}

export interface IPartFundedTransfersReader {
  list(limit: number): Promise<readonly PartFundedTransfer[]>;
}

/**
 * What staff see of the queue (Finance › Accounting): one tab at a time, per company or both.
 * The tabs follow `queueTabFor` in the domain; cancelled documents are in none.
 */
export interface IAccountingDocumentBrowser {
  list(query: AccountingQueueQuery): Promise<AccountingQueuePage>;
  /**
   * One document by id, only if it belongs to one of `legalEntities` (null: any). The company is
   * filtered in the query, before the stored row is parsed, so an id from another company is
   * `null` whether or not its row could be read: no answer tells whether such an id exists.
   */
  findById(
    id: string,
    legalEntities: readonly LegalEntity[] | null,
  ): Promise<Result<StoredAccountingDocument | null, StoredDocumentCode>>;
  /**
   * For each queued (`pending`) document, what it still waits for (`documentsAwaited`) that is not
   * issued for its target, by document id: the LAX reference and that document's state, or null
   * when nothing is registered under it there. Documents waiting for nothing are left out.
   */
  awaitedOf(
    documents: readonly StoredAccountingDocument[],
  ): Promise<ReadonlyMap<string, readonly AwaitedDocument[]>>;
}

/** A document another one waits for, and where it is. */
export interface AwaitedDocument {
  readonly reference: string;
  /** Its state for the waiting document's target; null when it is not registered there. */
  readonly state: DocumentRecord["status"] | null;
}

export interface QueueAge {
  readonly count: number;
  /** When the longest-waiting one last changed; null when there are none. */
  readonly oldestSince: Date | null;
}

/** The payments of one company waiting for their invoice. */
export interface WaitingPayments extends QueueAge {
  readonly legalEntity: LegalEntity;
}

export interface AccountingAttention {
  /** Documents a person must look at (the Needs a person tab). */
  readonly needsPerson: QueueAge;
  /**
   * Documents queued for Books, claimable and not yet claimed (`pending`, nothing awaited), by
   * target mode the sender serves. One waiting for another document is not the sender's to take.
   */
  readonly pending: QueueAge;
}

/** What the accounting watch checks: how long work has been waiting for a person or the sender. */
export interface IAccountingAttentionReader {
  read(pendingModes: readonly TargetMode[]): Promise<AccountingAttention>;
  /**
   * Bid invoices queued for Books in one of `modes` before `queuedBefore` that are still not
   * issued with LAX's copy stored (cancelled ones aside): the buyer sees "taking longer than usual".
   * `oldestSince` is when the oldest was queued.
   */
  delayedBidInvoices(modes: readonly TargetMode[], queuedBefore: Date): Promise<QueueAge>;
  /**
   * Payments queued for Books in one of `modes` since before `queuedBefore` that still wait for
   * an invoice (`documentsAwaited`): nobody sends them until that invoice is in Books. One entry
   * per company with any (Bid's payments are London Auction Xchange's, Shop's London Art
   * Exchange's), oldest-first within it: `oldestSince` is when the oldest was queued.
   */
  waitingPayments(
    modes: readonly TargetMode[],
    queuedBefore: Date,
  ): Promise<readonly WaitingPayments[]>;
  /**
   * Shop outside-UK delivery invoices in one of `modes`, issued before `issuedBefore`, whose order
   * payment's rest has not been applied to them yet (no `apply_remainder`): the buyer's credit is
   * still unapplied in Books. `oldestSince` is when the oldest was issued.
   */
  unsettledRemainders(modes: readonly TargetMode[], issuedBefore: Date): Promise<QueueAge>;
  /**
   * Credit notes for a refund issued before `issuedBefore` whose money is still not refunded in
   * the books (no `refund_credit_note` in their history).
   */
  unrefundedCreditNotes(modes: readonly TargetMode[], issuedBefore: Date): Promise<QueueAge>;
  /**
   * Refund reversals (`payment.refund_reversed`, `payment_group.refund_reversed`,
   * `shop.refund.reversed`) whose accounting delivery is still waiting for a credit note to settle
   * (`credit_in_flight`: being sent, or its outcome unknown) and was queued before `queuedBefore`.
   * Such a delivery waits without using up attempts, so it is never dead-lettered: this is how it
   * is found. Oldest first, at most `limit`.
   */
  stuckRefundReversals(queuedBefore: Date, limit: number): Promise<readonly StuckRefundReversal[]>;
}

/** A refund reversal's accounting delivery waiting for its credit note to settle. */
export interface StuckRefundReversal {
  readonly deliveryId: number;
  readonly eventId: number;
  readonly eventType: string;
  /** When the delivery was queued: the reversal has waited since then. */
  readonly waitingSince: Date;
  /** The delivery's last (redacted) error, naming the credit note waited on. */
  readonly lastError: string | null;
}

/** LAX's stored copy of the PDF for an issued document. */
export interface AccountingDocumentCopy {
  readonly documentId: string;
  readonly storageKey: string;
  readonly byteSize: number;
  readonly sha256: string;
  /** Made by a dry run, not the provider: never emailed, never shown to a buyer as Books'. */
  readonly rehearsal: boolean;
  readonly storedAt: Date;
}

/** Issued documents without a stored copy; a row that cannot be read is named, not fatal. */
export interface UncopiedDocuments {
  readonly documents: readonly StoredAccountingDocument[];
  /** Ids of rows that did not read back as a document; the others are still listed. */
  readonly unreadable: readonly string[];
}

/** The products whose invoices are emailed with LAX's stored copy. */
export type InvoiceEmailProduct = "bid" | "shop";

/** An issued Bid or Shop invoice whose stored copy is ready to email (never a rehearsal). */
export interface InvoiceEmailDue {
  readonly documentId: string;
  /** Which product's invoice: each has its own facts, email and recipient rule. */
  readonly product: InvoiceEmailProduct;
  /**
   * What the document was made from (its LAX reference's source id): the Bid invoice, or the Shop
   * order.
   */
  readonly invoiceId: string;
  /** The provider's invoice number. */
  readonly number: string;
  /** The invoice's gross as stored (what the attached PDF totals), in pence. */
  readonly grossPence: number;
  readonly storageKey: string;
}

/**
 * Why an invoice's email was settled without sending it; each is final.
 * - `invoice_missing`: the Bid invoice or Shop order the document names no longer exists.
 * - `invoice_cancelled`: the invoice was cancelled before its email went.
 * - `no_recipient`: no current payer and no billing inbox to send it to.
 * - `unreadable_document`: the row does not read back as a numbered Bid or Shop invoice.
 */
export type InvoiceEmailSkipReason =
  | "invoice_missing"
  | "invoice_cancelled"
  | "no_recipient"
  | "unreadable_document"
  /** A Shop invoice that is not an order's own (a released outside-UK delivery): not emailed here. */
  | "not_order_invoice";

/** The copies whose email is due, and the due rows that could not be read (settled as skipped). */
export interface InvoiceEmailDueList {
  readonly due: readonly InvoiceEmailDue[];
  /** Document ids listed as due whose row does not read back as a numbered Bid or Shop invoice. */
  readonly unreadable: readonly string[];
}

/** What a failed PDF fetch left behind: how many failures so far and when the next may be made. */
export interface CopyFailure {
  readonly attempts: number;
  readonly nextAttemptAt: Date;
  /** True when this failure reached the cap: no further fetch will be made. */
  readonly gaveUp: boolean;
}

export interface GivenUpCopy {
  readonly documentId: string;
  readonly attempts: number;
  readonly gaveUpAt: Date;
  readonly lastReason: string;
}

/**
 * The worker's side of the stored copies: which issued invoices have none yet, recording one,
 * and the "Your invoice" email settled once per copy (queued, or skipped for good).
 */
export interface IAccountingDocumentCopies {
  /** Issued Bid and Shop invoices aimed at one of `modes` that have no stored copy yet, newest first. */
  listUncopied(modes: readonly TargetMode[], limit: number): Promise<UncopiedDocuments>;
  /**
   * Records a copy; false when the document already has one (another worker was first).
   */
  record(copy: AccountingDocumentCopy): Promise<boolean>;
  /**
   * Notes that fetching the document's PDF failed (`reason` is a code, never the provider's
   * text). The document is not listed by `listUncopied` again before the back-off has passed
   * (`copyRetryDelayMs`), and not at all once the cap is reached (`copyRetryExhausted`).
   */
  recordFailure(documentId: string, reason: string, at: Date): Promise<CopyFailure>;
  /** Documents whose PDF LAX gave up fetching (cap reached), oldest give-up first. */
  listGivenUp(modes: readonly TargetMode[], limit: number): Promise<readonly GivenUpCopy[]>;
  /**
   * Copies of Bid and Shop invoices Books issued live whose email is not settled yet, oldest first; never
   * a rehearsal, never a test organisation's invoice. Only `products`' invoices are listed (all of
   * them when omitted), so a product the caller cannot email now never fills another's batch.
   */
  listEmailDue(
    limit: number,
    products?: readonly InvoiceEmailProduct[],
  ): Promise<InvoiceEmailDueList>;
  /** Notes the email as queued; false when it was already settled (the note is made once). */
  markEmailQueued(documentId: string, outboxId: string, at: Date): Promise<boolean>;
  /**
   * Settles the email as never to be sent, so the copy leaves the due list; false when it was
   * already settled.
   */
  markEmailSkipped(documentId: string, reason: InvoiceEmailSkipReason, at: Date): Promise<boolean>;
}

/** An issued invoice paid from an earlier payment's unapplied rest, and that payment. */
export interface RemainderDue {
  readonly invoice: StoredAccountingDocument;
  readonly payment: StoredAccountingDocument;
}

export interface RemainderDueList {
  readonly due: readonly RemainderDue[];
  /** Ids of invoices whose pair could not be read; the others are still listed. */
  readonly unreadable: readonly string[];
}

/** How applying a remainder ended, as recorded in the invoice's history (`apply_remainder`). */
export interface RemainderRecord {
  readonly outcome: "applied" | "already_applied" | "rejected";
  readonly paymentReference: string;
  readonly amountPence: number;
  /** A dry run's rehearsal: nothing was applied in any books. */
  readonly rehearsal: boolean;
  /** Why it was refused (an adapter code); only for `rejected`. */
  readonly reason?: string;
}

/**
 * The follow-up step after a Shop outside-UK delivery invoice is issued: the order payment's
 * unapplied rest is applied to it, once. Settled in the invoice's history (`apply_remainder`),
 * which is append-only, so a settled invoice never comes back.
 */
export interface IAccountingRemainders {
  /**
   * Issued Shop outside-UK delivery invoices aimed at one of `modes` with no `apply_remainder` in
   * their history, oldest first, each with the order's payment, issued in the same books. One
   * whose payment is not issued there yet is not listed (it is applied once both are).
   */
  listDue(modes: readonly TargetMode[], limit: number): Promise<RemainderDueList>;
  /**
   * Runs `step` while holding the invoice (no other worker can run it for the same invoice), and
   * records what it returns in the invoice's history in the same transaction. Nothing is recorded
   * when `step` returns null (try again next run). False when another worker holds the invoice
   * now, or it was settled already; the step is then not run.
   */
  settleExclusively(
    invoiceDocumentId: string,
    step: () => Promise<RemainderRecord | null>,
  ): Promise<boolean>;
}

/** An issued credit note that gives money back, still to be refunded in the books. */
export interface CreditNoteRefundDue {
  readonly creditNote: StoredAccountingDocument;
}

export interface CreditNoteRefundDueList {
  readonly due: readonly CreditNoteRefundDue[];
  /** Ids of credit notes that could not be read; the others are still listed. */
  readonly unreadable: readonly string[];
}

/** How refunding a credit note ended, as recorded in its history (`refund_credit_note`). */
export interface CreditNoteRefundRecord {
  readonly outcome: "refunded" | "already_refunded" | "rejected";
  readonly amountPence: number;
  readonly account: "stripe_clearing" | "bank";
  /** A dry run's rehearsal: nothing was refunded in any books. */
  readonly rehearsal: boolean;
  /** Why it was refused (an adapter or domain code); only for `rejected`. */
  readonly reason?: string;
}

/**
 * How one clearing-refund step ended: `settled` (its outcome recorded), `skipped` (held by another
 * worker, settled already, or no answer to record), or `refund_reversed` (the refund it credits was
 * taken back: the credit note is held for a person, never refunded from clearing).
 */
export type CreditNoteRefundSettle = "settled" | "skipped" | "refund_reversed";

/**
 * The follow-up step after a credit note for a refund is issued: its gross is refunded from the
 * Stripe clearing account, once. Settled in the credit note's history (`refund_credit_note`),
 * which is append-only, so a settled credit note never comes back.
 */
export interface IAccountingCreditNoteRefunds {
  /**
   * Issued credit notes aimed at one of `modes` that give money back (`payload.refund`) with no
   * `refund_credit_note` in their history, least recently touched first.
   */
  listDue(modes: readonly TargetMode[], limit: number): Promise<CreditNoteRefundDueList>;
  /**
   * Runs `step` while holding the credit note (no other worker can run it for the same one), and
   * records what it returns in its history in the same transaction. Nothing is recorded when
   * `step` returns null (try again next run). `skipped` when another worker holds it now, or it was
   * settled already; the step is then not run. Before the step, the refund itself is read again
   * under the lock: one taken back since (a `refund_reversal` of a payment refund, a courier total
   * lowered below the note) holds the credit note (`accounting_refund_reversed_after_credit`) and
   * answers `refund_reversed`; the step is then not run.
   */
  settleExclusively(
    creditNoteDocumentId: string,
    step: () => Promise<CreditNoteRefundRecord | null>,
  ): Promise<CreditNoteRefundSettle>;
}

/** What the "Your invoice" email says, read from the invoice's own rows. */
export interface BidInvoiceEmailFacts {
  readonly invoiceId: string;
  readonly lotId: string;
  readonly lotTitle: string;
  readonly totalPence: number;
  /** When the invoice's payment was captured, or null while it is owed. */
  readonly paidAt: Date | null;
  readonly dueAt: Date;
  readonly cancelled: boolean;
  /**
   * Who pays it, when they may still be told: the account holder for a personal purchase, or for
   * an organisation the member the latest payment names while they are still an active member
   * with a payer role (owner, admin or finance; the same rule as the download routes). A former
   * member, or one whose role no longer pays, is null.
   */
  readonly payer: { readonly userId: string; readonly email: string; readonly name: string } | null;
  /** The billing email the buyer account's finance team set, when there is one. */
  readonly billingEmail: string | null;
  readonly buyerLegalEntityId: string;
}

export interface IBidInvoiceEmailFactsReader {
  forInvoice(invoiceId: string): Promise<BidInvoiceEmailFacts | null>;
}

/** One Books document for a Bid invoice, as the buyer's invoice card reads it. */
export interface BidInvoiceBooksDocument {
  readonly documentId: string;
  /** Its LAX reference (a credit note's says whether it is a refund's or a buyer default's). */
  readonly reference: string;
  readonly targetMode: TargetMode;
  readonly record: DocumentRecord;
  readonly grossPence: number;
  /**
   * When the document was issued: the `occurred_at` of its transition to `issued` in the event
   * log (never the row's `updated_at`, which later writes move). Null when not issued (a document
   * held for a person with Books' document kept keeps it).
   */
  readonly issuedAt: Date | null;
  readonly copy: { readonly storageKey: string; readonly rehearsal: boolean } | null;
}

/** A Bid invoice and the Books documents made for it, for the buyer's invoice card. */
export interface BidInvoiceBooksState {
  readonly invoice: {
    readonly id: string;
    readonly raisedAt: Date;
    readonly voidedAt: Date | null;
    readonly totalPence: number;
    /** The lot it was raised for (absent from a reader that predates it). */
    readonly lotId?: string;
  };
  /** The invoice document per target mode (at most one each). */
  readonly invoices: readonly BidInvoiceBooksDocument[];
  /** The credit notes for the invoice, every target mode, oldest first (not cancelled). */
  readonly creditNotes: readonly BidInvoiceBooksDocument[];
  /**
   * How the invoice was paid: a "Pay several" charge by its checkout's rail, otherwise by the rail
   * of its checkout sessions when they all name the same one. Null when not paid or not known.
   */
  readonly paidWith: "card" | "bank_transfer" | null;
}

/** Reads one Bid invoice's Books documents and their stored copies (the Bid API, read only). */
export interface IBidInvoiceBooksReader {
  read(invoiceId: string): Promise<Result<BidInvoiceBooksState | null, StoredDocumentCode>>;
}

/** An issued document due a status read, with what was last recorded of it. */
export interface BooksStatusDue {
  readonly stored: StoredAccountingDocument;
  /** Null until the first read. */
  readonly previous: BooksStatusSnapshot | null;
  /** When it was last read from the provider; null until the first read. */
  readonly checkedAt: Date | null;
}

export interface BooksStatusDueList {
  readonly documents: readonly BooksStatusDue[];
  /** Rows the domain would not read back; logged and skipped. */
  readonly unreadable: readonly string[];
}

export type BooksStatusRunOutcome = "completed" | "budget_spent" | "rehearsal" | "failed";

export interface BooksStatusRunCounts {
  readonly checked: number;
  readonly changed: number;
  readonly tasks: number;
}

/**
 * The nightly Books status check's record (migration 0387), the worker's only. It reads which
 * issued documents are due, records what Books said and what changed, and keeps one row per run.
 * Nothing here writes to a document, an invoice, a payment or a lot.
 */
export interface IAccountingBooksStatusStore {
  /**
   * Issued Books documents of the checked kinds in these modes: those a notice asked about first,
   * then never read, then read longest ago, skipping those read since `readSince`.
   *
   * `legalEntity` narrows the list to one Books account, so a caller can give each account its own
   * page and cap instead of letting a backlog in one fill a shared page (the nightly check does).
   */
  listDue(
    modes: readonly TargetMode[],
    readSince: Date,
    limit: number,
    legalEntity?: LegalEntity,
  ): Promise<BooksStatusDueList>;
  /** One document, when it is an issued Books document of a checked kind. */
  findDue(documentId: string): Promise<BooksStatusDue | null>;
  /**
   * LAX's own payments in the invoice's books: which of these provider payment ids belong to a LAX
   * payment document (in any state), and the LAX payment documents applied to the invoice (their
   * references while they hold no provider id, and whether any is not settled yet).
   */
  laxPaymentsFor(
    invoice: {
      readonly legalEntity: LegalEntity;
      readonly target: DocumentTarget;
      readonly reference: string;
    },
    providerIds: readonly string[],
  ): Promise<LaxPaymentsInBooks>;
  /**
   * In the caller's transaction, waits for any other record of this document to finish and returns
   * what is recorded of it now: the check decides from this, inside the same transaction.
   */
  lockForRecord(tx: Database, documentId: string): Promise<BooksStatusSnapshot | null>;
  /**
   * Records a read in the caller's transaction (after `lockForRecord`): the snapshot, and each
   * change (a payment recorded by hand is held once per document and Books id). A recheck asked
   * for before `readFrom` (when the read began) is cleared; one asked for later stays.
   */
  record(
    tx: Database,
    documentId: string,
    decision: BooksStatusDecision,
    observedAt: Date,
    readFrom: Date,
  ): Promise<void>;
  /**
   * A Books notice named this Books id: mark the issued Books documents (in these modes) of that
   * kind holding it in those books to be read first (one, as Books ids are unique in an organisation; at most `limit`).
   * Returns their ids; none when LAX holds no such document.
   */
  requestRecheck(
    modes: readonly TargetMode[],
    legalEntity: LegalEntity,
    kind: StatusCheckedKind,
    providerId: string,
    at: Date,
    limit: number,
  ): Promise<readonly string[]>;
  startRun(at: Date): Promise<string>;
  finishRun(
    runId: string,
    outcome: BooksStatusRunOutcome,
    counts: BooksStatusRunCounts,
    at: Date,
  ): Promise<void>;
  /** When the last run finished (any outcome but failed), or null if none ever did. */
  lastFinishedRunAt(): Promise<Date | null>;
  /** When the first run ever started, or null if none ever did: a time no restart moves. */
  firstStartedRunAt(): Promise<Date | null>;
}
