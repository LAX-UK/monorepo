import {
  type AccountingDocument,
  type BidPaymentGroupFacts,
  type DocumentRecord,
  type LineBooking,
  type Result,
  type ShopDeliveryFacts,
  type ShopOrderPaidFacts,
  ok,
  parkedRecord,
  projectBidPaymentGroupSettled,
  projectBidPayoutPaid,
  projectShopOrderPaid,
  projectShopRefundSettled,
  refuse,
  release,
} from "@auction/accounting-domain";
import type {
  DocumentTransition,
  StoredAccountingDocument,
  TransitionCode,
} from "@auction/persistence/interfaces";
import { ACCOUNTING_RELEASE_UNRESOLVED_TEXT } from "@auction/types";
import { describe, expect, it } from "vitest";
import { AccountingQueueService } from "./accounting-queue.service.js";
import type { ILegalEntityAccessPolicy } from "./legal-entity-access.policy.js";

const BUYER = { legalEntityId: "0b6a7c1e-2222-4a5b-8c9d-000000000002", name: "Ada", email: null };
const GROUP_ID = "0b6a7c1e-5555-4a5b-8c9d-000000000005";
const QUOTE_ID = "0b6a7c1e-6666-4a5b-8c9d-000000000006";
const ZERO_RATED: LineBooking = { role: "delivery", treatment: "zero" };

const group: BidPaymentGroupFacts = {
  groupId: GROUP_ID,
  buyer: BUYER,
  currency: "GBP",
  totalPence: 11_000,
  settledOn: "2026-11-14",
  members: [
    {
      paymentId: "0b6a7c1e-3333-4a5b-8c9d-000000000003",
      amountPence: 10_000,
      invoice: {
        invoiceId: "0b6a7c1e-1111-4a5b-8c9d-000000000001",
        buyer: BUYER,
        raisedOn: "2026-11-12",
        dueOn: "2026-11-26",
        lines: [{ kind: "hammer", label: "Hammer price", amountPence: 10_000 }],
      },
    },
  ],
  deliveries: [{ quoteId: QUOTE_ID, amountPence: 1_000 }],
};

const projected = projectBidPaymentGroupSettled(group);
if (!projected.ok) throw new Error(projected.refusal.message);
const documents = projected.value.documents;
const delivery = documents.find((d) => d.reference.includes("dlv-")) as AccountingDocument;
const payment = documents.find((d) => d.kind === "payment") as AccountingDocument;
const lotInvoice = documents.find(
  (d) => d.kind === "invoice" && !d.reference.includes("dlv-"),
) as AccountingDocument;

function stored(document: AccountingDocument, record: DocumentRecord): StoredAccountingDocument {
  return {
    id: `id-${document.reference}`,
    product: "bid",
    legalEntity: "london_auction_xchange",
    kind: document.kind,
    reference: document.reference,
    sourceEventRef: "evt-1",
    document,
    totals: { netPence: 0, vatPence: 0, grossPence: 0 },
    provider: null,
    target: { provider: "books", mode: "dry_run" },
    record,
    lastErrorClass: null,
    createdAt: new Date("2026-11-14T10:00:00Z"),
    updatedAt: new Date("2026-11-14T10:00:00Z"),
  };
}

/** Release is decided on the document, not the company; the cross-company rule has its own tests. */
const BOTH_COMPANIES: ILegalEntityAccessPolicy = {
  entitiesFor: () => ["london_auction_xchange", "london_art_exchange"],
};

