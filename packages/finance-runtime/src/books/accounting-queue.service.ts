import {
  BID_DEFAULT_ACCOUNTING_TREATMENT,
  type BidDefaultTreatment,
  type CreditNote,
  DELIVERY_BOOKING,
  type DocumentRecord,
  type LineBooking,
  type Projection,
  SHOP_OUTSIDE_UK_DELIVERY_BOOKING,
  asBooked,
  bidBuyerDefaultPolicy,
  bidDeliveryRefundedPolicy,
  bidPaymentGroupSettledPolicy,
  bookTodayMove,
  canTryAgain,
  creditVatRuleOf,
  isLockedPeriodReason,
  laxReference,
  parkReasonOf,
  parseLaxReference,
  projectBidPaymentCaptured,
  rebuildShopOutsideUkDelivery,
  resolveParked,
} from "@auction/accounting-domain";
import { LONDON_TIME_ZONE, dayKey } from "@auction/datetime";
import type {
  AwaitedDocument,
  IAccountingCreditNotes,
  IAccountingDocumentBrowser,
  IAccountingDocumentLookup,
  IAccountingDocumentTransitions,
  IAccountingReleaseBasisReader,
  IBidAccountingFactsReader,
  IPartFundedTransfersReader,
  IShopDeliveryReader,
  IUnattributedRefundsReader,
  PartFundedTransfer,
  ReleaseBasis,
  StoredAccountingDocument,
} from "@auction/persistence/interfaces";
import {
  ACCOUNTING_BOOK_TODAY_DATE_CHANGED_TEXT,
  ACCOUNTING_ORGANISATIONS,
  ACCOUNTING_RELEASE_CHANGED_TEXT,
  ACCOUNTING_RELEASE_INVOICE_CANCELLED_TEXT,
  ACCOUNTING_RELEASE_UNRESOLVED_TEXT,
  type AccountingBookTodayResult,
  type AccountingPartFundedTransfer,
  type AccountingQueuePage,
  type AccountingQueueRow,
  type AccountingReleaseResult,
  type AccountingTryAgainResult,
  type AccountingUnattributedRefund,
  accountingDocumentLabel,
  accountingProblemCode,
  accountingProblemText,
  accountingTotalsMismatchText,
} from "@auction/types";
import type {
  AccountingBookTodayRequest,
  AccountingBookTodayResponse,
  AccountingQueueRequest,
  AccountingReleaseRequest,
  AccountingReleaseResponse,
  AccountingTryAgainRequest,
  AccountingTryAgainResponse,
  BooksDocumentLink,
  IAccountingAuditTrail,
  IAccountingQueueService,
} from "../interfaces/accounting-queue.js";
import {
  type ILegalEntityAccessPolicy,
  type StaffSurface,
  mayAccess,
} from "./legal-entity-access.policy.js";

