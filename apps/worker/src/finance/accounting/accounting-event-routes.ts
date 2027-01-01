import {
  BID_SELLER_PAYOUT_BOOKING,
  type BuiltFlow,
  type CreditNote,
  type CreditStanding,
  type DefaultedInvoiceInBooks,
  type FlowFacts,
  PROJECTION_POLICIES,
  type PaymentBooking,
  type PayoutBooking,
  type PayoutPaymentInBooks,
  type PayoutReturnFacts,
  type Product,
  type Projection,
  type ProjectionCode,
  type ProjectionPolicy,
  type Result,
  SHOP_ARTIST_PAYOUT_BOOKING,
  bidPayoutPaidPolicy,
  bidPayoutSettledPolicy,
  bidPayoutSourceId,
  laxReference,
  shopArtistPayoutPaidPolicy,
  shopCreditBuiltAfter,
  shopDeliveryCreditSourceId,
  shopOutsideUkDeliverySourceId,
} from "@auction/accounting-domain";
import type {
  CreditBasis,
  FactsRead,
  IBidAccountingFactsReader,
  IPayoutAccountingFactsReader,
  IShopAccountingFactsReader,
} from "@auction/persistence/interfaces";
import {
  invoiceRaisedPayloadSchemaV1,
  paymentCapturedPayloadSchemaV1,
  paymentGroupDeliveryRefundedPayloadSchemaV1,
  paymentGroupSettledPayloadSchemaV1,
  payoutBillDuePayloadSchemaV1,
  shopAccountingOrderPaidPayloadSchemaV1,
  shopAccountingOriginalSalePaidPayloadSchemaV1,
  shopPayoutPaidPayloadSchemaV1,
  shopRefundCompletedPayloadSchemaV1,
  shopRefundReversedPayloadSchemaV1,
} from "@auction/types";
import { z } from "zod";

/** The part of a domain event the accounting projector reads. */
export interface AccountingEvent {
  readonly id: number;
  readonly eventType: string;
  readonly aggregateId: string;
  readonly payload: unknown;
  /** When the event happened (the outbox row's time); a refund's day when its rows hold none. */
  readonly occurredAt?: Date;
}

export type RouteOutcome =
  | { readonly status: "skip"; readonly reason: string }
  | {
      readonly status: "ready";
      readonly projection: Result<Projection, ProjectionCode>;
      /** What its credit notes were built from, checked again when each is registered. */
      readonly basis?: CreditBasis;
    };

/** Facts read for a flow, with what its credit notes are built from when that is checked. */
type RouteRead<F> =
  | FactsRead<F>
  | { readonly status: "ready"; readonly facts: F; readonly basis?: CreditBasis };

/**
 * What the books the switch aims at now already hold for a product (its current target): the
 * credit notes registered for an invoice, and where an invoice stands. A new credit note is built
 * after the ones already there, and a buyer default cancels or credits by the invoice's standing.
 */
export interface BooksView {
  creditNotesFor(invoiceReference: string): Promise<readonly CreditNote[]>;
  invoiceStanding(invoiceReference: string): Promise<DefaultedInvoiceInBooks>;
  /** Where a credit note stands there (read the same way as an invoice's standing). */
  creditStanding(creditNoteReference: string): Promise<CreditStanding>;
  /**
   * Waits for every credit note of the invoice being registered there right now. A reversal reads
   * the credit notes after it, so none registered from facts read before the reversal is missed.
   */
  awaitCreditRegistrations(invoiceReference: string): Promise<void>;
  /**
   * Where a document stands under this reference: `live` (queued, sent or issued), `cancelled`
   * (its reference stays taken, so it can neither be replaced nor replayed), or `absent`.
   */
  documentStanding(reference: string): Promise<"live" | "cancelled" | "absent">;
  /** Where a bill payment stands there, and what it paid (0 when there is none). */
  billPayment(
    reference: string,
  ): Promise<{ readonly booking: PaymentBooking; readonly grossPence: number }>;
}

/** Where each product's facts are read from (the stored rows; events carry ids only). */
export interface AccountingFactsReaders {
  readonly bid: IBidAccountingFactsReader;
  readonly shop: IShopAccountingFactsReader;
  /** Seller and artist payouts; absent where the payout flows are not wired (they then skip). */
  readonly payouts?: IPayoutAccountingFactsReader;
  /** The books the product's documents go to now; absent where the projection gives none. */
  readonly books?: BooksView;
}