function setUp(
  rows: readonly StoredAccountingDocument[],
  deliveryBooking: LineBooking | null = null,
  shop?: { booking: LineBooking | null; delivery: ShopDeliveryFacts | null },
  basisMoves?: { readonly changesBeforeMove: boolean },
) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const applied: DocumentTransition[] = [];
  const audits: unknown[] = [];
  const service = new AccountingQueueService({
    access: BOTH_COMPANIES,
    surface: "bid_admin",
    browser: {
      list: async () => {
        throw new Error("unused");
      },
      findById: async (id) => ok(byId.get(id) ?? null),
      awaitedOf: async () => new Map(),
    },
    partFunded: { list: async () => [] },
    transitions: {
      apply: async (
        id: string,
        transition: DocumentTransition,
      ): Promise<Result<StoredAccountingDocument, TransitionCode>> => {
        applied.push(transition);
        const row = byId.get(id);
        if (!row) return refuse("not_found", "no such document");
        // The move re-reads the deciding rows under lock: changed since the decision, refused.
        if (transition.action === "release" && basisMoves?.changesBeforeMove) {
          return refuse("basis_changed", "the rows the release was decided on have changed");
        }
        const next = release(row.record);
        if (!next.ok) return next;
        const moved = { ...row, record: next.value };
        byId.set(id, moved);
        return ok(moved);
      },
    },
    audit: {
      retryRequested: async () => {},
      bookTodayRequested: async () => {},
      releaseRequested: async (input) => void audits.push(input),
    },
    booksLink: () => null,
    facts: {
      invoiceRaised: async () => ({ status: "skip", reason: "unused" }),
      paymentCaptured: async () => ({ status: "skip", reason: "payment_not_found" }),
      paymentRefunded: async () => ({ status: "skip", reason: "unused" }),
      paymentGroupSettled: async (id) =>
        id === GROUP_ID
          ? { status: "ready", facts: group }
          : { status: "skip", reason: "payment_group_not_found" },
      deliveryGroupOf: async (quoteId) => (quoteId === QUOTE_ID ? GROUP_ID : null),
    },
    lookup: {
      findByReference: async (_product, reference) =>
        ok([...byId.values()].find((row) => row.reference === reference) ?? null),
    },
    releaseBasis: { read: async (basis) => JSON.stringify(basis) },
    deliveryBooking,
    ...(shop
      ? {
          shopOutsideUkBooking: shop.booking,
          shopDelivery: {
            delivery: async (orderId: string) =>
              orderId === ORDER_ID && shop.delivery
                ? { status: "ready" as const, facts: shop.delivery }
                : { status: "skip" as const, reason: "order_not_found" },
          },
        }
      : {}),
  });
  return { service, applied, audits };
}

const ORDER_ID = "5b6a7c1e-1111-4a5b-8c9d-000000000001";
const shopOrder: ShopOrderPaidFacts = {
  orderId: ORDER_ID,
  invoiceNumber: "LAX-INV-000124",
  buyer: { partyId: "5b6a7c1e-2222-4a5b-8c9d-000000000002", name: "Ada", email: null },
  paidOn: "2026-11-12",
  totalPence: 49_000,
  lines: [
    {
      id: "5b6a7c1e-3333-4a5b-8c9d-000000000003",
      kind: "goods",
      label: "Harbour at dusk",
      grossPence: 45_000,
      vatTreatment: null,
      vatPence: null,
    },
  ],
  delivery: {
    scope: "outside_uk",
    label: "Delivery outside the UK",
    grossPence: 4_000,
    vatPence: null,
  },
};
const shopProjected = projectShopOrderPaid(shopOrder);
if (!shopProjected.ok) throw new Error(shopProjected.refusal.message);
const shopDraft = shopProjected.value.documents.find((d) =>
  d.reference.endsWith("-delivery"),
) as AccountingDocument;
const parkedShopDelivery: StoredAccountingDocument = {
  ...stored(shopDraft, parkedRecord("invoice", shopDraft.reference, "vat_on_outside_uk_delivery")),
  product: "shop",
  legalEntity: "london_art_exchange",
};

const parkedDelivery = stored(
  delivery,
  parkedRecord("invoice", delivery.reference, "vat_on_delivery"),
);
const parkedPayment = stored(
  payment,
  parkedRecord("payment", payment.reference, "vat_on_delivery"),
);
const ask = (row: StoredAccountingDocument) => ({ documentId: row.id, actorUserId: "staff-1" });