export type AccountingQueueDeps = {
  /** Which companies a surface may see; the service applies it to every read and action. */
  access: ILegalEntityAccessPolicy;
  /** The staff app this instance serves, fixed by the host that builds it, never by a request. */
  surface: StaffSurface;
  browser: IAccountingDocumentBrowser;
  /** Bank transfers part received (Bid): listed for reconciliation, never booked. */
  partFunded: IPartFundedTransfersReader;
  transitions: IAccountingDocumentTransitions;
  audit: IAccountingAuditTrail;
  booksLink: BooksDocumentLink;
  /** The stored Bid rows a parked document is rebuilt from when staff release it. */
  facts: IBidAccountingFactsReader;
  /** Reads the invoices a released payment is applied to. */
  lookup: IAccountingDocumentLookup;
  /**
   * The rows a release is decided on, read before deciding; the move re-reads them under lock and
   * refuses if they changed, so a release is atomic with what it was decided on.
   */
  releaseBasis: IAccountingReleaseBasisReader;
  /** How delivery is booked; `DELIVERY_BOOKING` unless a test says otherwise. */
  deliveryBooking?: LineBooking | null;
  /**
   * A paid Shop order's stored delivery, a parked outside-UK delivery invoice is rebuilt from.
   * Without it a Shop document is never released (refused as not rebuilt).
   */
  shopDelivery?: IShopDeliveryReader;
  /** How Shop delivery outside the UK is booked; `SHOP_OUTSIDE_UK_DELIVERY_BOOKING` unless a test says otherwise. */
  shopOutsideUkBooking?: LineBooking | null;
  /** "Pay several" refunds no invoice or courier quote could take, listed for a person to assign. */
  unattributedRefunds?: IUnattributedRefundsReader;
  /**
   * The credit notes registered for an invoice in one books: a parked credit note is rebuilt after
   * the ones made before it. Without it no credit note is released (refused as not rebuilt).
   */
  creditNotes?: IAccountingCreditNotes;
  /** How a defaulted invoice is booked; `BID_DEFAULT_ACCOUNTING_TREATMENT` unless a test says otherwise. */
  defaultTreatment?: BidDefaultTreatment | null;
  /** Today in London, "YYYY-MM-DD": the day "Book on today's date" books on. */
  today?: () => string;
};

/** The reason a person reads: why it is waiting for them, or what the provider refused. */
function reasonOf(record: DocumentRecord, lastErrorClass: string | null): string | null {
  if (record.status === "failed" || record.status === "needs_review") return record.reason;
  if (record.status === "pending" || record.status === "unknown") return lastErrorClass;
  return null;
}

/**
 * What staff are told. A totals difference names Books' own figure (ours plus the difference),
 * so the person can see what Books holds without opening it.
 */
function problemText(document: StoredAccountingDocument, reason: string | null): string | null {
  const { record } = document;
  if (record.status === "needs_review" && record.lookup === "clear" && record.mismatch) {
    const { field, differencePence } = record.mismatch;
    return accountingTotalsMismatchText(field, document.totals[field] + differencePence);
  }
  return reason === null ? null : accountingProblemText(reason);
}

function issuedOf(record: DocumentRecord): { number: string; providerId: string } | null {
  if (record.status === "issued") return record.issued;
  if (record.status === "needs_review" && record.lookup === "clear") return record.issued;
  return null;
}

function isOrganisation(value: string): value is AccountingQueueRow["organisation"] {
  return (ACCOUNTING_ORGANISATIONS as readonly string[]).includes(value);
}

const ALREADY_QUEUED = new Set<DocumentRecord["status"]>(["pending", "sending"]);

/** Why a payout's bill or payment is parked: never released from this page (see `release`). */
const PAYOUT_PARK_REASONS = new Set<string>([
  "seller_payout_treatment",
  "artist_payout_treatment",
  "payout_lines_unmapped",
  "payout_paid_outside_stripe",
]);

/** How many part-funded transfers the page lists at most. */
const PART_FUNDED_LIMIT = 50;
/** How many groups with unassigned refunds the page lists at most. */
const UNATTRIBUTED_LIMIT = 50;

/** The LAX reference a part-funded transfer's payment will carry once it is booked. */
function transferReference(transfer: PartFundedTransfer): string {
  const sourceId = transfer.source === "payment_group" ? `grp-${transfer.id}` : transfer.id;
  const reference = laxReference("bid", "payment", sourceId);
  return reference.ok ? reference.value : transfer.id;
}

function toTransfer(transfer: PartFundedTransfer): AccountingPartFundedTransfer {
  return {
    reference: transferReference(transfer),
    paySeveral: transfer.source === "payment_group",
    buyer: transfer.buyer,
    receivedPence: transfer.receivedPence,
    totalPence: transfer.totalPence,
    since: transfer.since ? transfer.since.toISOString() : null,
  };
}

