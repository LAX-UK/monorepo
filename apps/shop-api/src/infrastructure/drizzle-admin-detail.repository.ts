import type { Database } from "@auction/db";
import {
  shopAdminAudit,
  shopArtist,
  shopArtwork,
  shopEdition,
  shopFramingTask,
  shopFulfilment,
  shopGuestCustomer,
  shopOrder,
  shopOrderLine,
  shopParty,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopProduct,
  shopProductVariant,
  shopProductionTask,
  shopRefund,
  shopReturn,
  shopSaleAuthorityGrant,
  shopSaleAuthorityRequest,
  shopUserProfile,
} from "@auction/db/schema";
import type {
  AdminArtistDetail,
  AdminClientDetail,
  AdminOrderDetail,
} from "@auction/shop-contracts";
import {
  isHeldOutOfCheckoutSweep,
  parseFramingOrderSnapshot,
  parseFramingTaskStatus,
  printReadyForFraming,
} from "@auction/shop-domain";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { PORTAL_ME_LIST_LIMIT } from "../domain/portal-me-list-limit.js";
import { notFound } from "../errors/shop-api-error.js";
import { readClientCommerce } from "./admin-client-commerce.js";
import { orderBuyer } from "./admin-order-buyer.js";
import { artworkStateSql } from "./artwork-visibility-sql.js";
import { printLabelOf, printLabelSelection } from "./edition-runs/print-label.js";
import { listArtistSalesForArtworkIds } from "./shop-artist-sales-query.js";

const CLIENT_KINDS = ["person", "gallery"] as const;

/** Enough history for an order's page; older entries stay in the global audit log. */
const ORDER_ACTIVITY_LIMIT = 50;

