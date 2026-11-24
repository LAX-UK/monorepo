import type { Database } from "@auction/db";
import {
  shopArtist,
  shopArtwork,
  shopDeliveryQuote,
  shopEdition,
  shopFulfilment,
  shopGeneralEnquiry,
  shopOrder,
  shopOrderLine,
  shopParty,
  shopProduct,
  shopProductVariant,
  shopRefund,
} from "@auction/db/schema";
import {
  type EditionFactsSnapshot,
  FRAMING_GLAZING_LABELS,
  FRAMING_MOUNT_LABELS,
  type FramingGlazing,
  type FramingMount,
  SHOP_FULFILMENT_STATUSES,
  SHOP_ORDER_STATUSES,
  type ShopFulfilmentStatus,
  type ShopOrderStatus,
  parseFramingOrderSnapshot,
} from "@auction/shop-domain";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { describeOrderLineEdition } from "../application/order-line-edition.js";
import { printThenFrame } from "../application/order-line-order.js";
import type {
  ListOrdersResult,
  OrderDeliveryQuoteRecord,
  OrderLineRecord,
  OrderProgressRecord,
  OrderReader,
  OrderRecord,
  OrderRefundRecord,
  ShopDeliveryAddressRecord,
} from "../application/ports/commerce.ports.js";
import { MAX_ORDER_LIST_LIMIT } from "../application/ports/commerce.ports.js";
import { liveEditionSnapshots } from "./edition-snapshot-source.js";
import { readShopCustomerContact } from "./resolve-shop-user-email.js";

function deliveryAddressFromOrder(
  order: typeof shopOrder.$inferSelect,
): ShopDeliveryAddressRecord | null {
  if (
    !order.deliveryLine1 ||
    !order.deliveryCity ||
    !order.deliveryPostcode ||
    !order.deliveryCountry
  ) {
    return null;
  }
  return {
    ...(order.deliveryRecipientName ? { recipientName: order.deliveryRecipientName } : {}),
    line1: order.deliveryLine1,
    ...(order.deliveryLine2 ? { line2: order.deliveryLine2 } : {}),
    city: order.deliveryCity,
    postcode: order.deliveryPostcode,
    country: order.deliveryCountry,
  };
}

/** The column is an enum, so an unknown value means the schema moved ahead of this code. */
export function parseOrderStatus(value: string): ShopOrderStatus {
  const known = SHOP_ORDER_STATUSES.find((status) => status === value);
  if (!known) {
    throw new Error(`Unknown shop order status "${value}"`);
  }
  return known;
}

function parseFulfilmentStatus(value: string): ShopFulfilmentStatus {
  const known = SHOP_FULFILMENT_STATUSES.find((status) => status === value);
  if (!known) {
    throw new Error(`Unknown shop fulfilment status "${value}"`);
  }
  return known;
}

/** Statuses in which a paid order still holds its editions. */
const HOLDING_STATUSES: ReadonlySet<ShopOrderStatus> = new Set(["paid", "partially_refunded"]);

/** What a line needs to describe its print once the order's state is known. */
export type LineEditionBasis = {
  /** The run and facts kept at payment; null before payment and on older orders. */
  snapshot: unknown;
  /** Today's run and facts, read only for a print line with no snapshot. */
  live: EditionFactsSnapshot | undefined;
  proofNumber: number | null;
};

export type LineRow = Omit<
  OrderLineRecord,
  "editionNumber" | "editionSummary" | "editionInvoiceDetail" | "framingFor" | "framingForLineId"
> & {
  orderId: string;
  editionNumber: number | null;
  /** For a frame, the print it goes with; the buyer is told its number only while they hold it. */
  framingParent: { lineId: string; title: string; editionNumber: number | null } | null;
  releasedAt: Date | null;
  editionBasis: LineEditionBasis;
};

export type OrderExtras = {
  lines: LineRow[];
  refunds: Array<OrderRefundRecord & { orderLineId: string | null }>;
  progress: OrderProgressRecord | null;
  problemReports: Date[];
  deliveryQuote: OrderDeliveryQuoteRecord | null;
};