/**
 * Finance › Accounting. Reads the queue tab by tab for the companies its surface may see, and puts
 * a refused document back in the queue when a person asks: the same document, under the same LAX
 * reference (booked on today's date, when it was refused for a locked period and they ask that). Whether it may be tried again is the life cycle's own rule (`canTryAgain`), so the page
 * and the request can never disagree; a second request for a document already queued changes
 * nothing.
 *
 * The surface fixes the company (`ILegalEntityAccessPolicy`). A document of another company is
 * answered as not found, never as forbidden, so its id is not confirmed to exist.
 */
export class AccountingQueueService implements IAccountingQueueService {
  constructor(private readonly deps: AccountingQueueDeps) {}

  /** The companies this service's surface may see. */
  private entities() {
    return this.deps.access.entitiesFor(this.deps.surface);
  }

  /** The document, or null when it does not exist or belongs to a company the surface may not see. */
  private visible(document: StoredAccountingDocument | null): StoredAccountingDocument | null {
    return document && mayAccess(this.deps.access, this.deps.surface, document.legalEntity)
      ? document
      : null;
  }

  private today(): string {
    return this.deps.today ? this.deps.today() : dayKey(new Date(), LONDON_TIME_ZONE);
  }

  async list(request: AccountingQueueRequest): Promise<AccountingQueuePage> {
    const entities = this.entities();
    const page = await this.deps.browser.list({
      tab: request.tab,
      legalEntities: entities,
      reference: request.reference,
      limit: request.limit,
      offset: request.offset,
    });
    // Bid takes bank transfers; they belong to London Auction Xchange's books.
    const bid = entities.includes("london_auction_xchange");
    const transfers = bid ? await this.deps.partFunded.list(PART_FUNDED_LIMIT) : [];
    const unattributed =
      bid && this.deps.unattributedRefunds
        ? await this.deps.unattributedRefunds.list(UNATTRIBUTED_LIMIT)
        : [];
    // What each queued document still waits for, so a waiting payment says which invoice it is.
    const awaited = await this.deps.browser.awaitedOf(page.documents);
    const today = this.today();
    return {
      tab: request.tab,
      reference: request.reference,
      rows: page.documents.map((document) =>
        this.toRow(document, request.canAct, awaited.get(document.id) ?? [], today),
      ),
      total: page.total,
      counts: { ...page.counts },
      issuedToday: page.issuedToday,
      lastSent: page.lastSent
        ? { at: page.lastSent.at.toISOString(), rehearsal: page.lastSent.rehearsal }
        : null,
      limit: request.limit,
      offset: request.offset,
      unreadable: page.unreadable.length,
      canAct: request.canAct,
      partFundedTransfers: transfers.map(toTransfer),
      unattributedRefunds: unattributed.map(
        (u): AccountingUnattributedRefund => ({
          paymentGroupId: u.paymentGroupId,
          amountPence: u.amountPence,
          buyerName: u.buyer,
          settledAt: u.settledAt ? u.settledAt.toISOString() : null,
        }),
      ),
    };
  }

  async tryAgain(request: AccountingTryAgainRequest): Promise<AccountingTryAgainResponse> {
    const found = await this.deps.browser.findById(request.documentId, this.entities());
    if (!found.ok) {
      return { ok: false, refusal: "unreadable", message: "This document could not be read." };
    }
    const document = this.visible(found.value);
    if (!document) {
      return { ok: false, refusal: "not_found", message: "There is no such document." };
    }
    if (ALREADY_QUEUED.has(document.record.status)) return this.alreadyQueued(document);
    if (!canTryAgain(document.record)) return notAllowed();

    const moved = await this.deps.transitions.apply(document.id, {
      action: "requeue",
      requestedBy: request.actorUserId,
    });
    if (!moved.ok) {
      // Someone else moved it first: if it is queued now, the request is already met.
      const now = await this.deps.browser.findById(document.id, this.entities());
      if (now.ok && now.value && ALREADY_QUEUED.has(now.value.record.status)) {
        return this.alreadyQueued(now.value);
      }
      return notAllowed();
    }
    await this.deps.audit.retryRequested({
      documentId: document.id,
      actorUserId: request.actorUserId,
      payload: {
        reference: document.reference,
        documentType: document.kind,
        product: document.product,
        organisation: document.legalEntity,
        fromState: document.record.status,
        reason: accountingProblemCode(reasonOf(document.record, document.lastErrorClass) ?? ""),
      },
    });
    return { ok: true, value: result(moved.value, "requeued") };
  }