describe("AccountingQueueService.release", () => {
  it("refuses a parked delivery invoice and its payment while VAT on delivery is not settled", async () => {
    const { service, applied, audits } = setUp([parkedDelivery, parkedPayment]);
    for (const row of [parkedDelivery, parkedPayment]) {
      expect(await service.release(ask(row))).toMatchObject({
        ok: false,
        refusal: "unresolved",
        message: expect.stringMatching(/accountant has not yet confirmed/),
      });
    }
    expect(applied).toEqual([]);
    expect(audits).toEqual([]);
  });

  it("with the booking set, releases the delivery invoice rebuilt from the stored rows, then the payment unchanged", async () => {
    const { service, applied, audits } = setUp([parkedDelivery, parkedPayment], ZERO_RATED);
    expect(await service.release(ask(parkedDelivery))).toEqual({
      ok: true,
      value: {
        id: parkedDelivery.id,
        reference: delivery.reference,
        outcome: "released",
        rebuilt: true,
      },
    });
    expect(applied[0]).toMatchObject({
      action: "release",
      requestedBy: "staff-1",
      document: { reference: delivery.reference, lines: [{ treatment: "zero" }] },
      // Decided on the group's rows; the move re-reads them under lock.
      basis: { of: { kind: "bid_payment_group", groupId: GROUP_ID } },
    });
    expect(await service.release(ask(parkedPayment))).toMatchObject({
      ok: true,
      value: { outcome: "released", rebuilt: false },
    });
    expect(applied[1]).toEqual({
      action: "release",
      requestedBy: "staff-1",
      basis: {
        of: { kind: "bid_payment_group", groupId: GROUP_ID },
        read: JSON.stringify({ kind: "bid_payment_group", groupId: GROUP_ID }),
      },
    });
    expect(audits).toEqual([
      expect.objectContaining({
        actorUserId: "staff-1",
        payload: expect.objectContaining({ parked: "vat_on_delivery", rebuilt: true }),
      }),
      expect.objectContaining({
        payload: expect.objectContaining({ parked: "vat_on_delivery", rebuilt: false }),
      }),
    ]);
    // Asking again changes nothing more.
    expect(await service.release(ask(parkedPayment))).toMatchObject({
      ok: true,
      value: { outcome: "already_queued" },
    });
    expect(applied).toHaveLength(2);
  });

  it("is refused, with nothing audited, when the deciding rows changed before the move", async () => {
    const { service, applied, audits } = setUp([parkedDelivery], ZERO_RATED, undefined, {
      changesBeforeMove: true,
    });
    expect(await service.release(ask(parkedDelivery))).toMatchObject({
      ok: false,
      refusal: "unresolved",
      message: expect.stringMatching(/no longer matches/),
    });
    expect(applied).toHaveLength(1);
    expect(audits).toEqual([]);
  });

  it("does not release a payment whose invoice was cancelled in Accounting", async () => {
    const cancelledInvoice = stored(lotInvoice, {
      kind: "invoice",
      reference: lotInvoice.reference,
      attempts: 0,
      status: "cancelled",
    });
    const { service, applied } = setUp([parkedPayment, cancelledInvoice], ZERO_RATED);
    expect(await service.release(ask(parkedPayment))).toMatchObject({
      ok: false,
      refusal: "unresolved",
      message: expect.stringMatching(/cancelled in Accounting/),
    });
    expect(applied).toEqual([]);
  });

  it("refuses what is not parked, what cannot be rebuilt, and what does not exist", async () => {
    const failed = stored(lotInvoice, {
      kind: "invoice",
      reference: lotInvoice.reference,
      attempts: 1,
      status: "failed",
      reason: "zoho_books_validation_invalid_request",
    });
    const single = stored(
      { ...payment, reference: "LAX-BID-PAY-0b6a7c1e-3333-4a5b-8c9d-0000000000ff" } as never,
      parkedRecord(
        "payment",
        "LAX-BID-PAY-0b6a7c1e-3333-4a5b-8c9d-0000000000ff",
        "invoice_cancelled",
      ),
    );
    const { service, applied } = setUp([failed, single], ZERO_RATED);
    expect(await service.release(ask(failed))).toMatchObject({ ok: false, refusal: "not_allowed" });
    expect(await service.release(ask(single))).toMatchObject({
      ok: false,
      refusal: "unresolved",
      message: expect.stringMatching(/no longer matches/),
    });
    expect(await service.release({ documentId: "nope", actorUserId: "staff-1" })).toMatchObject({
      ok: false,
      refusal: "not_found",
    });
    expect(applied).toEqual([]);
  });
});