/**
 * A print is the shopper's only while the order is paid and still holds it: the line was not
 * released and has not been refunded in full. Only then is its number theirs to be shown.
 */
export function holdsPrint(
  status: ShopOrderStatus,
  line: Pick<LineRow, "orderLineId" | "releasedAt" | "unitPricePence">,
  refunds: OrderExtras["refunds"],
): boolean {
  if (line.releasedAt !== null || !HOLDING_STATUSES.has(status)) return false;
  const refundedOnLine = refunds
    .filter((refund) => refund.status === "succeeded" && refund.orderLineId === line.orderLineId)
    .reduce((sum, refund) => sum + refund.amountPence, 0);
  return !(refundedOnLine >= line.unitPricePence && line.unitPricePence > 0);
}

export function visibleEditionNumber(
  status: ShopOrderStatus,
  line: LineRow,
  refunds: OrderExtras["refunds"],
): number | null {
  if (line.editionNumber === null) return null;
  return holdsPrint(status, line, refunds) ? line.editionNumber : null;
}

function orderRowToRecord(order: typeof shopOrder.$inferSelect, extras: OrderExtras): OrderRecord {
  const status = parseOrderStatus(order.status);
  const refunds = extras.refunds.map(({ orderLineId: _line, ...refund }) => refund);
  return {
    orderId: order.id,
    reference: order.reference,
    invoiceNumber: order.invoiceNumber,
    status,
    fulfilment: order.fulfilment,
    merchandiseSubtotalPence: order.merchandiseSubtotalPence,
    framingSubtotalPence: order.framingSubtotalPence,
    fulfilmentSurchargePence: order.fulfilmentSurchargePence,
    fulfilmentVatPence: order.fulfilmentVatPence,
    totalPence: order.totalPence,
    refundedPence: refunds
      .filter((refund) => refund.status === "succeeded")
      .reduce((sum, refund) => sum + refund.amountPence, 0),
    lines: extras.lines.map((line) => {
      const {
        orderId: _order,
        releasedAt: _released,
        editionBasis,
        framingParent,
        ...record
      } = line;
      const holds = holdsPrint(status, line, extras.refunds);
      const parentLine = framingParent
        ? extras.lines.find((candidate) => candidate.orderLineId === framingParent.lineId)
        : undefined;
      // "Tide line, no. 7": the number follows the same rule as the print's own line.
      const parentHeld = parentLine ? holdsPrint(status, parentLine, extras.refunds) : false;
      const described = describeOrderLineEdition({
        ...editionBasis,
        holdsPrint: holds,
        editionNumber: line.editionNumber,
      });
      return {
        ...record,
        editionNumber: holds ? line.editionNumber : null,
        editionSummary: described?.summary ?? null,
        editionInvoiceDetail: described?.invoiceDetail ?? null,
        framingForLineId: framingParent?.lineId ?? null,
        framingFor: framingParent
          ? framingFor({
              artworkTitle: framingParent.title,
              editionNumber: parentHeld ? framingParent.editionNumber : null,
            })
          : null,
      };
    }),
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    checkoutExpiresAt: order.checkoutExpiresAt,
    soldInGallery: order.salesChannel === "gallery",
    refundPeriodEndsAt: order.refundPeriodEndsAt,
    deliveryAddress: deliveryAddressFromOrder(order),
    progress: extras.progress,
    refunds,
    problemReports: extras.problemReports,
    deliveryQuote: extras.deliveryQuote,
  };
}

const editionSize = sql<number | null>`(
  select nullif(count(*), 0)::int from ${shopEdition} where ${shopEdition.artworkId} = ${shopOrderLine.artworkId}
)`;

function framingParent(
  parentLineId: string | null,
  parents: ReadonlyMap<string, { artworkTitle: string | null; editionNumber: number | null }>,
): LineRow["framingParent"] {
  const parent = parentLineId ? parents.get(parentLineId) : undefined;
  if (!parentLineId || !parent?.artworkTitle) return null;
  return { lineId: parentLineId, title: parent.artworkTitle, editionNumber: parent.editionNumber };
}