  /**
   * Queue a document refused for a locked period again, booked on today's date: the same document
   * under the same LAX reference. The day must still be the one the person confirmed; whether the
   * move is offered is the domain's rule (`bookTodayMove`), checked again under the row lock. A
   * second request for a document already queued changes nothing.
   */
  async bookToday(request: AccountingBookTodayRequest): Promise<AccountingBookTodayResponse> {
    const found = await this.deps.browser.findById(request.documentId, this.entities());
    if (!found.ok) {
      return { ok: false, refusal: "unreadable", message: "This document could not be read." };
    }
    const document = this.visible(found.value);
    if (!document) {
      return { ok: false, refusal: "not_found", message: "There is no such document." };
    }
    if (ALREADY_QUEUED.has(document.record.status)) return booked(document, "already_queued");
    const today = this.today();
    const move = bookTodayMove(document.record, asBooked(document), today);
    if (!move) return notBookable();
    if (request.date !== today) {
      return {
        ok: false,
        refusal: "not_allowed",
        message: ACCOUNTING_BOOK_TODAY_DATE_CHANGED_TEXT,
      };
    }
    const moved = await this.deps.transitions.apply(document.id, {
      action: "book_today",
      requestedBy: request.actorUserId,
      today,
    });
    if (!moved.ok) {
      // Someone else moved it first: if it is queued now, the request is already met.
      const now = await this.deps.browser.findById(document.id, this.entities());
      if (now.ok && now.value && ALREADY_QUEUED.has(now.value.record.status)) {
        return booked(now.value, "already_queued");
      }
      return notBookable();
    }
    await this.deps.audit.bookTodayRequested({
      documentId: document.id,
      actorUserId: request.actorUserId,
      payload: {
        reference: document.reference,
        documentType: document.kind,
        product: document.product,
        organisation: document.legalEntity,
        fromState: document.record.status,
        reason: accountingProblemCode(reasonOf(document.record, document.lastErrorClass) ?? ""),
        previousDate: move.from,
        bookedOn: move.to,
      },
    });
    return booked(moved.value, "requeued");
  }