describe("AccountingQueueService.release, a Shop delivery outside the UK", () => {
  it("is refused while the accountant has not answered: LAX states no VAT treatment", async () => {
    const { service, applied, audits } = setUp([parkedShopDelivery], null, {
      booking: null,
      delivery: shopOrder.delivery,
    });
    // The booking in force, not one a test gives: none is set.
    const inForce = new AccountingQueueService({
      ...(service as unknown as { deps: ConstructorParameters<typeof AccountingQueueService>[0] })
        .deps,
      shopOutsideUkBooking: undefined,
    });
    for (const asked of [service, inForce]) {
      expect(await asked.release(ask(parkedShopDelivery))).toMatchObject({
        ok: false,
        refusal: "unresolved",
        message: expect.stringMatching(/outside-UK delivery is booked/),
      });
    }
    expect(applied).toEqual([]);
    expect(audits).toEqual([]);
  });

  it("with the booking, is released rebuilt from the order's stored delivery, same reference and gross", async () => {
    const { service, applied, audits } = setUp([parkedShopDelivery], null, {
      booking: ZERO_RATED,
      delivery: shopOrder.delivery,
    });
    expect(await service.release(ask(parkedShopDelivery))).toEqual({
      ok: true,
      value: {
        id: parkedShopDelivery.id,
        reference: shopDraft.reference,
        outcome: "released",
        rebuilt: true,
      },
    });
    expect(applied[0]).toMatchObject({
      action: "release",
      requestedBy: "staff-1",
      document: {
        reference: shopDraft.reference,
        number: "LAX-INV-000124-D",
        totals: { grossPence: 4_000 },
        lines: [{ treatment: "zero" }],
      },
    });
    expect(audits).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ parked: "vat_on_outside_uk_delivery", rebuilt: true }),
      }),
    ]);
  });

  it("is refused when the order is gone or now charges another delivery, and without a reader", async () => {
    for (const delivery of [null, { ...shopOrder.delivery, grossPence: 4_100 }]) {
      const { service, applied } = setUp([parkedShopDelivery], null, {
        booking: ZERO_RATED,
        delivery,
      });
      expect(await service.release(ask(parkedShopDelivery))).toMatchObject({
        ok: false,
        refusal: "unresolved",
        message: expect.stringMatching(/no longer matches/),
      });
      expect(applied).toEqual([]);
    }
    const { service } = setUp([parkedShopDelivery]);
    expect(await service.release(ask(parkedShopDelivery))).toMatchObject({
      ok: false,
      refusal: "unresolved",
    });
  });
});

describe("AccountingQueueService.release, a Shop refund's credit note settled outside Stripe", () => {
  it("is never released: the account the money went back from is not held in LAX", async () => {
    const refundId = "5b6a7c1e-7777-4a5b-8c9d-000000000007";
    const credited = projectShopRefundSettled({
      order: shopOrder,
      refunds: [
        {
          refundId,
          amountPence: 45_000,
          refundedOn: "2026-11-13",
          orderLineId: shopOrder.lines[0]?.id ?? null,
          settledOutside: true,
        },
      ],
      refundId,
      registered: [],
    });
    if (!credited.ok) throw new Error(credited.refusal.message);
    const note = credited.value.documents.find(
      (d) => d.kind === "credit_note",
    ) as AccountingDocument;
    const parked: StoredAccountingDocument = {
      ...stored(note, parkedRecord("credit_note", note.reference, "refund_outside_stripe")),
      product: "shop",
      legalEntity: "london_art_exchange",
    };
    const { service, applied, audits } = setUp([parked]);
    expect(await service.release(ask(parked))).toMatchObject({
      ok: false,
      refusal: "unresolved",
      message: expect.stringMatching(/settled outside Stripe/),
    });
    expect(applied).toEqual([]);
    expect(audits).toEqual([]);
  });
});