/** The audit row's recorded after-state, when it is a JSON object; anything else is dropped. */
export function parseAuditDetail(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Who closed a failed refund as replaced by another, from the audit entry; null for any other. */
function replacedBy(
  entry: { actorSubjectId: string; createdAt: Date; afterJson: string | null } | undefined,
  status: string,
  names: ReadonlyMap<string, string | null>,
) {
  if (!entry || status !== "cancelled") return null;
  const detail = parseAuditDetail(entry.afterJson);
  const refundId = detail?.replacedByRefundId;
  if (typeof refundId !== "string") return null;
  const amount = detail?.replacedByAmountPence;
  const createdAt = detail?.replacedByCreatedAt;
  const note = detail?.note;
  return {
    refundId,
    amountPence: typeof amount === "number" ? amount : null,
    createdAt: typeof createdAt === "string" ? createdAt : null,
    note: typeof note === "string" ? note : null,
    at: entry.createdAt.toISOString(),
    byName: names.get(entry.actorSubjectId) ?? null,
  };
}

export function createDrizzleAdminDetailReaders(db: Database) {
  return {
    async getClientDetail(partyId: string): Promise<AdminClientDetail> {
      const [party] = await db.select().from(shopParty).where(eq(shopParty.id, partyId)).limit(1);
      if (!party || !CLIENT_KINDS.includes(party.kind as (typeof CLIENT_KINDS)[number])) {
        throw notFound("Client");
      }

      const editions = await db
        .select({
          editionId: shopEdition.id,
          artworkId: shopArtwork.id,
          artworkSlug: shopArtwork.slug,
          artworkTitle: shopArtwork.title,
          print: printLabelSelection,
          listingStatus: shopEdition.listingStatus,
          custodyStatus: shopEdition.custodyStatus,
        })
        .from(shopEdition)
        .innerJoin(shopArtwork, eq(shopEdition.artworkId, shopArtwork.id))
        .where(eq(shopEdition.ownerPartyId, partyId))
        .orderBy(shopArtwork.title, shopEdition.editionNumber)
        .limit(PORTAL_ME_LIST_LIMIT);

      const ownedArtworkIds = [...new Set(editions.map((row) => row.artworkId))];
      let saleAuthority: AdminClientDetail["saleAuthority"] = [];
      if (ownedArtworkIds.length > 0) {
        const artworks = await db
          .select({
            id: shopArtwork.id,
            slug: shopArtwork.slug,
            title: shopArtwork.title,
          })
          .from(shopArtwork)
          .where(inArray(shopArtwork.id, ownedArtworkIds));

        const editionStats = await db
          .select({
            artworkId: shopEdition.artworkId,
            authorisedCount: sql<number>`count(*) filter (where ${shopEdition.listingStatus} = 'authorised')`,
            committedCount: sql<number>`count(*) filter (where ${shopEdition.listingStatus} in ('reserved', 'held', 'sold'))`,
          })
          .from(shopEdition)
          .where(
            and(
              eq(shopEdition.ownerPartyId, partyId),
              inArray(shopEdition.artworkId, ownedArtworkIds),
            ),
          )
          .groupBy(shopEdition.artworkId);

        const latestGrants = await db
          .select({
            artworkId: shopSaleAuthorityGrant.artworkId,
            createdAt: shopSaleAuthorityGrant.createdAt,
            revision: shopSaleAuthorityGrant.revision,
          })
          .from(shopSaleAuthorityGrant)
          .where(
            and(
              eq(shopSaleAuthorityGrant.ownerPartyId, partyId),
              inArray(shopSaleAuthorityGrant.artworkId, ownedArtworkIds),
            ),
          )
          .orderBy(desc(shopSaleAuthorityGrant.revision), desc(shopSaleAuthorityGrant.id));

        const statsByArtwork = new Map(editionStats.map((row) => [row.artworkId, row]));
        const grantAtByArtwork = new Map<string, Date>();
        for (const grant of latestGrants) {
          if (!grantAtByArtwork.has(grant.artworkId)) {
            grantAtByArtwork.set(grant.artworkId, grant.createdAt);
          }
        }

        saleAuthority = artworks.map((artwork) => {
          const stats = statsByArtwork.get(artwork.id);
          const lastGrant = grantAtByArtwork.get(artwork.id);
          return {
            artworkId: artwork.id,
            artworkSlug: artwork.slug,
            artworkTitle: artwork.title,
            authorisedCount: Number(stats?.authorisedCount ?? 0),
            committedCount: Number(stats?.committedCount ?? 0),
            lastGrantAt: lastGrant ? lastGrant.toISOString() : null,
          };
        });
      }

      const requests = await db
        .select({
          requestId: shopSaleAuthorityRequest.id,
          artworkId: shopSaleAuthorityRequest.artworkId,
          artworkTitle: shopArtwork.title,
          requestedCount: shopSaleAuthorityRequest.requestedCount,
          status: shopSaleAuthorityRequest.status,
          createdAt: shopSaleAuthorityRequest.createdAt,
        })
        .from(shopSaleAuthorityRequest)
        .innerJoin(shopArtwork, eq(shopSaleAuthorityRequest.artworkId, shopArtwork.id))
        .where(eq(shopSaleAuthorityRequest.ownerPartyId, partyId))
        .orderBy(desc(shopSaleAuthorityRequest.createdAt))
        .limit(PORTAL_ME_LIST_LIMIT);

      const payouts = await db
        .select()
        .from(shopPayoutLedger)
        .where(eq(shopPayoutLedger.ownerPartyId, partyId))
        .orderBy(desc(shopPayoutLedger.createdAt))
        .limit(PORTAL_ME_LIST_LIMIT);

      const commerce = await readClientCommerce(db, party);

      return {
        party: {
          partyId: party.id,
          displayName: party.displayName,
          kind: party.kind,
          identitySubjectId: party.identitySubjectId,
          createdAt: party.createdAt.toISOString(),
          email: commerce.email,
        },
        orders: commerce.orders,
        orderCount: commerce.orderCount,
        enquiries: commerce.enquiries,
        paidToDatePence: commerce.paidToDatePence,
        editions: editions.map((row) => ({
          editionId: row.editionId,
          artworkId: row.artworkId,
          artworkSlug: row.artworkSlug,
          artworkTitle: row.artworkTitle,
          printLabel: printLabelOf(row.print),
          listingStatus: row.listingStatus,
          custodyStatus: row.custodyStatus,
        })),
        saleAuthority,
        requests: requests.map((row) => ({
          requestId: row.requestId,
          artworkId: row.artworkId,
          artworkTitle: row.artworkTitle,
          requestedCount: row.requestedCount,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
        })),
        payouts: payouts.map((row) => ({
          payoutId: row.id,
          source: row.source,
          grossPence: row.grossPence,
          netPence: row.netPence,
          status: row.status,
          payoutDueAt: row.payoutDueAt.toISOString(),
          paidAt: row.paidAt ? row.paidAt.toISOString() : null,
        })),
      };
    },

    async getArtistDetail(artistId: string): Promise<AdminArtistDetail> {
      const [artistRow] = await db
        .select({
          artistId: shopArtist.id,
          slug: shopArtist.slug,
          discipline: shopArtist.discipline,
          seoTitle: shopArtist.seoTitle,
          seoDescription: shopArtist.seoDescription,
          createdAt: shopArtist.createdAt,
          archivedAt: shopArtist.archivedAt,
          displayName: shopParty.displayName,
        })
        .from(shopArtist)
        .innerJoin(shopParty, eq(shopArtist.partyId, shopParty.id))
        .where(eq(shopArtist.id, artistId))
        .limit(1);
      if (!artistRow) {
        throw notFound("Artist");
      }

      const artworks = await db
        .select({
          artworkId: shopArtwork.id,
          slug: shopArtwork.slug,
          title: shopArtwork.title,
          saleState: shopArtwork.saleState,
          state: artworkStateSql,
        })
        .from(shopArtwork)
        .where(eq(shopArtwork.artistId, artistId))
        .orderBy(shopArtwork.title)
        .limit(PORTAL_ME_LIST_LIMIT);

      const artworkIds = artworks.map((row) => row.artworkId);
      let editions: AdminArtistDetail["editions"] = [];
      if (artworkIds.length > 0) {
        const editionRows = await db
          .select({
            editionId: shopEdition.id,
            artworkId: shopEdition.artworkId,
            artworkTitle: shopArtwork.title,
            print: printLabelSelection,
            listingStatus: shopEdition.listingStatus,
            ownerPartyId: shopEdition.ownerPartyId,
            ownerDisplayName: shopParty.displayName,
          })
          .from(shopEdition)
          .innerJoin(shopArtwork, eq(shopEdition.artworkId, shopArtwork.id))
          .innerJoin(shopParty, eq(shopEdition.ownerPartyId, shopParty.id))
          .where(inArray(shopEdition.artworkId, artworkIds))
          .orderBy(shopArtwork.title, shopEdition.editionNumber)
          .limit(PORTAL_ME_LIST_LIMIT);
        editions = editionRows
          .filter((row): row is typeof row & { ownerPartyId: string } => row.ownerPartyId != null)
          .map((row) => ({
            editionId: row.editionId,
            artworkId: row.artworkId,
            artworkTitle: row.artworkTitle,
            printLabel: printLabelOf(row.print),
            listingStatus: row.listingStatus,
            ownerPartyId: row.ownerPartyId,
            ownerDisplayName: row.ownerDisplayName,
          }));
      }

      const sales: AdminArtistDetail["sales"] =
        artworkIds.length > 0
          ? (await listArtistSalesForArtworkIds(db, artworkIds, PORTAL_ME_LIST_LIMIT)).map(
              (row) => ({
                saleId: row.saleId,
                channel: row.channel,
                artworkTitle: row.artworkTitle,
                editionNumber: row.editionNumber,
                grossPence: row.grossPence,
                payeeDisplayName: row.payeeDisplayName ?? "",
                occurredAt: row.occurredAt,
              }),
            )
          : [];

      return {
        artist: {
          artistId: artistRow.artistId,
          slug: artistRow.slug,
          displayName: artistRow.displayName,
          discipline: artistRow.discipline,
          seoTitle: artistRow.seoTitle,
          seoDescription: artistRow.seoDescription,
          createdAt: artistRow.createdAt.toISOString(),
          archived: artistRow.archivedAt !== null,
        },
        artworks: artworks.map((row) => ({
          artworkId: row.artworkId,
          slug: row.slug,
          title: row.title,
          saleState: row.saleState,
          state: row.state,
        })),
        editions,
        sales,
      };
    },

    async getOrderDetail(orderId: string): Promise<AdminOrderDetail> {
      const [found] = await db
        .select({
          order: shopOrder,
          buyerName: shopUserProfile.name,
          buyerEmail: shopUserProfile.email,
          guestName: shopGuestCustomer.name,
          guestEmail: shopGuestCustomer.email,
        })
        .from(shopOrder)
        .leftJoin(
          shopUserProfile,
          eq(shopUserProfile.identitySubjectId, shopOrder.identitySubjectId),
        )
        .leftJoin(shopGuestCustomer, eq(shopGuestCustomer.id, shopOrder.guestCustomerId))
        .where(eq(shopOrder.id, orderId))
        .limit(1);
      if (!found) {
        throw notFound("Order");
      }
      const order = found.order;

      const lines = await db
        .select({
          orderLineId: shopOrderLine.id,
          artworkId: shopOrderLine.artworkId,
          artworkTitle: shopArtwork.title,
          productTitle: shopProduct.title,
          sku: shopProductVariant.sku,
          editionId: shopOrderLine.editionId,
          editionNumber: shopOrderLine.editionNumber,
          unitPricePence: shopOrderLine.unitPricePence,
          sellerPartyId: shopOrderLine.sellerPartyId,
          kind: shopOrderLine.kind,
          framingSnapshot: shopOrderLine.framingSnapshot,
          framingForLineId: shopOrderLine.framingForLineId,
        })
        .from(shopOrderLine)
        .leftJoin(shopArtwork, eq(shopOrderLine.artworkId, shopArtwork.id))
        .leftJoin(shopProductVariant, eq(shopOrderLine.productVariantId, shopProductVariant.id))
        .leftJoin(shopProduct, eq(shopProductVariant.productId, shopProduct.id))
        .where(eq(shopOrderLine.orderId, orderId));

      const [fulfilmentRecord] = await db
        .select()
        .from(shopFulfilment)
        .where(eq(shopFulfilment.orderId, orderId))
        .limit(1);

      const refunds = await db
        .select()
        .from(shopRefund)
        .where(eq(shopRefund.orderId, orderId))
        .orderBy(desc(shopRefund.createdAt));

      const lineIds = lines.map((line) => line.orderLineId);
      const returns = lineIds.length
        ? await db
            .select()
            .from(shopReturn)
            .where(inArray(shopReturn.orderLineId, lineIds))
            .orderBy(desc(shopReturn.createdAt))
        : [];
      // A failed refund staff closed because another refund replaced it: who, when and the note.
      const replacedAudit = refunds.length
        ? await db
            .select({
              targetId: shopAdminAudit.targetId,
              actorSubjectId: shopAdminAudit.actorSubjectId,
              createdAt: shopAdminAudit.createdAt,
              afterJson: shopAdminAudit.afterJson,
            })
            .from(shopAdminAudit)
            .where(
              and(
                eq(shopAdminAudit.action, "refund_replaced"),
                inArray(
                  shopAdminAudit.targetId,
                  refunds.map((row) => row.id),
                ),
              ),
            )
            .orderBy(desc(shopAdminAudit.createdAt))
        : [];
      const replacedByRefund = new Map<string, (typeof replacedAudit)[number]>();
      for (const row of replacedAudit) {
        if (row.targetId && !replacedByRefund.has(row.targetId)) {
          replacedByRefund.set(row.targetId, row);
        }
      }
      const settlerIds = [
        ...new Set([
          ...refunds.flatMap((row) =>
            row.settledOutsideBySubjectId ? [row.settledOutsideBySubjectId] : [],
          ),
          ...[...replacedByRefund.values()].map((row) => row.actorSubjectId),
        ]),
      ];
      const settlerNames = new Map(
        settlerIds.length
          ? (
              await db
                .select({ id: shopUserProfile.identitySubjectId, name: shopUserProfile.name })
                .from(shopUserProfile)
                .where(inArray(shopUserProfile.identitySubjectId, settlerIds))
            ).map((row) => [row.id, row.name?.trim() || null] as const)
          : [],
      );
      // Payouts on this order held while a refund waits for finance's review.
      const payoutsToReview = lineIds.length
        ? await db
            .selectDistinct({ payoutId: shopPayoutLedger.id, payeeName: shopParty.displayName })
            .from(shopPayoutRefundAdjustment)
            .innerJoin(
              shopPayoutLedger,
              eq(shopPayoutLedger.id, shopPayoutRefundAdjustment.payoutId),
            )
            .innerJoin(shopParty, eq(shopParty.id, shopPayoutLedger.ownerPartyId))
            .where(
              and(
                inArray(shopPayoutLedger.orderLineId, lineIds),
                eq(shopPayoutRefundAdjustment.status, "to_review"),
              ),
            )
            .orderBy(asc(shopParty.displayName), asc(shopPayoutLedger.id))
        : [];
      const tasks = lineIds.length
        ? await db
            .select({
              taskId: shopProductionTask.id,
              orderLineId: shopProductionTask.orderLineId,
              status: shopProductionTask.status,
            })
            .from(shopProductionTask)
            .where(inArray(shopProductionTask.orderLineId, lineIds))
            .orderBy(desc(shopProductionTask.createdAt))
        : [];
      const framingTasks = lineIds.length
        ? await db
            .select()
            .from(shopFramingTask)
            .where(inArray(shopFramingTask.orderLineId, lineIds))
        : [];
      const framingTaskByLine = new Map(framingTasks.map((task) => [task.orderLineId, task]));
      const latestTaskByLine = new Map<string, { taskId: string; status: string }>();
      for (const task of tasks) {
        if (!latestTaskByLine.has(task.orderLineId)) {
          latestTaskByLine.set(task.orderLineId, { taskId: task.taskId, status: task.status });
        }
      }

      // The timeline: every audited staff action on the order or a record that hangs off it.
      const auditTargets = [
        order.id,
        ...lineIds,
        ...refunds.map((row) => row.id),
        ...returns.map((row) => row.id),
        ...tasks.map((task) => task.taskId),
        ...framingTasks.map((task) => task.id),
        ...(fulfilmentRecord ? [fulfilmentRecord.id] : []),
      ];
      const activity = await db
        .select({
          audit: shopAdminAudit,
          actorName: shopUserProfile.name,
        })
        .from(shopAdminAudit)
        .leftJoin(
          shopUserProfile,
          eq(shopUserProfile.identitySubjectId, shopAdminAudit.actorSubjectId),
        )
        .where(inArray(shopAdminAudit.targetId, auditTargets))
        .orderBy(desc(shopAdminAudit.createdAt))
        .limit(ORDER_ACTIVITY_LIMIT);

      return {
        orderId: order.id,
        reference: order.reference,
        status: order.status,
        fulfilment: order.fulfilment,
        totalPence: order.totalPence,
        deliveryPence: order.fulfilmentSurchargePence,
        buyerSubjectId: order.identitySubjectId,
        ...orderBuyer(order.identitySubjectId, found),
        guestCustomerId: order.guestCustomerId,
        personalDataErasedAt: order.personalDataErasedAt?.toISOString() ?? null,
        retainedInvoiceContact:
          order.personalDataErasedAt && !order.invoiceDataPurgedAt
            ? {
                name: order.deliveryRecipientName,
                addressLines: [
                  order.deliveryLine1,
                  order.deliveryLine2,
                  order.deliveryCity,
                  order.deliveryPostcode,
                  order.deliveryCountry,
                ].filter((line): line is string => Boolean(line?.trim())),
              }
            : null,
        salesChannel: order.salesChannel,
        stripeCheckoutSessionId: order.stripeCheckoutSessionId,
        stripePaymentIntentId: order.stripePaymentIntentId,
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
        heldOutOfSweep: isHeldOutOfCheckoutSweep(order),
        createdAt: order.createdAt.toISOString(),
        lines: lines.map((row) => ({
          orderLineId: row.orderLineId,
          artworkId: row.artworkId,
          artworkTitle: row.artworkTitle,
          productTitle: row.productTitle,
          sku: row.sku,
          editionNumber: row.editionNumber,
          unitPricePence: row.unitPricePence,
          sellerPartyId: row.sellerPartyId,
          editionId: row.editionId,
          production: latestTaskByLine.get(row.orderLineId) ?? null,
          kind: row.kind,
          framing:
            row.kind === "framing" && row.framingForLineId
              ? {
                  name: parseFramingOrderSnapshot(row.framingSnapshot).name,
                  forLineId: row.framingForLineId,
                  printStarted: printReadyForFraming(
                    latestTaskByLine.get(row.framingForLineId)?.status ?? null,
                  ),
                  task: (() => {
                    const task = framingTaskByLine.get(row.orderLineId);
                    return task
                      ? {
                          taskId: task.id,
                          status: parseFramingTaskStatus(task.status),
                          dueAt: task.dueAt.toISOString(),
                          version: task.version,
                        }
                      : null;
                  })(),
                }
              : null,
        })),
        fulfilmentRecord: fulfilmentRecord
          ? {
              fulfilmentId: fulfilmentRecord.id,
              status: fulfilmentRecord.status,
              option: fulfilmentRecord.option,
              carrier: fulfilmentRecord.carrier,
              trackingNumber: fulfilmentRecord.trackingNumber,
              possessionAt: fulfilmentRecord.possessionAt?.toISOString() ?? null,
              updatedAt: fulfilmentRecord.updatedAt.toISOString(),
            }
          : null,
        refunds: refunds.map((row) => ({
          refundId: row.id,
          orderLineId: row.orderLineId,
          amountPence: row.amountPence,
          status: row.status,
          source: row.source,
          createdAt: row.createdAt.toISOString(),
          purpose: row.purpose,
          ...(row.reversedAt ? { reversed: true } : {}),
          ...(row.status === "failed" ? { failureReason: row.lastError } : {}),
          replacedBy: replacedBy(replacedByRefund.get(row.id), row.status, settlerNames),
          settledOutside:
            row.settledOutsideAt && row.settledOutsideReference && row.settledOutsideReason
              ? {
                  reference: row.settledOutsideReference,
                  reason: row.settledOutsideReason,
                  at: row.settledOutsideAt.toISOString(),
                  byName: row.settledOutsideBySubjectId
                    ? (settlerNames.get(row.settledOutsideBySubjectId) ?? null)
                    : null,
                }
              : null,
        })),
        payoutsToReview,
        returns: returns.map((row) => ({
          returnId: row.id,
          orderLineId: row.orderLineId,
          editionId: row.editionId,
          status: row.status,
          disposition: row.disposition,
          receivedAt: row.receivedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        })),
        activity: activity.map(({ audit, actorName }) => ({
          auditId: audit.id,
          action: audit.action,
          targetType: audit.targetType,
          actorSubjectId: audit.actorSubjectId,
          actorName: actorName?.trim() || null,
          createdAt: audit.createdAt.toISOString(),
          detail: parseAuditDetail(audit.afterJson),
        })),
      };
    },
  };
}