  /**
   * Release a parked document whose reason is settled: rebuild it from the stored Bid rows with the
   * policy that parked it, as it stands now (`resolveParked`), and queue it under the same LAX
   * reference only if that projection no longer parks it. A delivery invoice's draft is replaced
   * by the rebuilt invoice; anything else must come out exactly as stored. A payment is not
   * released while an invoice it pays was cancelled in Accounting (it could never be sent).
   */
  async release(request: AccountingReleaseRequest): Promise<AccountingReleaseResponse> {
    const found = await this.deps.browser.findById(request.documentId, this.entities());
    if (!found.ok) {
      return { ok: false, refusal: "unreadable", message: "This document could not be read." };
    }
    const document = this.visible(found.value);
    if (!document) {
      return { ok: false, refusal: "not_found", message: "There is no such document." };
    }
    if (ALREADY_QUEUED.has(document.record.status)) {
      return { ok: true, value: released(document, "already_queued", false) };
    }
    const { record } = document;
    const reason = record.status === "needs_review" ? parkReasonOf(record.reason) : null;
    if (reason === null) return notParked();
    // Naming the account a refund settled outside Stripe went back from is not built: such a
    // credit note is never released (the database refuses it too, 0388).
    if (reason === "refund_outside_stripe") {
      return unresolved(ACCOUNTING_RELEASE_UNRESOLVED_TEXT[reason]);
    }
    // A payout's bill and payment are not rebuilt here: releasing one is the change that ships the
    // accountant's answer (or names the account it was paid from), so none is released by hand
    // (the database refuses it too, 0394).
    if (PAYOUT_PARK_REASONS.has(reason)) {
      return unresolved(ACCOUNTING_RELEASE_UNRESOLVED_TEXT[reason]);
    }
    // A Shop credit note parked with its outside-UK delivery invoice waits for the accountant's
    // answer on that delivery; releasing it is that answer's change (the database refuses it too).
    if (reason === "vat_on_outside_uk_delivery" && document.kind === "credit_note") {
      return unresolved(ACCOUNTING_RELEASE_UNRESOLVED_TEXT[reason]);
    }

    // What the decision rests on, read first: the move refuses if it reads differently later.
    const basisOf = await this.basisOf(document);
    const basisRead = basisOf === null ? null : await this.deps.releaseBasis.read(basisOf);
    if (basisOf === null || basisRead === null) return unresolved(ACCOUNTING_RELEASE_CHANGED_TEXT);

    const rebuilt = await this.rebuild(document);
    if (rebuilt === null) return unresolved(ACCOUNTING_RELEASE_CHANGED_TEXT);
    const resolved = resolveParked({ document: document.document, reason }, rebuilt);
    if (!resolved.ok) {
      return unresolved(
        resolved.refusal.code === "unresolved"
          ? ACCOUNTING_RELEASE_UNRESOLVED_TEXT[reason]
          : ACCOUNTING_RELEASE_CHANGED_TEXT,
      );
    }
    if (await this.paysCancelledInvoice(document)) {
      return unresolved(ACCOUNTING_RELEASE_INVOICE_CANCELLED_TEXT);
    }

    const moved = await this.deps.transitions.apply(document.id, {
      action: "release",
      requestedBy: request.actorUserId,
      ...(resolved.value.rebuilt ? { document: resolved.value.document } : {}),
      basis: { of: basisOf, read: basisRead },
    });
    if (!moved.ok) {
      // The rows changed between the decision and the move (say the invoice was voided again).
      if (moved.refusal.code === "basis_changed")
        return unresolved(ACCOUNTING_RELEASE_CHANGED_TEXT);
      const now = await this.deps.browser.findById(document.id, this.entities());
      if (now.ok && now.value && ALREADY_QUEUED.has(now.value.record.status)) {
        return { ok: true, value: released(now.value, "already_queued", false) };
      }
      return notParked();
    }
    await this.deps.audit.releaseRequested({
      documentId: document.id,
      actorUserId: request.actorUserId,
      payload: {
        reference: document.reference,
        documentType: document.kind,
        product: document.product,
        organisation: document.legalEntity,
        parked: reason,
        rebuilt: resolved.value.rebuilt,
      },
    });
    return { ok: true, value: released(moved.value, "released", resolved.value.rebuilt) };
  }