describe("AccountingQueueService.release, a payout's bill and payment", () => {
  it("is never released by hand: it waits for the accountant's answer (or a named account)", async () => {
    const projected = projectBidPayoutPaid({
      payoutId: "7a7a7a7a-0000-4000-8000-000000000002",
      seller: { id: "0b1c2d3e-0000-4000-8000-000000000001", name: "Seller (fixture)" },
      billVersion: 1,
      billedOn: "2026-11-14",
      grossPence: 100_000,
      platformFeePence: 18_000,
      stripeFeePence: 0,
      netPence: 82_000,
      sales: [
        {
          lotId: "11111111-0000-4000-8000-00000000000a",
          paymentId: "22222222-0000-4000-8000-00000000000a",
          hammerPence: 100_000,
          commissionPence: 15_000,
          commissionVatTreatment: "standard",
          commissionVatPence: 3_000,
          sellerNetPence: 82_000,
        },
      ],
      otherLines: 0,
      paid: { paidOn: "2026-11-20", throughStripe: false },
    });
    if (!projected.ok) throw new Error(projected.refusal.message);
    for (const reason of [
      "seller_payout_treatment",
      "payout_lines_unmapped",
      "payout_paid_outside_stripe",
    ] as const) {
      for (const document of projected.value.documents.filter((d) => d.kind !== "contact")) {
        const parked = stored(
          document as AccountingDocument,
          parkedRecord(document.kind, document.reference, reason),
        );
        const { service, applied, audits } = setUp([parked]);
        expect(await service.release(ask(parked))).toMatchObject({
          ok: false,
          refusal: "unresolved",
          message: ACCOUNTING_RELEASE_UNRESOLVED_TEXT[reason],
        });
        expect(applied).toEqual([]);
        expect(audits).toEqual([]);
      }
    }
  });
});

describe("AccountingQueueService.release, a Shop credit note parked with its outside-UK delivery invoice", () => {
  it("is never released: it waits for the accountant's answer on that delivery", async () => {
    const refundId = "5b6a7c1e-7777-4a5b-8c9d-000000000008";
    const outside = {
      ...shopOrder,
      totalPence: shopOrder.totalPence - shopOrder.delivery.grossPence + 6_000,
      delivery: {
        scope: "outside_uk" as const,
        label: "Delivery outside the UK",
        grossPence: 6_000,
        vatPence: null,
      },
    };
    const credited = projectShopRefundSettled({
      order: outside,
      refunds: [
        {
          refundId,
          amountPence: outside.totalPence,
          refundedOn: "2026-11-13",
          orderLineId: null,
          settledOutside: false,
        },
      ],
      refundId,
      registered: [],
    });
    if (!credited.ok) throw new Error(credited.refusal.message);
    const note = credited.value.documents.find(
      (d) => d.kind === "credit_note" && d.reference.endsWith("-delivery"),
    ) as AccountingDocument;
    const parked: StoredAccountingDocument = {
      ...stored(note, parkedRecord("credit_note", note.reference, "vat_on_outside_uk_delivery")),
      product: "shop",
      legalEntity: "london_art_exchange",
    };
    const { service, applied, audits } = setUp([parked]);
    expect(await service.release(ask(parked))).toMatchObject({
      ok: false,
      refusal: "unresolved",
      message: expect.stringMatching(/outside-UK delivery/),
    });
    expect(applied).toEqual([]);
    expect(audits).toEqual([]);
  });
});