/** One event type's way into the books: which product, which flow, and how its facts are read. */
export interface AccountingEventRoute {
  readonly product: Product;
  readonly flow: BuiltFlow;
  project(facts: AccountingFactsReaders, event: AccountingEvent): Promise<RouteOutcome>;
}

/** Thrown when an event cannot be read as its contract says; the delivery is not retried. */
export class AccountingEventPayloadError extends Error {
  constructor(eventType: string) {
    super(`accounting_event_payload_invalid:${eventType}`);
    this.name = "AccountingEventPayloadError";
  }
}

/**
 * The invoice's stored lines are not the ones its `invoice.raised` event named. Not retried: a
 * person looks at the invoice (the lines are frozen at raise, so this should never happen).
 */
export class AccountingInvoiceLinesChangedError extends Error {
  readonly retryable = false;
  readonly code = "invoice_lines_changed";
  /** `invoiceId`: the Bid invoice, or the Shop order whose lines are its invoice's. */
  constructor(invoiceId: string) {
    super(`accounting_invoice_lines_changed:${invoiceId}`);
    this.name = "AccountingInvoiceLinesChangedError";
  }
}

/**
 * The settled group's stored payment and courier-quote rows are not the ones its
 * `payment_group.settled` event named. Not retried: a person looks at the group (they are fixed
 * by the settlement transaction, so this should never happen).
 */
export class AccountingGroupRowsChangedError extends Error {
  readonly retryable = false;
  readonly code = "payment_group_rows_changed";
  constructor(groupId: string) {
    super(`accounting_payment_group_rows_changed:${groupId}`);
    this.name = "AccountingGroupRowsChangedError";
  }
}

/**
 * A refund counted on a payment was taken back (a `refund_reversal` row) and cannot be matched to
 * the refund it undoes. Not retried: a person decides which credit note, if any, it undoes.
 */
export class AccountingRefundReversalUnmatchedError extends Error {
  readonly retryable = false;
  readonly code = "refund_reversal_unmatched";
  constructor(paymentId: string) {
    super(`accounting_refund_reversal_unmatched:${paymentId}`);
    this.name = "AccountingRefundReversalUnmatchedError";
  }
}

/**
 * A payout's stored net is not the one its `payout.bill_due` event named. Not retried: the payout's
 * figures moved after it stopped taking lines, so a person decides what the bill should say.
 */
export class AccountingPayoutFiguresChangedError extends Error {
  readonly retryable = false;
  readonly code = "payout_figures_changed";
  constructor(payoutId: string) {
    super(
      `accounting_payout_figures_changed:${payoutId} This payout's net changed after it stopped taking lines, so its bill was not raised. Ask finance to check the payout.`,
    );
    this.name = "AccountingPayoutFiguresChangedError";
  }
}

/**
 * A payout's bill was cancelled in the books, and its reference stays taken: a new bill cannot be
 * raised under it and a payment must not be attached to it. Not retried: a person decides.
 */
export class AccountingPayoutBillCancelledError extends Error {
  readonly retryable = false;
  readonly code = "payout_bill_cancelled";
  constructor(payoutId: string) {
    super(
      `accounting_payout_bill_cancelled:${payoutId} This payout's bill was cancelled in the books, so it cannot be billed or paid there again. Ask finance to check the payout.`,
    );
    this.name = "AccountingPayoutBillCancelledError";
  }
}

/** The projection was given no view of the books (a wiring fault): tried again later. */
export class AccountingBooksViewMissingError extends Error {
  readonly retryable = true;
  constructor(eventType: string) {
    super(`accounting_books_view_missing:${eventType}`);
    this.name = "AccountingBooksViewMissingError";
  }
}

/** `payment.cancelled` as the books read it: only a buyer default's says anything to them. */
const paymentCancelledPayload = z.object({ reason: z.string().optional() }).passthrough();