  /**
   * The stored rows a parked document's release is decided on: a Shop order's delivery, a "Pay
   * several" group (its payment or delivery invoice), or a single payment and its invoice. Null
   * when its reference names none of these (it is never released).
   */
  private async basisOf(document: StoredAccountingDocument): Promise<ReleaseBasis | null> {
    const ref = parseLaxReference(document.reference);
    if (!ref.ok) return null;
    const { product, kind, sourceId } = ref.value;
    if (product === "shop") {
      const orderId = /^(.+)-delivery$/.exec(sourceId)?.[1];
      return kind === "invoice" && orderId ? { kind: "shop_order", orderId } : null;
    }
    if (product !== "bid") return null;
    if (kind === "invoice" && sourceId.startsWith(DELIVERY_PREFIX)) {
      const groupId = await this.deps.facts.deliveryGroupOf(sourceId.slice(DELIVERY_PREFIX.length));
      return groupId === null ? null : { kind: "bid_payment_group", groupId };
    }
    if (kind === "payment" && sourceId.startsWith(GROUP_PREFIX)) {
      return { kind: "bid_payment_group", groupId: sourceId.slice(GROUP_PREFIX.length) };
    }
    if (kind === "payment") return { kind: "bid_payment", paymentId: sourceId };
    if (kind === "credit_note" && sourceId.startsWith(DEFAULT_CREDIT_PREFIX)) {
      return { kind: "bid_invoice", invoiceId: sourceId.slice(DEFAULT_CREDIT_PREFIX.length) };
    }
    const delivery = DELIVERY_CREDIT.exec(sourceId);
    if (kind === "credit_note" && delivery?.[1]) {
      const groupId = await this.deps.facts.deliveryGroupOf(delivery[1]);
      return groupId === null ? null : { kind: "bid_payment_group", groupId };
    }
    return null;
  }

  private defaultTreatment(): BidDefaultTreatment | null {
    return this.deps.defaultTreatment === undefined
      ? BID_DEFAULT_ACCOUNTING_TREATMENT
      : this.deps.defaultTreatment;
  }

  /** The credit notes made for an invoice in the document's books before this one. */
  private async creditedBefore(document: StoredAccountingDocument): Promise<CreditNote[] | null> {
    if (!this.deps.creditNotes || document.document.kind !== "credit_note") return null;
    const read = await this.deps.creditNotes.creditNotesFor(
      document.product,
      document.document.invoiceReference,
      document.target,
    );
    if (!read.ok) return null;
    const index = read.value.findIndex((n) => n.reference === document.reference);
    return index < 0 ? null : read.value.slice(0, index);
  }

  /**
   * A parked Bid credit note, projected again from the stored rows with the credit notes made
   * before it: a buyer default's full credit note from its voided invoice (with the treatment in
   * force), a courier refund's from its group's quote, up to the total its reference names (with
   * the delivery booking in force). Null when it cannot be rebuilt.
   */
  private async rebuildCreditNote(document: StoredAccountingDocument): Promise<Projection | null> {
    const ref = parseLaxReference(document.reference);
    if (!ref.ok || document.document.kind !== "credit_note") return null;
    const prior = await this.creditedBefore(document);
    if (prior === null) return null;
    const { sourceId } = ref.value;
    if (sourceId.startsWith(DEFAULT_CREDIT_PREFIX)) {
      const read = await this.deps.facts.voidedInvoice(
        sourceId.slice(DEFAULT_CREDIT_PREFIX.length),
      );
      if (read.status !== "ready") return null;
      const projected = bidBuyerDefaultPolicy(this.defaultTreatment())({
        invoice: read.facts.invoice,
        defaultedOn: read.facts.defaultedOn,
        inBooks: "issued",
        priorCredits: prior,
        // Rebuilt with the VAT rule the parked note was made with, so a note stored before the
        // Books rule is reproduced exactly (cumulative), not remade with it.
        creditVatRule: creditVatRuleOf(document.document),
      });
      return projected.ok ? projected.value : null;
    }
    const delivery = DELIVERY_CREDIT.exec(sourceId);
    if (!delivery?.[1] || !delivery[2]) return null;
    const groupId = await this.deps.facts.deliveryGroupOf(delivery[1]);
    if (groupId === null) return null;
    const refundedOn = document.document.refund?.refundedOn ?? document.document.issuedOn;
    const read = await this.deps.facts.deliveryRefunded(groupId, delivery[1], noonOf(refundedOn));
    if (read.status !== "ready") return null;
    const booking =
      this.deps.deliveryBooking === undefined ? DELIVERY_BOOKING : this.deps.deliveryBooking;
    // Rebuilt at the total this credit note brought the quote to, after the ones before it.
    const projected = bidDeliveryRefundedPolicy(booking)({
      ...read.facts,
      refundedPence: Number(delivery[2]),
      priorCredits: prior,
      creditVatRule: creditVatRuleOf(document.document),
    });
    return projected.ok ? projected.value : null;
  }

