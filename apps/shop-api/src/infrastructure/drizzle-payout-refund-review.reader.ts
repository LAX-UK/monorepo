import type { Database } from "@auction/db";
import {
  shopAdminAudit,
  shopArtwork,
  shopDispute,
  shopEdition,
  shopFulfilment,
  shopOrder,
  shopOrderLine,
  shopParty,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
  shopUserProfile,
} from "@auction/db/schema";
import type { AdminPayoutRefundReview } from "@auction/shop-contracts";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { describePayoutHolds } from "../domain/payout-holds.js";
import { artistRoomPence } from "../domain/refund-review.js";
import { notFound } from "../errors/shop-api-error.js";
import { printLabelOf, printLabelSelection } from "./edition-runs/print-label.js";

/**
 * What the review dialog and the payout panel show for one payout, read without locking:
 * the figures and versions the review is checked against, and every refund on the payout that
 * is not void. The review itself locks and re-checks, so a stale read is refused there.
 */
export function createDrizzlePayoutRefundReviewReader(db: Database) {
  return {
    async getPayoutRefundReview(payoutId: string): Promise<AdminPayoutRefundReview> {
      const [row] = await db
        .select({
          payout: shopPayoutLedger,
          payeeName: shopParty.displayName,
          orderId: shopOrder.id,
          orderReference: shopOrder.reference,
          editionId: shopOrderLine.editionId,
        })
        .from(shopPayoutLedger)
        .innerJoin(shopParty, eq(shopParty.id, shopPayoutLedger.ownerPartyId))
        .innerJoin(shopOrderLine, eq(shopOrderLine.id, shopPayoutLedger.orderLineId))
        .innerJoin(shopOrder, eq(shopOrder.id, shopOrderLine.orderId))
        .where(eq(shopPayoutLedger.id, payoutId))
        .limit(1);
      if (!row) throw notFound("Payout");
      const { payout } = row;

      const [item] = row.editionId
        ? await db
            .select({ artworkTitle: shopArtwork.title, print: printLabelSelection })
            .from(shopEdition)
            .innerJoin(shopArtwork, eq(shopArtwork.id, shopEdition.artworkId))
            .where(eq(shopEdition.id, row.editionId))
            .limit(1)
        : [];

      const [adjustments, disputes, [fulfilment]] = await Promise.all([
        db
          .select({
            adjustment: shopPayoutRefundAdjustment,
            refundPence: shopRefund.amountPence,
            purpose: shopRefund.purpose,
            refundedAt: shopRefund.createdAt,
          })
          .from(shopPayoutRefundAdjustment)
          .innerJoin(shopRefund, eq(shopRefund.id, shopPayoutRefundAdjustment.refundId))
          .where(
            and(
              eq(shopPayoutRefundAdjustment.payoutId, payoutId),
              ne(shopPayoutRefundAdjustment.status, "void"),
            ),
          )
          .orderBy(asc(shopRefund.createdAt), asc(shopPayoutRefundAdjustment.id)),
        db
          .select({ closedAt: shopDispute.closedAt })
          .from(shopDispute)
          .where(and(eq(shopDispute.orderId, row.orderId), eq(shopDispute.status, "opened"))),
        db
          .select({ possessionAt: shopFulfilment.possessionAt })
          .from(shopFulfilment)
          .where(eq(shopFulfilment.orderId, row.orderId))
          .limit(1),
      ]);

      // The reason staff gave when they made the refund is kept only in the audit entry.
      const refundIds = adjustments.map((entry) => entry.adjustment.refundId);
      const requested = refundIds.length
        ? await db
            .select({ targetId: shopAdminAudit.targetId, afterJson: shopAdminAudit.afterJson })
            .from(shopAdminAudit)
            .where(
              and(
                eq(shopAdminAudit.action, "request_refund"),
                inArray(shopAdminAudit.targetId, refundIds),
              ),
            )
        : [];
      const reasonByRefund = new Map(
        requested.map((entry) => [entry.targetId, reasonOf(entry.afterJson)]),
      );

      const reviewerIds = [
        ...new Set(
          adjustments.flatMap((entry) =>
            entry.adjustment.reviewedBySubjectId ? [entry.adjustment.reviewedBySubjectId] : [],
          ),
        ),
      ];
      const reviewerNames = new Map(
        reviewerIds.length
          ? (
              await db
                .select({ id: shopUserProfile.identitySubjectId, name: shopUserProfile.name })
                .from(shopUserProfile)
                .where(inArray(shopUserProfile.identitySubjectId, reviewerIds))
            ).map((entry) => [entry.id, entry.name?.trim() || null] as const)
          : [],
      );

      const reviewedArtistPence = adjustments.reduce(
        (sum, { adjustment }) =>
          adjustment.status === "reviewed" || adjustment.status === "applied"
            ? sum + (adjustment.artistPence ?? 0)
            : sum,
        0,
      );
      const split = (a: number | null, d: number | null, g: number | null) =>
        a === null || d === null || g === null
          ? null
          : { artistPence: a, deliveryPence: d, goodwillPence: g };

      return {
        payoutId: payout.id,
        payoutVersion: payout.version,
        status: payout.status,
        payeeName: row.payeeName,
        orderId: row.orderId,
        orderReference: row.orderReference,
        itemLabel: item ? `${item.artworkTitle} · ${printLabelOf(item.print)}` : null,
        grossPence: payout.grossPence,
        deductionsPence: payout.deductionsPence,
        refundedPence: payout.refundedPence,
        netPence: payout.netPence,
        payoutDueAt: payout.payoutDueAt.toISOString(),
        paidAt: payout.paidAt?.toISOString() ?? null,
        possessionRecorded: fulfilment?.possessionAt != null,
        disputeOpen: disputes.length > 0,
        artistRoomPence: artistRoomPence({
          grossPence: payout.grossPence,
          deductionsPence: payout.deductionsPence,
          refundedPence: payout.refundedPence,
          reviewedArtistPence,
        }),
        holds: describePayoutHolds({
          blockedReason: payout.blockedReason,
          refundAdjustmentStatuses: adjustments.map((entry) => entry.adjustment.status),
          openDispute: disputes.some((entry) => entry.closedAt === null),
          disputeClosedForReview: disputes.some((entry) => entry.closedAt !== null),
        }),
        adjustments: adjustments.map(({ adjustment, refundPence, purpose, refundedAt }) => ({
          adjustmentId: adjustment.id,
          version: adjustment.version,
          refundId: adjustment.refundId,
          status: adjustment.status,
          sharePence: adjustment.sharePence,
          refundPence,
          purpose,
          reason: reasonByRefund.get(adjustment.refundId) ?? null,
          refundedAt: refundedAt.toISOString(),
          defaultSplit: split(
            adjustment.defaultArtistPence,
            adjustment.defaultDeliveryPence,
            adjustment.defaultGoodwillPence,
          ),
          split: split(adjustment.artistPence, adjustment.deliveryPence, adjustment.goodwillPence),
          reopenedReason: adjustment.reopenedReason,
          reviewedByName: adjustment.reviewedBySubjectId
            ? (reviewerNames.get(adjustment.reviewedBySubjectId) ?? null)
            : null,
          reviewedAt: adjustment.reviewedAt?.toISOString() ?? null,
          note: adjustment.reviewNote,
        })),
      };
    },
  };
}

function reasonOf(afterJson: string | null): string | null {
  if (!afterJson) return null;
  try {
    const parsed = JSON.parse(afterJson) as { reason?: unknown };
    return typeof parsed.reason === "string" ? parsed.reason : null;
  } catch {
    return null;
  }
}