/** The same ids, in any order (case aside). */
function sameIds(named: readonly string[], stored: readonly string[]): boolean {
  const a = named.map((id) => id.toLowerCase()).sort();
  const b = stored.map((id) => id.toLowerCase()).sort();
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** A stored net in pence is the pounds an event named (`"1040.48"`). */
function sameNet(pounds: string, pence: number): boolean {
  return (
    /^-?\d+(\.\d{1,2})?$/.test(pounds) && Math.round(Number.parseFloat(pounds) * 100) === pence
  );
}

/** The lines read are exactly the raised ones, in the same order. */
function sameLines(raised: readonly string[], lines: readonly { readonly id?: string }[]): boolean {
  return (
    raised.length === lines.length &&
    raised.every((id, index) => id.toLowerCase() === lines[index]?.id?.toLowerCase())
  );
}

function route<F extends BuiltFlow>(
  product: Product,
  flow: F,
  read: (facts: AccountingFactsReaders, event: AccountingEvent) => Promise<RouteRead<FlowFacts[F]>>,
  basisOf?: (facts: FlowFacts[F], projection: Projection) => CreditBasis,
  /** The flow's policy; its policy in force (`PROJECTION_POLICIES`) unless a caller passes one. */
  override?: ProjectionPolicy<FlowFacts[F]>,
): AccountingEventRoute {
  const policy = override ?? (PROJECTION_POLICIES[flow] as ProjectionPolicy<FlowFacts[F]>);
  return {
    product,
    flow,
    async project(facts, event) {
      const read_ = await read(facts, event);
      if (read_.status === "skip") return read_;
      const projection = policy(read_.facts);
      // A basis that depends on what was built (each new credit note's place) is stated after it.
      const basis =
        basisOf && projection.ok
          ? basisOf(read_.facts, projection.value)
          : "basis" in read_
            ? read_.basis
            : undefined;
      return { status: "ready", projection, ...(basis ? { basis } : {}) };
    },
  };
}

/** The credit notes' total gross. */
const creditOf = (notes: readonly CreditNote[]) =>
  notes.reduce((sum, note) => sum + note.totals.grossPence, 0);

/** `payment_group.refund_reversed` as the books read it: which courier quote, if any. */
const groupRefundReversedPayload = z
  .object({ paymentGroupId: z.string().min(1), deliveryQuoteId: z.string().min(1).nullable() })
  .passthrough();

/**
 * A courier quote's refunded total and the credit notes already made for its delivery invoice in
 * the books the switch aims at now, each with where it stands, and the basis the next credit note
 * is checked against when registered (the total and the credit as read). After a lowering the
 * credit notes are read only once no registration is under way (`awaitCreditRegistrations`).
 */
async function readDeliveryRefund(
  facts: AccountingFactsReaders,
  event: AccountingEvent,
  groupId: string,
  quoteId: string,
  lowered: boolean,
): Promise<RouteRead<FlowFacts["bid_delivery_refunded"]>> {
  if (!facts.books) throw new AccountingBooksViewMissingError(event.eventType);
  // The change is written with the event in one transaction: its time is the refund's day.
  if (!event.occurredAt) throw new AccountingEventPayloadError(event.eventType);
  const invoice = laxReference("bid", "invoice", `dlv-${quoteId.toLowerCase()}`);
  if (!invoice.ok) throw new AccountingEventPayloadError(event.eventType);
  if (lowered) await facts.books.awaitCreditRegistrations(invoice.value);
  const read = await facts.bid.deliveryRefunded(groupId, quoteId, event.occurredAt);
  if (read.status === "skip") return read;
  const priorCredits = await facts.books.creditNotesFor(invoice.value);
  const priorStandings: CreditStanding[] = [];
  for (const note of priorCredits) {
    priorStandings.push(await facts.books.creditStanding(note.reference));
  }
  return {
    status: "ready",
    facts: { ...read.facts, priorCredits, priorStandings },
    basis: {
      kind: "delivery_refund",
      groupId,
      quoteId,
      refundedPence: read.facts.refundedPence,
      priorCreditPence: creditOf(priorCredits),
    },
  };
}

/** What the books read of the events by which a seller's payout money comes back. */
const payoutReversedPayload = z.object({ legalEntityId: z.string().uuid() }).passthrough();
const transferReversedPayload = z
  .object({
    legalEntityId: z.string().uuid(),
    stripeTransferId: z.string().min(1),
    amountMinor: z.number().int().positive(),
  })
  .passthrough();
const recoveryRecordedPayload = z
  .object({
    legalEntityId: z.string().uuid(),
    via: z.enum(["stripe_reversal", "money_received"]),
    amountMinor: z.number().int().positive(),
  })
  .passthrough();

/**
 * Where the bill payments of the given payouts stand in the books, newest first, up to the first
 * booked one.
 */
async function paymentsInBooks(
  books: BooksView,
  eventType: string,
  payouts: readonly { payoutId: string; billVersion: number; stripeTransferId: string | null }[],
): Promise<PayoutPaymentInBooks[]> {
  const found: PayoutPaymentInBooks[] = [];
  for (const payout of payouts) {
    const reference = laxReference(
      "bid",
      "bill_payment",
      bidPayoutSourceId(payout.payoutId, payout.billVersion),
    );
    if (!reference.ok) throw new AccountingEventPayloadError(eventType);
    const payment = await books.billPayment(reference.value);
    found.push({
      payoutId: payout.payoutId,
      stripeTransferId: payout.stripeTransferId,
      reference: reference.value,
      ...payment,
    });
    if (payment.booking === "booked") break;
  }
  return found;
}

/** A payout's money coming back, read for `bid_payout_money_returned`. */
function payoutReturnRoute(
  read: (
    facts: Required<Pick<AccountingFactsReaders, "payouts" | "books">>,
    event: AccountingEvent,
  ) => Promise<RouteRead<PayoutReturnFacts>>,
): AccountingEventRoute {
  return route("bid", "bid_payout_money_returned", async (facts, event) => {
    if (!facts.payouts) return { status: "skip", reason: "payout_facts_not_wired" };
    if (!facts.books) throw new AccountingBooksViewMissingError(event.eventType);
    return read({ payouts: facts.payouts, books: facts.books }, event);
  });
}

const PAYOUT_RETURN_ROUTES: Readonly<Record<string, AccountingEventRoute>> = {
  // Staff marked a whole payout reversed: its own booked payment no longer stands.
  "payout.reversed": payoutReturnRoute(async ({ payouts, books }, event) => {
    const payload = payoutReversedPayload.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    const paid = await payouts.paidPayouts(payload.data.legalEntityId, event.aggregateId);
    return {
      status: "ready",
      facts: {
        kind: "payout_reversed",
        sellerId: payload.data.legalEntityId,
        stripeTransferId: null,
        amountPence: null,
        payments: await paymentsInBooks(books, event.eventType, paid),
      },
    };
  }),
  // One Stripe reversal of a seller's transfer, whole or part.
  "payout.disbursement_reversed": payoutReturnRoute(async ({ payouts, books }, event) => {
    const payload = transferReversedPayload.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    const paid = await payouts.paidPayouts(payload.data.legalEntityId, event.aggregateId);
    return {
      status: "ready",
      facts: {
        kind: "transfer_reversed",
        sellerId: payload.data.legalEntityId,
        stripeTransferId: payload.data.stripeTransferId,
        amountPence: payload.data.amountMinor,
        payments: await paymentsInBooks(books, event.eventType, paid),
      },
    };
  }),
  // Money a seller paid back. A reversal's part of it is the reversal's own event; money paid
  // another way names no payout, so any booked payment to the seller holds it.
  "payout.recovery_recorded": payoutReturnRoute(async ({ payouts, books }, event) => {
    const payload = recoveryRecordedPayload.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    if (payload.data.via === "stripe_reversal") {
      return { status: "skip", reason: "told_by_the_transfer_reversal" };
    }
    const paid = await payouts.paidPayouts(payload.data.legalEntityId);
    return {
      status: "ready",
      facts: {
        kind: "money_recovered",
        sellerId: payload.data.legalEntityId,
        stripeTransferId: null,
        amountPence: payload.data.amountMinor,
        // The transfers of the seller's payouts are not where this money came from.
        payments: await paymentsInBooks(
          books,
          event.eventType,
          paid.map((p) => ({ ...p, stripeTransferId: null })),
        ),
      },
    };
  }),
};

/**
 * The payout flows' routes under the given bookings (the accountant's answers). The routes in force
 * use `BID_SELLER_PAYOUT_BOOKING` and `SHOP_ARTIST_PAYOUT_BOOKING` (null: parked until answered);
 * a test may pass answers to rehearse the path that sends.
 */
export function payoutEventRoutes(bookings: {
  readonly bid: PayoutBooking | null;
  readonly shop: PayoutBooking | null;
}): Readonly<Record<string, AccountingEventRoute>> {
  return {
    // A Bid seller payout stopped taking lines (its transfer started, was blocked or failed): the
    // bill for what LAX owes the seller after the agreement's commission, to the seller's vendor
    // contact, raised once. The aggregate is the payout; its stored rows are read, and the net
    // the event named must still be the stored one. A payout that already has a bill (raised when
    // it was created, or by an earlier event) gets nothing more, so a legacy payout whose figures
    // moved since is never refused and a repeated event never raises a second bill.
    "payout.bill_due": route(
      "bid",
      "bid_payout_settled",
      async (facts, event) => {
        if (!facts.payouts) return { status: "skip", reason: "payout_facts_not_wired" };
        if (!facts.books) throw new AccountingBooksViewMissingError(event.eventType);
        const payload = payoutBillDuePayloadSchemaV1.safeParse(event.payload);
        if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
        const bill = laxReference(
          "bid",
          "bill",
          bidPayoutSourceId(
            event.aggregateId,
            await facts.payouts.billVersionOf(event.aggregateId),
          ),
        );
        if (!bill.ok) throw new AccountingEventPayloadError(event.eventType);
        const standing = await facts.books.documentStanding(bill.value);
        if (standing === "cancelled")
          throw new AccountingPayoutBillCancelledError(event.aggregateId);
        if (standing === "live") return { status: "skip", reason: "payout_bill_already_raised" };
        const read = await facts.payouts.bidPayoutOnceFinal(event.aggregateId);
        if (read.status === "ready" && !sameNet(payload.data.netAmount, read.facts.netPence)) {
          throw new AccountingPayoutFiguresChangedError(event.aggregateId);
        }
        return read;
      },
      undefined,
      bidPayoutSettledPolicy(bookings.bid),
    ),
    // A Bid seller payout paid: its contact and bill again (a replay), then the bill paid in full
    // from Stripe clearing. A payout no longer paid when read (reversed since) books nothing.
    "payout.paid": route(
      "bid",
      "bid_payout_paid",
      async (facts, event) => {
        if (!facts.payouts) return { status: "skip", reason: "payout_facts_not_wired" };
        if (!facts.books) throw new AccountingBooksViewMissingError(event.eventType);
        const bill = laxReference(
          "bid",
          "bill",
          bidPayoutSourceId(
            event.aggregateId,
            await facts.payouts.billVersionOf(event.aggregateId),
          ),
        );
        if (!bill.ok) throw new AccountingEventPayloadError(event.eventType);
        // A payment is never attached to a bill that was cancelled.
        if ((await facts.books.documentStanding(bill.value)) === "cancelled") {
          throw new AccountingPayoutBillCancelledError(event.aggregateId);
        }
        const read = await facts.payouts.bidPayout(event.aggregateId);
        if (read.status === "ready" && read.facts.paid === null) {
          return { status: "skip", reason: "payout_not_paid" };
        }
        return read;
      },
      undefined,
      bidPayoutPaidPolicy(bookings.bid),
    ),
    // A Shop artist payout paid: the payee's vendor contact, the bill and its payment, from the
    // ledger row (never the reference staff wrote).
    "shop.payout.paid": route(
      "shop",
      "shop_artist_payout_paid",
      async (facts, event) => {
        const payload = shopPayoutPaidPayloadSchemaV1.safeParse(event.payload);
        if (
          !payload.success ||
          payload.data.payoutId.toLowerCase() !== event.aggregateId.toLowerCase()
        ) {
          throw new AccountingEventPayloadError(event.eventType);
        }
        if (!facts.payouts) return { status: "skip", reason: "payout_facts_not_wired" };
        return facts.payouts.shopArtistPayout(payload.data.payoutId);
      },
      undefined,
      shopArtistPayoutPaidPolicy(bookings.shop),
    ),
  };
}

/**
 * Which events reach the books, and through which flow. Bank-transfer money that has only partly
 * arrived (`payment.bank_transfer_partially_funded`, `payment_group.bank_transfer_partially_funded`)
 * and money that could not be applied (`payment.unapplied_money_received`) are deliberately absent:
 * they make no Books document (the first is listed on the Accounting page, the second is a finance
 * task). The payment reaches the books once all of it is applied, through `payment.captured`. A new flow adds a row here (and its policy
 * in the accounting domain); nothing else changes. The event types listed must be the ones the
 * catalogue routes to the `accounting` consumer.
 */
export const ACCOUNTING_EVENT_ROUTES: Readonly<Record<string, AccountingEventRoute>> = {
  "invoice.raised": route("bid", "bid_invoice_raised", async (facts, event) => {
    const payload = invoiceRaisedPayloadSchemaV1.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    const read = await facts.bid.invoiceRaised(payload.data.invoiceId);
    const raised = payload.data.lineIds;
    if (read.status === "ready" && raised && !sameLines(raised, read.facts.lines)) {
      // The lines are frozen when the invoice is raised: different ones are a fault, never booked.
      throw new AccountingInvoiceLinesChangedError(payload.data.invoiceId);
    }
    return read;
  }),
  "payment.captured": route("bid", "bid_payment_captured", (facts, event) => {
    const payload = paymentCapturedPayloadSchemaV1.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    return facts.bid.paymentCaptured(payload.data.paymentId, new Date(payload.data.capturedAt));
  }),
  // "Pay several": one payment for every invoice (and courier quote) the group settled.
  "payment_group.settled": route("bid", "bid_payment_group_settled", async (facts, event) => {
    const payload = paymentGroupSettledPayloadSchemaV1.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    const read = await facts.bid.paymentGroupSettled(payload.data.paymentGroupId);
    if (
      read.status === "ready" &&
      (!sameIds(
        payload.data.paymentIds,
        read.facts.members.map((m) => m.paymentId),
      ) ||
        !sameIds(
          payload.data.deliveryQuoteIds,
          read.facts.deliveries.map((d) => d.quoteId),
        ))
    ) {
      // Settled in one transaction with the event: different rows are a fault, never booked.
      throw new AccountingGroupRowsChangedError(payload.data.paymentGroupId);
    }
    return read;
  }),
  // Every refund that went through on the payment is replayed in order; the aggregate is the
  // payment (its own, or one lot's of a "Pay several" charge). A pending refund has no row yet, so
  // it makes nothing until it succeeds.
  // A refund's credit note already registered is kept as stored (a replay); the basis is the
  // payment's refund rows as read, so a refund taken back meanwhile refuses the registration and
  // the event is read again.
  "payment.refunded": route("bid", "bid_payment_refunded", async (facts, event) => {
    const read = await facts.bid.paymentRefunded(event.aggregateId);
    if (read.status === "skip" && read.reason === "refund_reversal_unmatched") {
      throw new AccountingRefundReversalUnmatchedError(event.aggregateId);
    }
    if (read.status === "skip") return read;
    const { refundRows, ...refunds } = read.facts;
    const invoice = laxReference("bid", "invoice", refunds.invoice.invoiceId);
    if (!invoice.ok) throw new AccountingEventPayloadError(event.eventType);
    const registered = facts.books ? await facts.books.creditNotesFor(invoice.value) : undefined;
    return {
      status: "ready",
      facts: { ...refunds, ...(registered ? { registered } : {}) },
      ...(refundRows === undefined
        ? {}
        : {
            basis: {
              kind: "payment_refunds" as const,
              paymentId: event.aggregateId,
              refundRows,
            },
          }),
    };
  }),
  // A refund taken back (it failed after it was counted) on a payment: the credit note made for it
  // is cancelled if it was never sent, or held for a person if it was issued (never guessed).
  "payment.refund_reversed": route("bid", "bid_payment_refund_reversed", async (facts, event) => {
    if (!facts.books || !facts.bid.paymentRefundReversals) {
      throw new AccountingBooksViewMissingError(event.eventType);
    }
    const head = await facts.bid.paymentRefundReversals(event.aggregateId);
    if (head.status === "skip" && head.reason === "refund_reversal_unmatched") {
      throw new AccountingRefundReversalUnmatchedError(event.aggregateId);
    }
    if (head.status === "skip") return head;
    const invoice = laxReference("bid", "invoice", head.facts.invoiceId);
    if (!invoice.ok) throw new AccountingEventPayloadError(event.eventType);
    // Any registration that read its facts before the reversal has committed, or will be refused.
    await facts.books.awaitCreditRegistrations(invoice.value);
    const read = await facts.bid.paymentRefundReversals(event.aggregateId);
    if (read.status === "skip") return read;
    const reversed: { reference: string; standing: CreditStanding }[] = [];
    for (const refundId of read.facts.reversedRefundIds) {
      const reference = laxReference("bid", "credit_note", refundId);
      if (!reference.ok) throw new AccountingEventPayloadError(event.eventType);
      reversed.push({
        reference: reference.value,
        standing: await facts.books.creditStanding(reference.value),
      });
    }
    return { status: "ready", facts: { reversed } };
  }),
  // A courier quote's refunded total rose ("Pay several"): its delivery invoice is credited up to
  // the stored total, after the credit notes already made for it in the same books.
  "payment_group.delivery_refunded": route("bid", "bid_delivery_refunded", async (facts, event) => {
    const payload = paymentGroupDeliveryRefundedPayloadSchemaV1.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    return readDeliveryRefund(
      facts,
      event,
      payload.data.paymentGroupId,
      payload.data.deliveryQuoteId,
      false,
    );
  }),
  // A courier quote's refunded total lowered (a refund taken back by the group's refund repair):
  // its credit notes above the new total are cancelled if never sent, or held for a person if
  // issued; if cancelling left the credit below the total, the rest is credited again. A reversal
  // of the group's unassigned refunds names no quote and makes nothing.
  "payment_group.refund_reversed": route("bid", "bid_delivery_refunded", async (facts, event) => {
    const payload = groupRefundReversedPayload.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    if (payload.data.deliveryQuoteId === null) {
      return { status: "skip", reason: "not_a_delivery_refund" };
    }
    return readDeliveryRefund(
      facts,
      event,
      payload.data.paymentGroupId,
      payload.data.deliveryQuoteId,
      true,
    );
  }),
  // A buyer default (only that `payment.cancelled`): the voided invoice is cancelled in the books
  // if it was never sent, or credited in full if it was issued (parked for the accountant).
  "payment.cancelled": route("bid", "bid_buyer_default", async (facts, event) => {
    const payload = paymentCancelledPayload.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    if (payload.data.reason !== "buyer_default") {
      return { status: "skip", reason: "not_a_buyer_default" };
    }
    if (!facts.books) throw new AccountingBooksViewMissingError(event.eventType);
    const read = await facts.bid.defaultedInvoice(event.aggregateId);
    if (read.status === "skip") return read;
    const invoice = laxReference("bid", "invoice", read.facts.invoice.invoiceId);
    if (!invoice.ok) throw new AccountingEventPayloadError(event.eventType);
    const inBooks = await facts.books.invoiceStanding(invoice.value);
    const priorCredits =
      inBooks === "issued" ? await facts.books.creditNotesFor(invoice.value) : [];
    return {
      status: "ready",
      facts: {
        invoice: read.facts.invoice,
        defaultedOn: read.facts.defaultedOn,
        inBooks,
        priorCredits,
      },
      basis: { kind: "invoice_credit", priorCreditPence: creditOf(priorCredits) },
    };
  }),
  // A Shop order paid: its invoice (goods, framing, delivery) and the payment, from its own rows.
  "shop.accounting.order_paid": route("shop", "shop_order_paid", async (facts, event) => {
    const payload = shopAccountingOrderPaidPayloadSchemaV1.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    const read = await facts.shop.orderPaid(payload.data.orderId);
    if (read.status === "ready" && !sameLines(payload.data.lineIds, read.facts.lines)) {
      // The lines are frozen when the order is paid: different ones are a fault, never booked.
      throw new AccountingInvoiceLinesChangedError(payload.data.orderId);
    }
    return read;
  }),
  // A Shop refund went through (Stripe, or settled outside it by staff): every refund of the order
  // that went through is replayed against the order's invoice, after its credit notes already
  // registered; each new one is checked when registered against the refunds and credit it was
  // built after.
  "shop.refund.completed": route(
    "shop",
    "shop_refund_settled",
    async (facts, event) => {
      const payload = shopRefundCompletedPayloadSchemaV1.safeParse(event.payload);
      if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
      if (payload.data.status !== "succeeded") return { status: "skip", reason: "not_succeeded" };
      if (!facts.shop.refundSettled) return { status: "skip", reason: "shop_facts_not_wired" };
      if (!facts.books) throw new AccountingBooksViewMissingError(event.eventType);
      const read = await facts.shop.refundSettled(payload.data.refundId);
      if (read.status === "skip") return read;
      const invoice = laxReference("shop", "invoice", read.facts.order.orderId);
      const deliveryInvoice = laxReference(
        "shop",
        "invoice",
        shopOutsideUkDeliverySourceId(read.facts.order.orderId),
      );
      if (!invoice.ok || !deliveryInvoice.ok) {
        throw new AccountingEventPayloadError(event.eventType);
      }
      const registered = await facts.books.creditNotesFor(invoice.value);
      // The outside-UK delivery invoice's own credit notes (a whole-order refund's delivery part).
      const registeredDelivery =
        read.facts.order.delivery.scope === "outside_uk"
          ? await facts.books.creditNotesFor(deliveryInvoice.value)
          : [];
      return { status: "ready", facts: { ...read.facts, registered, registeredDelivery } };
    },
    (facts, projection) => ({
      kind: "shop_refunds",
      orderId: facts.order.orderId,
      succeededRefunds: facts.refunds.length,
      builtAfter: shopCreditBuiltAfter(projection.documents, [
        ...facts.registered,
        ...(facts.registeredDelivery ?? []),
      ]),
    }),
  ),
  // A Shop refund Stripe reported failed after it succeeded: the money came back to LAX's Stripe
  // balance. Its credit notes are cancelled if never sent, or held for a person if issued (never
  // guessed, never refunded from clearing), exactly as for a Bid refund taken back.
  "shop.refund.reversed": route("shop", "shop_refund_reversed", async (facts, event) => {
    const payload = shopRefundReversedPayloadSchemaV1.safeParse(event.payload);
    if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
    if (!facts.shop.refundReversed) return { status: "skip", reason: "shop_facts_not_wired" };
    if (!facts.books) throw new AccountingBooksViewMissingError(event.eventType);
    const head = await facts.shop.refundReversed(payload.data.refundId);
    if (head.status === "skip") return head;
    const invoice = laxReference("shop", "invoice", head.facts.orderId);
    const deliveryInvoice = laxReference(
      "shop",
      "invoice",
      shopOutsideUkDeliverySourceId(head.facts.orderId),
    );
    if (!invoice.ok || !deliveryInvoice.ok) throw new AccountingEventPayloadError(event.eventType);
    // Any registration that read its facts before the reversal has committed, or will be refused.
    await facts.books.awaitCreditRegistrations(invoice.value);
    await facts.books.awaitCreditRegistrations(deliveryInvoice.value);
    const reversed: { reference: string; standing: CreditStanding }[] = [];
    for (const refundId of head.facts.reversedRefundIds) {
      for (const sourceId of [refundId, shopDeliveryCreditSourceId(refundId)]) {
        const reference = laxReference("shop", "credit_note", sourceId);
        if (!reference.ok) throw new AccountingEventPayloadError(event.eventType);
        reversed.push({
          reference: reference.value,
          standing: await facts.books.creditStanding(reference.value),
        });
      }
    }
    return { status: "ready", facts: { reversed } };
  }),
  ...payoutEventRoutes({ bid: BID_SELLER_PAYOUT_BOOKING, shop: SHOP_ARTIST_PAYOUT_BOOKING }),
  ...PAYOUT_RETURN_ROUTES,
  // An original sold directly in the Shop, paid: its Books invoice and the payment (flow 22).
  "shop.accounting.original_sale_paid": route(
    "shop",
    "shop_original_sale_paid",
    async (facts, event) => {
      const payload = shopAccountingOriginalSalePaidPayloadSchemaV1.safeParse(event.payload);
      if (!payload.success) throw new AccountingEventPayloadError(event.eventType);
      return facts.shop.originalSalePaid(payload.data.originalSaleId);
    },
  ),
};