  /**
   * The parked document's flow, projected again from the stored rows as they are now: a "Pay
   * several" payment or delivery invoice from its group, a single payment from its payment row.
   * Null when the rows no longer make a projection (the document cannot be rebuilt).
   */
  private async rebuild(document: StoredAccountingDocument): Promise<Projection | null> {
    const ref = parseLaxReference(document.reference);
    if (ref.ok && ref.value.product === "shop") return this.rebuildShop(document);
    if (!ref.ok || ref.value.product !== "bid") return null;
    const { kind, sourceId } = ref.value;
    if (kind === "credit_note") return this.rebuildCreditNote(document);
    const { facts } = this.deps;
    let groupId: string | null = null;
    if (kind === "invoice" && sourceId.startsWith(DELIVERY_PREFIX)) {
      groupId = await facts.deliveryGroupOf(sourceId.slice(DELIVERY_PREFIX.length));
    } else if (kind === "payment" && sourceId.startsWith(GROUP_PREFIX)) {
      groupId = sourceId.slice(GROUP_PREFIX.length);
    } else if (kind === "payment" && document.document.kind === "payment") {
      // A single payment: the day it was received is the stored document's own.
      const read = await facts.paymentCaptured(sourceId, noonOf(document.document.receivedOn));
      if (read.status !== "ready") return null;
      const projected = projectBidPaymentCaptured(read.facts);
      return projected.ok ? projected.value : null;
    }
    if (groupId === null) return null;
    const read = await facts.paymentGroupSettled(groupId);
    if (read.status !== "ready") return null;
    const booking =
      this.deps.deliveryBooking === undefined ? DELIVERY_BOOKING : this.deps.deliveryBooking;
    const projected = bidPaymentGroupSettledPolicy(booking)(read.facts);
    return projected.ok ? projected.value : null;
  }

  /**
   * A Shop outside-UK delivery invoice, rebuilt from its order's stored delivery with the booking
   * in force (`SHOP_OUTSIDE_UK_DELIVERY_BOOKING`): while that is not set it is still parked, and
   * the release is refused. Nothing else of the Shop is ever parked, so nothing else is rebuilt.
   */
  private async rebuildShop(document: StoredAccountingDocument): Promise<Projection | null> {
    const draft = document.document;
    const reader = this.deps.shopDelivery;
    const orderId = /^LAX-SHOP-INV-(.+)-delivery$/.exec(document.reference)?.[1];
    if (!reader || draft.kind !== "invoice" || !orderId) return null;
    const read = await reader.delivery(orderId);
    if (read.status !== "ready") return null;
    const booking =
      this.deps.shopOutsideUkBooking === undefined
        ? SHOP_OUTSIDE_UK_DELIVERY_BOOKING
        : this.deps.shopOutsideUkBooking;
    const projected = rebuildShopOutsideUkDelivery(draft, read.facts, booking);
    return projected.ok ? projected.value : null;
  }

  /** A payment applied to an invoice that is cancelled in the same books can never be sent. */
  private async paysCancelledInvoice(document: StoredAccountingDocument): Promise<boolean> {
    if (document.document.kind !== "payment") return false;
    for (const allocation of document.document.allocations) {
      const invoice = await this.deps.lookup.findByReference(
        document.product,
        allocation.invoiceReference,
        document.target,
      );
      if (invoice.ok && invoice.value?.record.status === "cancelled") return true;
    }
    return false;
  }

  private alreadyQueued(document: StoredAccountingDocument): AccountingTryAgainResponse {
    return { ok: true, value: result(document, "already_queued") };
  }