/** "Tide line, no. 7": the print a frame goes with. */
function framingFor(
  parent: { artworkTitle: string | null; editionNumber: number | null } | undefined,
): string | null {
  if (!parent?.artworkTitle) return null;
  return parent.editionNumber === null
    ? parent.artworkTitle
    : `${parent.artworkTitle}, no. ${parent.editionNumber}`;
}

/** What the frame is made of, from the options kept when it was sold. */
function framingDetail(snapshot: unknown): string | null {
  const { mount, glazing } = parseFramingOrderSnapshot(snapshot);
  const parts = [
    FRAMING_MOUNT_LABELS[mount as FramingMount],
    FRAMING_GLAZING_LABELS[glazing as FramingGlazing],
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

async function fetchLinesByOrderIds(
  db: Database,
  orderIds: string[],
): Promise<Map<string, LineRow[]>> {
  if (orderIds.length === 0) return new Map();
  const lineRows = await db
    .select({
      orderId: shopOrderLine.orderId,
      orderLineId: shopOrderLine.id,
      artworkSlug: shopArtwork.slug,
      artworkTitle: shopArtwork.title,
      artistName: shopParty.displayName,
      productVariantId: shopOrderLine.productVariantId,
      productSlug: shopProduct.slug,
      productTitle: shopProduct.title,
      variantSku: shopProductVariant.sku,
      editionNumber: shopOrderLine.editionNumber,
      editionSize,
      artworkId: shopOrderLine.artworkId,
      editionSnapshot: shopOrderLine.editionFactsSnapshot,
      proofNumber: shopEdition.proofNumber,
      unitPricePence: shopOrderLine.unitPricePence,
      kind: shopOrderLine.kind,
      framingSnapshot: shopOrderLine.framingSnapshot,
      framingForLineId: shopOrderLine.framingForLineId,
      vatRateBp: shopOrderLine.vatRateBp,
      vatPence: shopOrderLine.vatPence,
      imageUrl: shopArtwork.primaryImageUrl,
      releasedAt: shopOrderLine.releasedAt,
      createdAt: shopOrderLine.createdAt,
    })
    .from(shopOrderLine)
    .leftJoin(shopEdition, eq(shopOrderLine.editionId, shopEdition.id))
    .leftJoin(shopArtwork, eq(shopOrderLine.artworkId, shopArtwork.id))
    .leftJoin(shopArtist, eq(shopArtwork.artistId, shopArtist.id))
    .leftJoin(shopParty, eq(shopArtist.partyId, shopParty.id))
    .leftJoin(shopProductVariant, eq(shopOrderLine.productVariantId, shopProductVariant.id))
    .leftJoin(shopProduct, eq(shopProductVariant.productId, shopProduct.id))
    .where(inArray(shopOrderLine.orderId, orderIds))
    .orderBy(shopOrderLine.createdAt, shopOrderLine.id);
  // Today's facts are read only for print lines that were not snapshotted at payment.
  const live = await liveEditionSnapshots(
    db,
    lineRows.flatMap((row) =>
      row.artworkId && row.editionSnapshot === null && row.productVariantId === null
        ? [row.artworkId]
        : [],
    ),
  );
  const parents = new Map(lineRows.map((row) => [row.orderLineId, row]));
  const ordered = printThenFrame(lineRows, (row) => ({
    id: row.orderLineId,
    createdAt: row.createdAt,
    framingForLineId: row.framingForLineId,
  }));
  const linesByOrder = new Map<string, LineRow[]>();
  for (const {
    createdAt: _created,
    artworkId,
    editionSnapshot,
    proofNumber,
    framingSnapshot,
    framingForLineId,
    kind,
    ...line
  } of ordered) {
    const bucket = linesByOrder.get(line.orderId) ?? [];
    bucket.push({
      ...line,
      kind: kind === "framing" ? "framing" : "goods",
      framingName: kind === "framing" ? parseFramingOrderSnapshot(framingSnapshot).name : null,
      framingParent: framingParent(framingForLineId, parents),
      framingDetail: kind === "framing" ? framingDetail(framingSnapshot) : null,
      // A frame is shown with the print it goes with, so the list reads as one piece.
      ...(framingForLineId ? { imageUrl: parents.get(framingForLineId)?.imageUrl ?? null } : {}),
      artistName: line.artistName?.trim() || null,
      editionSize: line.editionSize === null ? null : Number(line.editionSize),
      editionBasis: {
        snapshot: editionSnapshot,
        live: artworkId ? live.get(artworkId) : undefined,
        proofNumber,
      },
    });
    linesByOrder.set(line.orderId, bucket);
  }
  return linesByOrder;
}

async function fetchRefundsByOrderIds(
  db: Database,
  orderIds: string[],
): Promise<Map<string, OrderExtras["refunds"]>> {
  if (orderIds.length === 0) return new Map();
  const rows = await db
    .select({
      orderId: shopRefund.orderId,
      orderLineId: shopRefund.orderLineId,
      amountPence: shopRefund.amountPence,
      source: shopRefund.source,
      status: shopRefund.status,
      createdAt: shopRefund.createdAt,
      updatedAt: shopRefund.updatedAt,
    })
    .from(shopRefund)
    .where(
      and(
        inArray(shopRefund.orderId, orderIds),
        inArray(shopRefund.status, ["pending", "succeeded"]),
      ),
    )
    .orderBy(shopRefund.createdAt, shopRefund.id);
  const byOrder = new Map<string, OrderExtras["refunds"]>();
  for (const row of rows) {
    const bucket = byOrder.get(row.orderId) ?? [];
    const succeeded = row.status === "succeeded";
    bucket.push({
      orderLineId: row.orderLineId,
      amountPence: row.amountPence,
      source: row.source,
      status: succeeded ? "succeeded" : "pending",
      requestedAt: row.createdAt,
      // A refund row changes for the last time when Stripe confirms it.
      refundedAt: succeeded ? row.updatedAt : null,
    });
    byOrder.set(row.orderId, bucket);
  }
  return byOrder;
}

async function fetchProgressByOrderIds(
  db: Database,
  orderIds: string[],
): Promise<Map<string, OrderProgressRecord>> {
  if (orderIds.length === 0) return new Map();
  const rows = await db
    .select({
      orderId: shopFulfilment.orderId,
      status: shopFulfilment.status,
      carrier: shopFulfilment.carrier,
      trackingNumber: shopFulfilment.trackingNumber,
      productionStartedAt: shopFulfilment.productionStartedAt,
      dispatchedAt: shopFulfilment.dispatchedAt,
      readyForCollectionAt: shopFulfilment.readyForCollectionAt,
      possessionAt: shopFulfilment.possessionAt,
      cancelledAt: shopFulfilment.cancelledAt,
    })
    .from(shopFulfilment)
    .where(inArray(shopFulfilment.orderId, orderIds));
  return new Map(
    rows.map(({ orderId, status, carrier, trackingNumber, ...dates }) => [
      orderId,
      {
        status: parseFulfilmentStatus(status),
        carrier: carrier?.trim() || null,
        trackingNumber: trackingNumber?.trim() || null,
        ...dates,
      },
    ]),
  );
}

/**
 * When the buyer reported problems on these orders: their own reports in the enquiry inbox,
 * named by the order reference.
 */
async function fetchProblemReports(
  db: Database,
  orders: Array<typeof shopOrder.$inferSelect>,
): Promise<Map<string, Date[]>> {
  const subjects = [...new Set(orders.map((order) => order.identitySubjectId))];
  const references = orders.map((order) => order.reference);
  if (references.length === 0) return new Map();
  const rows = await db
    .select({ reference: shopGeneralEnquiry.contextSlug, createdAt: shopGeneralEnquiry.createdAt })
    .from(shopGeneralEnquiry)
    .where(
      and(
        eq(shopGeneralEnquiry.topic, "order_problem"),
        inArray(shopGeneralEnquiry.contextSlug, references),
        inArray(shopGeneralEnquiry.identitySubjectId, subjects),
      ),
    )
    .orderBy(shopGeneralEnquiry.createdAt);
  const byReference = new Map<string, Date[]>();
  for (const row of rows) {
    if (!row.reference) continue;
    byReference.set(row.reference, [...(byReference.get(row.reference) ?? []), row.createdAt]);
  }
  return byReference;
}

/** The delivery quotes still in play on these orders, for the buyer's order page. */
async function fetchDeliveryQuotes(
  db: Database,
  orders: Array<typeof shopOrder.$inferSelect>,
  paymentOpen: boolean,
): Promise<Map<string, OrderDeliveryQuoteRecord>> {
  const ids = orders
    .filter((order) => order.fulfilment === "international_quotation")
    .map((order) => order.id);
  if (ids.length === 0) return new Map();
  const rows = await db
    .select()
    .from(shopDeliveryQuote)
    .where(
      and(
        inArray(shopDeliveryQuote.orderId, ids),
        inArray(shopDeliveryQuote.status, ["requested", "quoted", "accepted"]),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.orderId,
      {
        status: row.status as OrderDeliveryQuoteRecord["status"],
        country: row.destinationCountry,
        pricePence: row.quotedPricePence,
        carrier: row.quotedCarrier,
        service: row.quotedService,
        leadTimeNote: row.quotedLeadTimeNote,
        holdUntil: row.holdUntil,
        paymentOpen,
      },
    ]),
  );
}

async function hydrateOrders(
  db: Database,
  orders: Array<typeof shopOrder.$inferSelect>,
  paymentOpen: boolean,
): Promise<OrderRecord[]> {
  const ids = orders.map((order) => order.id);
  const [linesByOrder, refundsByOrder, progressByOrder, reportsByReference, quotesByOrder] =
    await Promise.all([
      fetchLinesByOrderIds(db, ids),
      fetchRefundsByOrderIds(db, ids),
      fetchProgressByOrderIds(db, ids),
      fetchProblemReports(db, orders),
      fetchDeliveryQuotes(db, orders, paymentOpen),
    ]);
  return orders.map((order) =>
    orderRowToRecord(order, {
      lines: linesByOrder.get(order.id) ?? [],
      refunds: refundsByOrder.get(order.id) ?? [],
      progress: progressByOrder.get(order.id) ?? null,
      problemReports: reportsByReference.get(order.reference) ?? [],
      deliveryQuote: quotesByOrder.get(order.id) ?? null,
    }),
  );
}

export function createDrizzleOrderRepository(
  db: Database,
  options: { exportPaymentEnabled?: boolean } = {},
): OrderReader {
  const paymentOpen = options.exportPaymentEnabled ?? false;
  return {
    async listOrders(subject, input): Promise<ListOrdersResult> {
      const limit = Math.min(Math.max(input.limit, 1), MAX_ORDER_LIST_LIMIT);
      const cursor = input.cursor ?? null;

      const orders = await db
        .select()
        .from(shopOrder)
        .where(
          and(
            eq(shopOrder.identitySubjectId, subject),
            cursor
              ? or(
                  lt(shopOrder.createdAt, cursor.createdAt),
                  and(eq(shopOrder.createdAt, cursor.createdAt), lt(shopOrder.id, cursor.id)),
                )
              : undefined,
          ),
        )
        .orderBy(desc(shopOrder.createdAt), desc(shopOrder.id))
        .limit(limit + 1);

      const hasMore = orders.length > limit;
      const page = hasMore ? orders.slice(0, limit) : orders;
      if (page.length === 0) return { items: [] };

      const items = await hydrateOrders(db, page, paymentOpen);
      const last = page.at(-1);
      if (hasMore && last) {
        return {
          items,
          nextCursor: { createdAt: last.createdAt, id: last.id },
        };
      }
      return { items };
    },

    async getOrder(subject, orderId) {
      const [order] = await db
        .select()
        .from(shopOrder)
        .where(and(eq(shopOrder.id, orderId), eq(shopOrder.identitySubjectId, subject)))
        .limit(1);
      if (!order) return null;
      const [record] = await hydrateOrders(db, [order], paymentOpen);
      return record ?? null;
    },

    getCustomerProfile(subject) {
      return readShopCustomerContact(db, subject);
    },
  };
}
