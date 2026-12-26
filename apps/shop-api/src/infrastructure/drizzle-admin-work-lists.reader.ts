import type { Database } from "@auction/db";
import {
  shopArtwork,
  shopClientAssignment,
  shopDispute,
  shopEdition,
  shopFulfilment,
  shopOrder,
  shopOrderLine,
  shopOriginalSale,
  shopParty,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopSaleAuthorityRequest,
  shopSaleFee,
  shopStockHold,
  shopThirdPartySale,
  shopUserProfile,
} from "@auction/db/schema";
import {
  ADMIN_FULFILMENT_OPEN_STATUSES,
  type AdminDisputeListItem,
  type AdminDisputeListQuery,
  type AdminFulfilmentListQuery,
  type AdminOriginalSaleListQuery,
  type AdminPayoutListQuery,
  type AdminSaleAuthorityRequestListQuery,
  type AdminThirdPartySaleListQuery,
} from "@auction/shop-contracts";
import {
  type SQL,
  and,
  asc,
  count,
  eq,
  exists,
  ilike,
  inArray,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { alias } from "drizzle-orm/pg-core";
import { decodeCatalogueCursor } from "../application/catalogue-cursor.js";
import type {
  AdminFulfilmentListItem,
  AdminOriginalSaleListItem,
  AdminPayoutListItem,
  AdminSaleAuthorityRequestListItem,
  AdminStockHoldListItem,
  AdminThirdPartySaleListItem,
  StockHoldListInput,
  WorkListResult,
} from "../application/ports/admin-readers.js";
import { describePayoutHolds } from "../domain/payout-holds.js";
import {
  type KeysetDirection,
  keysetAfter,
  orderByMsTimestampId,
  pageOf,
} from "./admin-created-at-keyset.js";
import { containsPattern } from "./drizzle-editorial-search.reader.js";
import { printLabelOf, printLabelSelection } from "./edition-runs/print-label.js";

/*
 * The staff work lists for sales and operations. Each one filters by its views' status, a search
 * and its own filters; sorts by one timestamp with the id as the tiebreaker, in either direction;
 * pages by keyset; and counts its rows per status under every filter except status, so the view
 * tabs add up to the list.
 */

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

export function resolveWorkListLimit(limit: number | undefined): number {
  return Math.min(Math.max(limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
}

/** "created_desc" → the column key and direction; anything unknown reads as `fallback`. */
export function parseSort<K extends string>(
  sort: string | undefined,
  fallback: `${K}_${KeysetDirection}`,
): { key: K; direction: KeysetDirection } {
  const value = sort ?? fallback;
  const at = value.lastIndexOf("_");
  return {
    key: value.slice(0, at) as K,
    direction: value.slice(at + 1) === "asc" ? "asc" : "desc",
  };
}

/** A search term: `contains` matches anywhere, `prefix` the start (for ids staff quote). */
export function searchPatterns(q: string | undefined): { contains: string; prefix: string } | null {
  const trimmed = q?.trim().replace(/^#/, "");
  if (!trimmed) return null;
  const contains = containsPattern(trimmed);
  return { contains, prefix: contains.slice(1) };
}

function idPrefix(column: AnyPgColumn, pattern: string): SQL {
  return sql`${column}::text ILIKE ${pattern}`;
}

export function countsOf(
  rows: readonly { status: string; total: number }[],
): Record<string, number> {
  return Object.fromEntries(rows.map((row) => [row.status, Number(row.total)]));
}

const iso = (value: Date | null | undefined) => value?.toISOString() ?? null;
const clean = (value: string | null | undefined) => value?.trim() || null;

export function createDrizzleAdminWorkListsReader(db: Database) {
  const clientParty = alias(shopParty, "client_party");
  const brokerParty = alias(shopParty, "broker_party");
  const sellerParty = alias(shopParty, "seller_party");
  const buyerParty = alias(shopParty, "buyer_party");

  /** The reasons each of these payouts is held: its own block, its refunds and its order's dispute. */
  async function readPayoutHolds(
    payouts: readonly { id: string; blockedReason: string | null }[],
  ): Promise<Map<string, string[]>> {
    const holds = new Map<string, string[]>();
    if (payouts.length === 0) return holds;
    const ids = payouts.map((payout) => payout.id);
    const [adjustments, disputes] = await Promise.all([
      db
        .select({
          payoutId: shopPayoutRefundAdjustment.payoutId,
          status: shopPayoutRefundAdjustment.status,
        })
        .from(shopPayoutRefundAdjustment)
        .where(inArray(shopPayoutRefundAdjustment.payoutId, ids)),
      // A dispute still `opened` holds the money; one Stripe closed without a ruling has a
      // closing time, and waits for staff.
      db
        .select({
          id: shopPayoutLedger.id,
          closedForReview: sql<boolean>`${shopDispute.closedAt} is not null`,
        })
        .from(shopPayoutLedger)
        .innerJoin(shopOrderLine, eq(shopOrderLine.id, shopPayoutLedger.orderLineId))
        .innerJoin(shopDispute, eq(shopDispute.orderId, shopOrderLine.orderId))
        .where(and(inArray(shopPayoutLedger.id, ids), eq(shopDispute.status, "opened"))),
    ]);
    const statusesByPayout = new Map<string, string[]>();
    for (const { payoutId, status } of adjustments) {
      statusesByPayout.set(payoutId, [...(statusesByPayout.get(payoutId) ?? []), status]);
    }
    const disputed = new Set(disputes.filter((row) => !row.closedForReview).map((row) => row.id));
    const disputeReview = new Set(
      disputes.filter((row) => row.closedForReview).map((row) => row.id),
    );
    for (const payout of payouts) {
      holds.set(
        payout.id,
        describePayoutHolds({
          blockedReason: payout.blockedReason,
          refundAdjustmentStatuses: statusesByPayout.get(payout.id) ?? [],
          openDispute: disputed.has(payout.id),
          disputeClosedForReview: disputeReview.has(payout.id),
        }),
      );
    }
    return holds;
  }

  /** How many refunds on each payout wait for review. */
  async function readRefundsToReview(payoutIds: readonly string[]): Promise<Map<string, number>> {
    if (payoutIds.length === 0) return new Map();
    const rows = await db
      .select({
        payoutId: shopPayoutRefundAdjustment.payoutId,
        total: sql<number>`count(*)::int`,
      })
      .from(shopPayoutRefundAdjustment)
      .where(
        and(
          inArray(shopPayoutRefundAdjustment.payoutId, [...payoutIds]),
          eq(shopPayoutRefundAdjustment.status, "to_review"),
        ),
      )
      .groupBy(shopPayoutRefundAdjustment.payoutId);
    return new Map(rows.map((row) => [row.payoutId, Number(row.total)]));
  }

  return {
    async listFulfilment(
      input: AdminFulfilmentListQuery,
    ): Promise<WorkListResult<AdminFulfilmentListItem>> {
      const limit = resolveWorkListLimit(input.limit);
      const cursor = decodeCatalogueCursor(input.cursor);
      const { direction } = parseSort<"updated">(input.sort, "updated_desc");
      const search = searchPatterns(input.q);
      const open = [...ADMIN_FULFILMENT_OPEN_STATUSES];
      // The stage is a view, like the status: it narrows the rows but not the counts.
      const view = [
        input.stage === "open" ? inArray(shopFulfilment.status, open) : undefined,
        input.stage === "done" ? notInArray(shopFulfilment.status, open) : undefined,
        input.status ? eq(shopFulfilment.status, input.status) : undefined,
      ];
      const filters = [
        input.option ? eq(shopFulfilment.option, input.option) : undefined,
        search
          ? or(
              idPrefix(shopFulfilment.orderId, search.prefix),
              ilike(shopOrder.reference, search.contains),
              ilike(shopFulfilment.trackingNumber, search.contains),
              ilike(shopUserProfile.name, search.contains),
              ilike(shopUserProfile.email, search.contains),
            )
          : undefined,
      ];
      const base = () =>
        db
          .select({
            fulfilment: shopFulfilment,
            paidAt: shopOrder.paidAt,
            orderReference: shopOrder.reference,
            buyerName: shopUserProfile.name,
            buyerEmail: shopUserProfile.email,
          })
          .from(shopFulfilment)
          .innerJoin(shopOrder, eq(shopFulfilment.orderId, shopOrder.id))
          .leftJoin(
            shopUserProfile,
            eq(shopUserProfile.identitySubjectId, shopOrder.identitySubjectId),
          );
      const [rows, countRows] = await Promise.all([
        base()
          .where(
            and(
              ...filters,
              ...view,
              cursor
                ? keysetAfter(shopFulfilment.updatedAt, shopFulfilment.id, cursor, direction)
                : undefined,
            ),
          )
          .orderBy(...orderByMsTimestampId(shopFulfilment.updatedAt, shopFulfilment.id, direction))
          .limit(limit + 1),
        db
          .select({ status: shopFulfilment.status, total: count() })
          .from(shopFulfilment)
          .innerJoin(shopOrder, eq(shopFulfilment.orderId, shopOrder.id))
          .leftJoin(
            shopUserProfile,
            eq(shopUserProfile.identitySubjectId, shopOrder.identitySubjectId),
          )
          .where(and(...filters))
          .groupBy(shopFulfilment.status),
      ]);
      return {
        ...pageOf(
          rows,
          limit,
          (row) => ({ createdAt: row.fulfilment.updatedAt, id: row.fulfilment.id }),
          ({ fulfilment, paidAt, orderReference, buyerName, buyerEmail }) => ({
            fulfilmentId: fulfilment.id,
            orderId: fulfilment.orderId,
            orderReference,
            status: fulfilment.status,
            option: fulfilment.option,
            carrier: fulfilment.carrier,
            trackingNumber: fulfilment.trackingNumber,
            updatedAt: fulfilment.updatedAt.toISOString(),
            possessionAt: iso(fulfilment.possessionAt),
            paidAt: iso(paidAt),
            buyerName: clean(buyerName),
            buyerEmail: clean(buyerEmail),
          }),
        ),
        counts: countsOf(countRows),
      };
    },

    async listPayouts(input: AdminPayoutListQuery): Promise<WorkListResult<AdminPayoutListItem>> {
      const limit = resolveWorkListLimit(input.limit);
      const cursor = decodeCatalogueCursor(input.cursor);
      const { key, direction } = parseSort<"due" | "created">(input.sort, "due_asc");
      const sortColumn =
        key === "created" ? shopPayoutLedger.createdAt : shopPayoutLedger.payoutDueAt;
      const search = searchPatterns(input.q);
      // Rows with a refund waiting for review, and paid payouts the artist owes money back on.
      const toReview = exists(
        db
          .select({ one: sql`1` })
          .from(shopPayoutRefundAdjustment)
          .where(
            and(
              eq(shopPayoutRefundAdjustment.payoutId, shopPayoutLedger.id),
              eq(shopPayoutRefundAdjustment.status, "to_review"),
            ),
          ),
      );
      const owedBack = and(
        eq(shopPayoutLedger.status, "paid"),
        eq(shopPayoutLedger.blockedReason, "clawback"),
      );
      const filters = [
        input.source ? eq(shopPayoutLedger.source, input.source) : undefined,
        search
          ? or(
              ilike(shopParty.displayName, search.contains),
              idPrefix(shopPayoutLedger.id, search.prefix),
              ilike(shopPayoutLedger.paidReference, search.contains),
            )
          : undefined,
      ];
      const [rows, countRows, [viewCounts]] = await Promise.all([
        db
          .select({ payout: shopPayoutLedger, ownerDisplayName: shopParty.displayName })
          .from(shopPayoutLedger)
          .innerJoin(shopParty, eq(shopPayoutLedger.ownerPartyId, shopParty.id))
          .where(
            and(
              ...filters,
              input.status ? eq(shopPayoutLedger.status, input.status) : undefined,
              input.hold === "refund_review" ? toReview : undefined,
              input.hold === "owed_back" ? owedBack : undefined,
              cursor ? keysetAfter(sortColumn, shopPayoutLedger.id, cursor, direction) : undefined,
            ),
          )
          .orderBy(...orderByMsTimestampId(sortColumn, shopPayoutLedger.id, direction))
          .limit(limit + 1),
        db
          .select({ status: shopPayoutLedger.status, total: count() })
          .from(shopPayoutLedger)
          .innerJoin(shopParty, eq(shopPayoutLedger.ownerPartyId, shopParty.id))
          .where(and(...filters))
          .groupBy(shopPayoutLedger.status),
        db
          .select({
            refundReview: sql<number>`count(*) filter (where ${toReview})::int`,
            owedBack: sql<number>`count(*) filter (where ${owedBack})::int`,
          })
          .from(shopPayoutLedger)
          .innerJoin(shopParty, eq(shopPayoutLedger.ownerPartyId, shopParty.id))
          .where(and(...filters)),
      ]);
      const holdsByPayout = await readPayoutHolds(rows.map(({ payout }) => payout));
      const toReviewByPayout = await readRefundsToReview(rows.map(({ payout }) => payout.id));
      return {
        ...pageOf(
          rows,
          limit,
          ({ payout }) => ({
            createdAt: key === "created" ? payout.createdAt : payout.payoutDueAt,
            id: payout.id,
          }),
          ({ payout, ownerDisplayName }) => ({
            payoutId: payout.id,
            ownerPartyId: payout.ownerPartyId,
            ownerDisplayName,
            source: payout.source,
            grossPence: payout.grossPence,
            deductionsPence: payout.deductionsPence,
            refundedPence: payout.refundedPence,
            netPence: payout.netPence,
            status: payout.status,
            payoutDueAt: payout.payoutDueAt.toISOString(),
            paidAt: iso(payout.paidAt),
            refundsToReview: toReviewByPayout.get(payout.id) ?? 0,
            holds: holdsByPayout.get(payout.id) ?? [],
            paidReference: payout.paidReference ?? null,
            createdAt: payout.createdAt.toISOString(),
          }),
        ),
        counts: {
          ...countsOf(countRows),
          refund_review: Number(viewCounts?.refundReview ?? 0),
          owed_back: Number(viewCounts?.owedBack ?? 0),
        },
      };
    },

    async listStockHolds(
      input: StockHoldListInput,
    ): Promise<WorkListResult<AdminStockHoldListItem>> {
      const limit = resolveWorkListLimit(input.limit);
      const cursor = decodeCatalogueCursor(input.cursor);
      const { key, direction } = parseSort<"created" | "expires">(input.sort, "created_desc");
      const sortColumn = key === "expires" ? shopStockHold.expiresAt : shopStockHold.createdAt;
      const search = searchPatterns(input.q);
      const brokerSubjectId = input.brokerSubjectId?.trim();
      const filters = [
        // A broker sees only the holds for the clients assigned to them.
        brokerSubjectId
          ? exists(
              db
                .select({ one: sql`1` })
                .from(shopClientAssignment)
                .where(
                  and(
                    eq(shopClientAssignment.clientPartyId, shopStockHold.clientPartyId),
                    eq(shopClientAssignment.brokerSubjectId, brokerSubjectId),
                  ),
                ),
            )
          : undefined,
        search
          ? or(
              ilike(shopArtwork.title, search.contains),
              ilike(clientParty.displayName, search.contains),
            )
          : undefined,
      ];
      const [rows, countRows] = await Promise.all([
        db
          .select({
            hold: shopStockHold,
            artworkTitle: shopArtwork.title,
            print: printLabelSelection,
            clientName: clientParty.displayName,
            brokerName: brokerParty.displayName,
          })
          .from(shopStockHold)
          .innerJoin(shopEdition, eq(shopStockHold.editionId, shopEdition.id))
          .innerJoin(shopArtwork, eq(shopEdition.artworkId, shopArtwork.id))
          .innerJoin(clientParty, eq(shopStockHold.clientPartyId, clientParty.id))
          .leftJoin(brokerParty, eq(shopStockHold.brokerPartyId, brokerParty.id))
          .where(
            and(
              ...filters,
              input.status ? eq(shopStockHold.status, input.status) : undefined,
              cursor ? keysetAfter(sortColumn, shopStockHold.id, cursor, direction) : undefined,
            ),
          )
          .orderBy(...orderByMsTimestampId(sortColumn, shopStockHold.id, direction))
          .limit(limit + 1),
        db
          .select({ status: shopStockHold.status, total: count() })
          .from(shopStockHold)
          .innerJoin(shopEdition, eq(shopStockHold.editionId, shopEdition.id))
          .innerJoin(shopArtwork, eq(shopEdition.artworkId, shopArtwork.id))
          .innerJoin(clientParty, eq(shopStockHold.clientPartyId, clientParty.id))
          .where(and(...filters))
          .groupBy(shopStockHold.status),
      ]);
      return {
        ...pageOf(
          rows,
          limit,
          ({ hold }) => ({
            createdAt: key === "expires" ? hold.expiresAt : hold.createdAt,
            id: hold.id,
          }),
          ({ hold, artworkTitle, print, clientName, brokerName }) => ({
            holdId: hold.id,
            editionId: hold.editionId,
            artworkTitle,
            printLabel: printLabelOf(print),
            status: hold.status,
            expiresAt: hold.expiresAt.toISOString(),
            brokerPartyId: hold.brokerPartyId,
            clientPartyId: hold.clientPartyId,
            clientName,
            brokerName: brokerName ?? null,
            note: clean(hold.note),
            createdAt: hold.createdAt.toISOString(),
          }),
        ),
        counts: countsOf(countRows),
      };
    },

    async listThirdPartySales(
      input: AdminThirdPartySaleListQuery,
    ): Promise<WorkListResult<AdminThirdPartySaleListItem>> {
      const limit = resolveWorkListLimit(input.limit);
      const cursor = decodeCatalogueCursor(input.cursor);
      const { direction } = parseSort<"created">(input.sort, "created_desc");
      const search = searchPatterns(input.q);
      const filters = [
        input.fee === "pending"
          ? exists(
              db
                .select({ one: sql`1` })
                .from(shopSaleFee)
                .where(
                  and(
                    eq(shopSaleFee.thirdPartySaleId, shopThirdPartySale.id),
                    eq(shopSaleFee.status, "pending"),
                  ),
                ),
            )
          : undefined,
        search
          ? or(
              ilike(shopArtwork.title, search.contains),
              ilike(sellerParty.displayName, search.contains),
              ilike(buyerParty.displayName, search.contains),
            )
          : undefined,
      ];
      const [rows, countRows] = await Promise.all([
        db
          .select({
            sale: shopThirdPartySale,
            artworkTitle: shopArtwork.title,
            print: printLabelSelection,
            sellerName: sellerParty.displayName,
            buyerName: buyerParty.displayName,
          })
          .from(shopThirdPartySale)
          .innerJoin(shopEdition, eq(shopThirdPartySale.editionId, shopEdition.id))
          .innerJoin(shopArtwork, eq(shopEdition.artworkId, shopArtwork.id))
          .innerJoin(sellerParty, eq(shopThirdPartySale.sellerPartyId, sellerParty.id))
          .innerJoin(buyerParty, eq(shopThirdPartySale.buyerPartyId, buyerParty.id))
          .where(
            and(
              ...filters,
              input.status ? eq(shopThirdPartySale.status, input.status) : undefined,
              cursor
                ? keysetAfter(
                    shopThirdPartySale.createdAt,
                    shopThirdPartySale.id,
                    cursor,
                    direction,
                  )
                : undefined,
            ),
          )
          .orderBy(
            ...orderByMsTimestampId(shopThirdPartySale.createdAt, shopThirdPartySale.id, direction),
          )
          .limit(limit + 1),
        db
          .select({ status: shopThirdPartySale.status, total: count() })
          .from(shopThirdPartySale)
          .innerJoin(shopEdition, eq(shopThirdPartySale.editionId, shopEdition.id))
          .innerJoin(shopArtwork, eq(shopEdition.artworkId, shopArtwork.id))
          .innerJoin(sellerParty, eq(shopThirdPartySale.sellerPartyId, sellerParty.id))
          .innerJoin(buyerParty, eq(shopThirdPartySale.buyerPartyId, buyerParty.id))
          .where(and(...filters))
          .groupBy(shopThirdPartySale.status),
      ]);
      const page = pageOf(
        rows,
        limit,
        ({ sale }) => ({ createdAt: sale.createdAt, id: sale.id }),
        (row) => row,
      );
      const feeRows = page.items.length
        ? await db
            .select()
            .from(shopSaleFee)
            .where(
              inArray(
                shopSaleFee.thirdPartySaleId,
                page.items.map(({ sale }) => sale.id),
              ),
            )
            .orderBy(asc(shopSaleFee.createdAt), asc(shopSaleFee.id))
        : [];
      return {
        items: page.items.map(({ sale, artworkTitle, print, sellerName, buyerName }) => ({
          saleId: sale.id,
          editionId: sale.editionId,
          artworkTitle,
          printLabel: printLabelOf(print),
          status: sale.status,
          grossPence: sale.grossPence,
          recordedAt: iso(sale.recordedAt),
          fees: feeRows
            .filter((fee) => fee.thirdPartySaleId === sale.id)
            .map((fee) => ({
              feeId: fee.id,
              label: fee.label,
              amountPence: fee.amountPence,
              status: fee.status,
            })),
          sellerName,
          buyerName,
          createdAt: sale.createdAt.toISOString(),
        })),
        nextCursor: page.nextCursor,
        counts: countsOf(countRows),
      };
    },

    async listOriginalSales(
      input: AdminOriginalSaleListQuery,
    ): Promise<WorkListResult<AdminOriginalSaleListItem>> {
      const limit = resolveWorkListLimit(input.limit);
      const cursor = decodeCatalogueCursor(input.cursor);
      const { direction } = parseSort<"created">(input.sort, "created_desc");
      const search = searchPatterns(input.q);
      const filters = [
        search
          ? or(
              ilike(shopArtwork.title, search.contains),
              ilike(shopParty.displayName, search.contains),
              ilike(shopUserProfile.email, search.contains),
            )
          : undefined,
      ];
      const [rows, countRows] = await Promise.all([
        db
          .select({
            sale: shopOriginalSale,
            artworkTitle: shopArtwork.title,
            buyerName: shopParty.displayName,
            buyerEmail: shopUserProfile.email,
          })
          .from(shopOriginalSale)
          .innerJoin(shopArtwork, eq(shopOriginalSale.artworkId, shopArtwork.id))
          .innerJoin(shopParty, eq(shopOriginalSale.buyerPartyId, shopParty.id))
          .leftJoin(
            shopUserProfile,
            eq(shopUserProfile.identitySubjectId, shopParty.identitySubjectId),
          )
          .where(
            and(
              ...filters,
              input.status ? eq(shopOriginalSale.status, input.status) : undefined,
              cursor
                ? keysetAfter(shopOriginalSale.createdAt, shopOriginalSale.id, cursor, direction)
                : undefined,
            ),
          )
          .orderBy(
            ...orderByMsTimestampId(shopOriginalSale.createdAt, shopOriginalSale.id, direction),
          )
          .limit(limit + 1),
        db
          .select({ status: shopOriginalSale.status, total: count() })
          .from(shopOriginalSale)
          .innerJoin(shopArtwork, eq(shopOriginalSale.artworkId, shopArtwork.id))
          .innerJoin(shopParty, eq(shopOriginalSale.buyerPartyId, shopParty.id))
          .leftJoin(
            shopUserProfile,
            eq(shopUserProfile.identitySubjectId, shopParty.identitySubjectId),
          )
          .where(and(...filters))
          .groupBy(shopOriginalSale.status),
      ]);
      return {
        ...pageOf(
          rows,
          limit,
          ({ sale }) => ({ createdAt: sale.createdAt, id: sale.id }),
          ({ sale, artworkTitle, buyerName, buyerEmail }) => ({
            saleId: sale.id,
            artworkId: sale.artworkId,
            artworkTitle,
            status: sale.status,
            salePricePence: sale.salePricePence,
            createdAt: sale.createdAt.toISOString(),
            buyerName,
            buyerEmail: buyerEmail ?? null,
            reservationExpiresAt: iso(sale.reservationExpiresAt),
          }),
        ),
        counts: countsOf(countRows),
      };
    },

    async listRequests(
      input: AdminSaleAuthorityRequestListQuery,
    ): Promise<WorkListResult<AdminSaleAuthorityRequestListItem>> {
      const limit = resolveWorkListLimit(input.limit);
      const cursor = decodeCatalogueCursor(input.cursor);
      const { direction } = parseSort<"created">(input.sort, "created_desc");
      const search = searchPatterns(input.q);
      const filters = [
        search
          ? or(
              ilike(shopArtwork.title, search.contains),
              ilike(shopParty.displayName, search.contains),
            )
          : undefined,
      ];
      const [rows, countRows] = await Promise.all([
        db
          .select({
            request: shopSaleAuthorityRequest,
            artworkTitle: shopArtwork.title,
            ownerDisplayName: shopParty.displayName,
          })
          .from(shopSaleAuthorityRequest)
          .innerJoin(shopArtwork, eq(shopSaleAuthorityRequest.artworkId, shopArtwork.id))
          .innerJoin(shopParty, eq(shopSaleAuthorityRequest.ownerPartyId, shopParty.id))
          .where(
            and(
              ...filters,
              input.status ? eq(shopSaleAuthorityRequest.status, input.status) : undefined,
              cursor
                ? keysetAfter(
                    shopSaleAuthorityRequest.createdAt,
                    shopSaleAuthorityRequest.id,
                    cursor,
                    direction,
                  )
                : undefined,
            ),
          )
          .orderBy(
            ...orderByMsTimestampId(
              shopSaleAuthorityRequest.createdAt,
              shopSaleAuthorityRequest.id,
              direction,
            ),
          )
          .limit(limit + 1),
        db
          .select({ status: shopSaleAuthorityRequest.status, total: count() })
          .from(shopSaleAuthorityRequest)
          .innerJoin(shopArtwork, eq(shopSaleAuthorityRequest.artworkId, shopArtwork.id))
          .innerJoin(shopParty, eq(shopSaleAuthorityRequest.ownerPartyId, shopParty.id))
          .where(and(...filters))
          .groupBy(shopSaleAuthorityRequest.status),
      ]);
      return {
        ...pageOf(
          rows,
          limit,
          ({ request }) => ({ createdAt: request.createdAt, id: request.id }),
          ({ request, artworkTitle, ownerDisplayName }) => ({
            requestId: request.id,
            artworkId: request.artworkId,
            artworkTitle,
            ownerPartyId: request.ownerPartyId,
            ownerDisplayName,
            requestedCount: request.requestedCount,
            status: request.status,
            createdAt: request.createdAt.toISOString(),
            note: clean(request.note),
            declineReason: clean(request.declineReason),
            handledAt: iso(request.handledAt),
          }),
        ),
        counts: countsOf(countRows),
      };
    },

    async listDisputes(
      input: AdminDisputeListQuery,
    ): Promise<WorkListResult<AdminDisputeListItem>> {
      const limit = resolveWorkListLimit(input.limit);
      const cursor = decodeCatalogueCursor(input.cursor);
      const { direction } = parseSort<"opened">(input.sort, "opened_desc");
      const search = searchPatterns(input.q);
      const filters = [
        search
          ? or(
              idPrefix(shopDispute.orderId, search.prefix),
              ilike(shopOrder.reference, search.contains),
              ilike(shopDispute.stripeDisputeId, search.contains),
              ilike(shopUserProfile.name, search.contains),
              ilike(shopUserProfile.email, search.contains),
            )
          : undefined,
      ];
      const [rows, countRows] = await Promise.all([
        db
          .select({
            dispute: shopDispute,
            orderReference: shopOrder.reference,
            buyerName: shopUserProfile.name,
            buyerEmail: shopUserProfile.email,
          })
          .from(shopDispute)
          .innerJoin(shopOrder, eq(shopDispute.orderId, shopOrder.id))
          .leftJoin(
            shopUserProfile,
            eq(shopUserProfile.identitySubjectId, shopOrder.identitySubjectId),
          )
          .where(
            and(
              ...filters,
              input.status ? eq(shopDispute.status, input.status) : undefined,
              cursor
                ? keysetAfter(shopDispute.openedAt, shopDispute.id, cursor, direction)
                : undefined,
            ),
          )
          .orderBy(...orderByMsTimestampId(shopDispute.openedAt, shopDispute.id, direction))
          .limit(limit + 1),
        db
          .select({ status: shopDispute.status, total: count() })
          .from(shopDispute)
          .innerJoin(shopOrder, eq(shopDispute.orderId, shopOrder.id))
          .leftJoin(
            shopUserProfile,
            eq(shopUserProfile.identitySubjectId, shopOrder.identitySubjectId),
          )
          .where(and(...filters))
          .groupBy(shopDispute.status),
      ]);
      return {
        ...pageOf(
          rows,
          limit,
          ({ dispute }) => ({ createdAt: dispute.openedAt, id: dispute.id }),
          ({ dispute, orderReference, buyerName, buyerEmail }) => ({
            disputeId: dispute.id,
            orderId: dispute.orderId,
            orderReference,
            stripeDisputeId: dispute.stripeDisputeId,
            status: dispute.status,
            amountPence: dispute.amountPence,
            openedAt: dispute.openedAt.toISOString(),
            closedAt: iso(dispute.closedAt),
            buyerName: clean(buyerName),
            buyerEmail: clean(buyerEmail),
          }),
        ),
        counts: countsOf(countRows),
      };
    },
  };
}