  private toRow(
    document: StoredAccountingDocument,
    canAct: boolean,
    waitingFor: readonly AwaitedDocument[],
    today: string,
  ): AccountingQueueRow {
    const { record } = document;
    const reason = reasonOf(record, document.lastErrorClass);
    const issued = issuedOf(record);
    const organisation = document.legalEntity;
    if (!isOrganisation(organisation)) throw new Error(`unknown legal entity ${organisation}`);
    const targetMode = document.target?.mode ?? null;
    return {
      id: document.id,
      reference: document.reference,
      documentType: document.kind,
      label: accountingDocumentLabel(document.kind, document.product, document.reference),
      parked: record.status === "needs_review" ? parkReasonOf(record.reason) : null,
      appliedTo:
        document.document.kind === "payment"
          ? document.document.allocations.map((a) => ({
              reference: a.invoiceReference,
              amountPence: a.amountPence,
            }))
          : [],
      waitingFor: waitingFor.map((a) => ({ reference: a.reference, state: a.state })),
      product: document.product,
      organisation,
      state: record.status,
      targetMode,
      grossPence: document.totals.grossPence,
      attempts: record.attempts,
      createdAt: document.createdAt.toISOString(),
      updatedAt: document.updatedAt.toISOString(),
      problem: problemText(document, reason),
      problemCode: reason === null ? null : accountingProblemCode(reason),
      lockedPeriod: canTryAgain(record) && isLockedPeriodReason(reason),
      books:
        issued === null
          ? null
          : {
              number: issued.number,
              id: issued.providerId,
              url: this.deps.booksLink({
                organisation,
                documentType: document.kind,
                targetMode,
                booksId: issued.providerId,
              }),
            },
      canTryAgain: canAct && canTryAgain(record),
      bookToday: canAct ? bookTodayMove(record, asBooked(document), today) : null,
      redated: document.redated ? { ...document.redated } : null,
      canRelease:
        canAct && record.status === "needs_review" && parkReasonOf(record.reason) !== null,
    };
  }
}

function result(
  document: StoredAccountingDocument,
  outcome: AccountingTryAgainResult["outcome"],
): AccountingTryAgainResult {
  return { id: document.id, reference: document.reference, outcome };
}

function booked(
  document: StoredAccountingDocument,
  outcome: AccountingBookTodayResult["outcome"],
): AccountingBookTodayResponse {
  return {
    ok: true,
    value: { ...result(document, outcome), bookedOn: document.redated?.to ?? null },
  };
}

function notBookable(): AccountingBookTodayResponse {
  return {
    ok: false,
    refusal: "not_allowed",
    message: "This document cannot be booked on today's date now. Refresh the page to see it.",
  };
}

/** Source ids of the documents a "Pay several" payment makes (see the Bid payments policy). */
const GROUP_PREFIX = "grp-";
const DELIVERY_PREFIX = "dlv-";
/** Source ids of the credit notes the refund and default policies make (see the Bid refunds policy). */
const DEFAULT_CREDIT_PREFIX = "dft-";
const DELIVERY_CREDIT = /^dlv-(.+)-r(\d+)$/;

/** Midday UTC of a London calendar day: the same day in London whatever the season. */
function noonOf(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

function released(
  document: StoredAccountingDocument,
  outcome: AccountingReleaseResult["outcome"],
  rebuilt: boolean,
): AccountingReleaseResult {
  return { id: document.id, reference: document.reference, outcome, rebuilt };
}

function unresolved(message: string): AccountingReleaseResponse {
  return { ok: false, refusal: "unresolved", message };
}

function notParked(): AccountingReleaseResponse {
  return {
    ok: false,
    refusal: "not_allowed",
    message: "This document is not parked, so there is nothing to release.",
  };
}

function notAllowed(): AccountingTryAgainResponse {
  return {
    ok: false,
    refusal: "not_allowed",
    message:
      "This document cannot be tried again now. It may already be in Books, or Books must be checked first.",
  };
}
