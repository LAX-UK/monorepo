import type { Database } from "@auction/db";
import {
  shopDispute,
  shopFulfilment,
  shopOrder,
  shopOrderLine,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
} from "@auction/db/schema";
import { resolveLaxAccountOrigin } from "@auction/lax-ecosystem";
import { computePayoutDueAt } from "@auction/shop-domain";
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { HOLDING_REFUND_ADJUSTMENT_STATUSES } from "../domain/payout-holds.js";
import {
  allocateOrderLevelRefundsToLines,
  computeEffectiveLineRefundedPence,
} from "../domain/refund-allocation.js";
import {
  type RefundPurpose,
  type RefundSplit,
  adjustmentStatusForRefund,
  defaultRefundSplit,
  owesBackAfterPayout,
  purposeCountsAtSettlement,
  withoutArtistPart,
} from "../domain/refund-split.js";
import { createDrizzleShopNotificationPublisher } from "./drizzle-shop-notification.publisher.js";
import { notifySellerPayoutReduced } from "./handlers/admin/notify-seller-payout-reduced.js";
import { insertShopAdminAudit } from "./shop-admin-audit.js";

/*
 * A refund's effect on the artist's payout, kept as one adjustment row per refund per payout
 * (docs/design/shop-partial-refund-review.md). The row follows the refund: waiting for it to go
 * through, failed, waiting for finance to review, and so on. While a row is waiting, failed or
 * to review it holds the payout (`payoutHasNoRefundToReview`); finance's confirmed split is what
 * comes off `refunded_pence`.
 *
 * Everything here works from the refund as it stands, never from the event that reported it, so
 * a replayed or out-of-order event changes nothing it has not already changed. Every path locks
 * the order's payout rows first, in id order, so two refunds on one order, a refund and a
 * dispute, or a refund and a release of the money cannot interleave.
 */

/** Who the audit names for a change that follows a refund or a dispute rather than a person. */
export const REFUND_ADJUSTMENT_ACTOR = "system:refund-settlement";

const AUDIT_CAPABILITY = "refund.write";
const AUDIT_TARGET = "shop_payout_refund_adjustment";

type AdjustmentRow = typeof shopPayoutRefundAdjustment.$inferSelect;

type RefundRow = {
  id: string;
  orderId: string;
  orderLineId: string | null;
  amountPence: number;
  status: "pending" | "succeeded" | "failed" | "cancelled";
  purpose: RefundPurpose;
  reversedAt: Date | null;
};

type PayoutRow = {
  id: string;
  orderLineId: string | null;
  status: string;
  payeeKind: string;
  blockedReason: string | null;
  grossPence: number;
  deductionsPence: number;
  refundedPence: number;
};

type AdjustmentChange = Partial<{
  status: AdjustmentRow["status"];
  reopenedReason: string | null;
  defaultArtistPence: number | null;
  defaultDeliveryPence: number | null;
  defaultGoodwillPence: number | null;
  artistPence: number | null;
  deliveryPence: number | null;
  goodwillPence: number | null;
  reviewedBySubjectId: string | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
}>;

function splitOf(row: {
  artistPence: number | null;
  deliveryPence: number | null;
  goodwillPence: number | null;
}): RefundSplit | null {
  if (row.artistPence === null || row.deliveryPence === null || row.goodwillPence === null) {
    return null;
  }
  return {
    artistPence: row.artistPence,
    deliveryPence: row.deliveryPence,
    goodwillPence: row.goodwillPence,
  };
}

function defaultSplitOf(row: AdjustmentRow): RefundSplit | null {
  return splitOf({
    artistPence: row.defaultArtistPence,
    deliveryPence: row.defaultDeliveryPence,
    goodwillPence: row.defaultGoodwillPence,
  });
}

function auditView(row: AdjustmentRow) {
  return {
    refundId: row.refundId,
    payoutId: row.payoutId,
    status: row.status,
    sharePence: row.sharePence,
    reopenedReason: row.reopenedReason,
    default: defaultSplitOf(row),
    split: splitOf(row),
  };
}

async function loadRefund(db: Database, refundId: string): Promise<RefundRow | null> {
  const [row] = await db
    .select({
      id: shopRefund.id,
      orderId: shopRefund.orderId,
      orderLineId: shopRefund.orderLineId,
      amountPence: shopRefund.amountPence,
      status: shopRefund.status,
      purpose: shopRefund.purpose,
      reversedAt: shopRefund.reversedAt,
    })
    .from(shopRefund)
    .where(eq(shopRefund.id, refundId))
    .limit(1);
  return row ?? null;
}

/** Locks every payout of the order, in id order, and returns them as they stand. */
export async function lockOrderPayouts(db: Database, orderId: string): Promise<PayoutRow[]> {
  return db
    .select({
      id: shopPayoutLedger.id,
      orderLineId: shopPayoutLedger.orderLineId,
      status: shopPayoutLedger.status,
      payeeKind: shopPayoutLedger.payeeKind,
      blockedReason: shopPayoutLedger.blockedReason,
      grossPence: shopPayoutLedger.grossPence,
      deductionsPence: shopPayoutLedger.deductionsPence,
      refundedPence: shopPayoutLedger.refundedPence,
    })
    .from(shopPayoutLedger)
    .innerJoin(shopOrderLine, eq(shopOrderLine.id, shopPayoutLedger.orderLineId))
    .where(eq(shopOrderLine.orderId, orderId))
    .orderBy(asc(shopPayoutLedger.id))
    .for("update", { of: shopPayoutLedger });
}

async function changeAdjustment(
  db: Database,
  row: AdjustmentRow,
  change: AdjustmentChange,
  action: string,
  actorSubjectId: string,
  reason?: string,
): Promise<AdjustmentRow | null> {
  const [updated] = await db
    .update(shopPayoutRefundAdjustment)
    .set({ ...change, version: row.version + 1, updatedAt: new Date() })
    .where(
      and(
        eq(shopPayoutRefundAdjustment.id, row.id),
        eq(shopPayoutRefundAdjustment.version, row.version),
      ),
    )
    .returning();
  if (!updated) return null;
  await insertShopAdminAudit(db, {
    actorSubjectId,
    capability: AUDIT_CAPABILITY,
    action,
    targetType: AUDIT_TARGET,
    targetId: row.id,
    beforeJson: auditView(row),
    afterJson: { ...auditView(updated), ...(reason ? { reason } : {}) },
  });
  return updated;
}

/** What the artist can still lose on a payout, leaving out the refund being worked out. */
async function artistRoomPence(
  db: Database,
  payout: PayoutRow,
  exceptRefundId: string,
): Promise<number> {
  const [others] = await db
    .select({
      held: sql<number>`coalesce(sum(${shopPayoutRefundAdjustment.defaultArtistPence}), 0)::int`,
    })
    .from(shopPayoutRefundAdjustment)
    .where(
      and(
        eq(shopPayoutRefundAdjustment.payoutId, payout.id),
        ne(shopPayoutRefundAdjustment.refundId, exceptRefundId),
        inArray(shopPayoutRefundAdjustment.status, [...HOLDING_REFUND_ADJUSTMENT_STATUSES]),
      ),
    )
    .limit(1);
  return Math.max(
    0,
    payout.grossPence - payout.deductionsPence - payout.refundedPence - (others?.held ?? 0),
  );
}

/** An adjustment row written by `reconcileRefundAdjustments`, as it was created. */
export type CreatedRefundAdjustment = {
  id: string;
  payoutId: string;
  refundId: string;
  status: AdjustmentRow["status"];
};

/**
 * Writes the adjustments a refund calls for on the order's artist payouts, once. A payout that
 * already has one for this refund, however it has moved on, is left alone; a cancelled payout,
 * a LAX payout and a frame (which has no payout) never get one. Returns the rows it wrote.
 */
async function ensureAdjustments(
  db: Database,
  refund: RefundRow,
  payouts: readonly PayoutRow[],
): Promise<CreatedRefundAdjustment[]> {
  const written: CreatedRefundAdjustment[] = [];
  if (refund.purpose === "frame" || refund.status === "cancelled") return written;

  const [order] = await db
    .select({ deliveryPence: shopOrder.fulfilmentSurchargePence })
    .from(shopOrder)
    .where(eq(shopOrder.id, refund.orderId))
    .limit(1);
  const lines = await db
    .select({ id: shopOrderLine.id, unitPricePence: shopOrderLine.unitPricePence })
    .from(shopOrderLine)
    .where(eq(shopOrderLine.orderId, refund.orderId));
  const others = await db
    .select({
      amountPence: shopRefund.amountPence,
      orderLineId: shopRefund.orderLineId,
      purpose: shopRefund.purpose,
    })
    .from(shopRefund)
    .where(
      and(
        eq(shopRefund.orderId, refund.orderId),
        ne(shopRefund.id, refund.id),
        inArray(shopRefund.status, ["pending", "succeeded"]),
        // Money the bank sent back is not refunded: it takes nothing off what the line has left.
        isNull(shopRefund.reversedAt),
      ),
    );

  // What each line has left once the other refunds are counted: a refund without a line is
  // shared over that, by price, so a line refunded on its own is never credited twice.
  const refundedByLine = computeEffectiveLineRefundedPence(lines, others);
  const leftByLine = lines.map((line) => ({
    id: line.id,
    unitPricePence: Math.max(0, line.unitPricePence - (refundedByLine.get(line.id) ?? 0)),
  }));
  const shareByLine = refund.orderLineId
    ? new Map([[refund.orderLineId, refund.amountPence]])
    : allocateOrderLevelRefundsToLines(refund.amountPence, leftByLine);
  const coversWholeOrder =
    refund.amountPence >= leftByLine.reduce((sum, line) => sum + line.unitPricePence, 0);
  let deliveryRoomPence = Math.max(
    0,
    (order?.deliveryPence ?? 0) -
      others
        .filter((other) => other.purpose === "delivery")
        .reduce((sum, other) => sum + other.amountPence, 0),
  );

  const existing = new Set(
    (
      await db
        .select({ payoutId: shopPayoutRefundAdjustment.payoutId })
        .from(shopPayoutRefundAdjustment)
        .where(eq(shopPayoutRefundAdjustment.refundId, refund.id))
    ).map((row) => row.payoutId),
  );

  for (const payout of payouts) {
    if (existing.has(payout.id) || payout.status === "cancelled" || payout.payeeKind === "lax") {
      continue;
    }
    const sharePence = payout.orderLineId ? (shareByLine.get(payout.orderLineId) ?? 0) : 0;
    if (sharePence <= 0) continue;

    const split = defaultRefundSplit({
      purpose: refund.purpose,
      sharePence,
      artistRoomPence: await artistRoomPence(db, payout, refund.id),
      deliveryRoomPence,
      coversWholeOrder,
    });
    if (refund.purpose === "whole_order" && split) deliveryRoomPence -= split.deliveryPence;

    const [created] = await db
      .insert(shopPayoutRefundAdjustment)
      .values({
        payoutId: payout.id,
        refundId: refund.id,
        sharePence,
        defaultArtistPence: split?.artistPence ?? null,
        defaultDeliveryPence: split?.deliveryPence ?? null,
        defaultGoodwillPence: split?.goodwillPence ?? null,
        status: adjustmentStatusForRefund(refund.status),
      })
      .onConflictDoNothing()
      .returning();
    if (created) {
      written.push({
        id: created.id,
        payoutId: created.payoutId,
        refundId: created.refundId,
        status: created.status,
      });
      await insertShopAdminAudit(db, {
        actorSubjectId: REFUND_ADJUSTMENT_ACTOR,
        capability: AUDIT_CAPABILITY,
        action: "refund_adjustment.created",
        targetType: AUDIT_TARGET,
        targetId: created.id,
        afterJson: auditView(created),
      });
    }
  }
  return written;
}

/**
 * Moves one adjustment to where its refund now is. A void one stays void here: it only comes
 * back when its payout is reopened (`restoreRefundsAfterReopen`).
 */
async function followRefund(
  db: Database,
  refund: RefundRow,
  row: AdjustmentRow,
): Promise<{ reopened: boolean }> {
  const reversed = refund.status === "succeeded" && refund.reversedAt !== null;
  const target = adjustmentStatusForRefund(refund.status);
  const noArtist = (split: RefundSplit | null): AdjustmentChange => {
    if (!split) return {};
    const next = withoutArtistPart(split);
    return {
      defaultArtistPence: next.artistPence,
      defaultDeliveryPence: next.deliveryPence,
      defaultGoodwillPence: next.goodwillPence,
    };
  };

  switch (row.status) {
    case "void":
      return { reopened: false };
    case "waiting_for_refund":
    case "refund_failed": {
      if (target === row.status) return { reopened: false };
      const change: AdjustmentChange = { status: target };
      if (target === "to_review" && reversed) {
        Object.assign(change, { reopenedReason: "refund_reversed" }, noArtist(defaultSplitOf(row)));
      }
      await changeAdjustment(
        db,
        row,
        change,
        target === "void" ? "refund_adjustment.voided" : "refund_adjustment.status_changed",
        REFUND_ADJUSTMENT_ACTOR,
      );
      return { reopened: false };
    }
    case "to_review": {
      if (!reversed || row.reopenedReason !== null) return { reopened: false };
      await changeAdjustment(
        db,
        row,
        { reopenedReason: "refund_reversed", ...noArtist(defaultSplitOf(row)) },
        "refund_adjustment.reopened",
        REFUND_ADJUSTMENT_ACTOR,
      );
      return { reopened: false };
    }
    case "reviewed":
    case "applied": {
      if (!reversed || row.reopenedReason !== null) return { reopened: false };
      await changeAdjustment(
        db,
        row,
        {
          status: "to_review",
          reopenedReason: "refund_reversed",
          artistPence: null,
          deliveryPence: null,
          goodwillPence: null,
          reviewedBySubjectId: null,
          reviewedAt: null,
          reviewNote: null,
          ...noArtist(defaultSplitOf(row)),
        },
        "refund_adjustment.reopened",
        REFUND_ADJUSTMENT_ACTOR,
      );
      return { reopened: true };
    }
  }
}

/**
 * Sets a payout's `refunded_pence` to the artist parts of its reviewed and applied adjustments,
 * and its net to match, in one statement so the database's net check always holds. Called in the
 * same transaction that applies or reopens an adjustment.
 */
export async function recomputePayoutRefunded(db: Database, payoutId: string): Promise<void> {
  const refunded = sql`coalesce((
    select sum(${shopPayoutRefundAdjustment.artistPence})
    from ${shopPayoutRefundAdjustment}
    where ${shopPayoutRefundAdjustment.payoutId} = ${shopPayoutLedger.id}
      and ${shopPayoutRefundAdjustment.status} in ('reviewed', 'applied')
  ), 0)::int`;
  await db
    .update(shopPayoutLedger)
    .set({
      refundedPence: refunded,
      netPence: sql`${shopPayoutLedger.grossPence} - ${shopPayoutLedger.deductionsPence} - ${refunded}`,
    })
    .where(eq(shopPayoutLedger.id, payoutId));
}

type AdjustmentWithPurpose = Awaited<ReturnType<typeof adjustmentRowsOfPayout>>[number];

async function adjustmentRowsOfPayout(db: Database, payoutId: string) {
  return db
    .select({ adjustment: shopPayoutRefundAdjustment, purpose: shopRefund.purpose })
    .from(shopPayoutRefundAdjustment)
    .innerJoin(shopRefund, eq(shopRefund.id, shopPayoutRefundAdjustment.refundId))
    .where(eq(shopPayoutRefundAdjustment.payoutId, payoutId))
    .orderBy(asc(shopPayoutRefundAdjustment.createdAt), asc(shopPayoutRefundAdjustment.id));
}

/** The artist parts a payout's refunds stand at: confirmed, and proposed for refunds not yet reviewed. */
function artistPartsOf(rows: readonly AdjustmentWithPurpose[]) {
  const reviewedArtistPence = rows
    .filter(({ adjustment }) => adjustment.status === "reviewed" || adjustment.status === "applied")
    .reduce((sum, { adjustment }) => sum + (adjustment.artistPence ?? 0), 0);
  const proposed = rows.filter(
    ({ adjustment }) => adjustment.status === "to_review" && defaultSplitOf(adjustment) !== null,
  );
  const proposedArtistPence = proposed
    .filter(
      ({ adjustment, purpose }) =>
        purposeCountsAtSettlement(purpose) && adjustment.reopenedReason === null,
    )
    .reduce((sum, { adjustment }) => sum + (adjustment.defaultArtistPence ?? 0), 0);
  return { reviewedArtistPence, proposed, proposedArtistPence };
}

/**
 * Whether a payout that was already paid has money owed back, worked out from every source: a
 * dispute lost on its order (the card network took the money back), and the artist parts of its
 * refunds that the net it was paid at does not reflect (confirmed, or still proposed) above the
 * recovery threshold. The one place that decides it, for the mark `clawback` to be set when
 * either holds and taken off only when neither does. Nothing is recovered by this: recovery is
 * by hand.
 */
export async function payoutOwesBack(
  db: Database,
  payoutId: string,
  known?: {
    payout: { refundedPence: number };
    rows: readonly AdjustmentWithPurpose[];
  },
): Promise<boolean> {
  const payout =
    known?.payout ??
    (
      await db
        .select({ refundedPence: shopPayoutLedger.refundedPence })
        .from(shopPayoutLedger)
        .where(eq(shopPayoutLedger.id, payoutId))
        .limit(1)
    )[0];
  if (!payout) return false;
  const [lost] = await db
    .select({ id: shopDispute.id })
    .from(shopPayoutLedger)
    .innerJoin(shopOrderLine, eq(shopOrderLine.id, shopPayoutLedger.orderLineId))
    .innerJoin(shopDispute, eq(shopDispute.orderId, shopOrderLine.orderId))
    .where(and(eq(shopPayoutLedger.id, payoutId), eq(shopDispute.status, "lost")))
    .limit(1);
  if (lost) return true;
  const rows = known?.rows ?? (await adjustmentRowsOfPayout(db, payoutId));
  const { reviewedArtistPence, proposedArtistPence } = artistPartsOf(rows);
  // What was reviewed before the payment is already off the net that was paid; only artist
  // parts not yet reflected in `refunded_pence` can be owed back.
  const unreflectedPence = Math.max(0, reviewedArtistPence - payout.refundedPence);
  return owesBackAfterPayout(unreflectedPence + proposedArtistPence);
}

/**
 * What the refunds that have settled do to a payout nobody has paid yet. When the artist parts
 * of its refunds reach what the artist would be paid, the item has been refunded in full: the
 * refunds are applied as they were proposed, the payout is cancelled, and there is nothing left
 * to review. A payout already paid is marked as owed back when the artist part is above the
 * recovery threshold. Only artist parts count, so a delivery or goodwill refund never cancels or
 * reduces a payout.
 */
async function settlePayout(db: Database, payoutId: string): Promise<void> {
  const [payout] = await db
    .select({
      id: shopPayoutLedger.id,
      status: shopPayoutLedger.status,
      blockedReason: shopPayoutLedger.blockedReason,
      grossPence: shopPayoutLedger.grossPence,
      deductionsPence: shopPayoutLedger.deductionsPence,
      refundedPence: shopPayoutLedger.refundedPence,
    })
    .from(shopPayoutLedger)
    .where(eq(shopPayoutLedger.id, payoutId))
    .limit(1);
  if (!payout) return;

  const rows = await adjustmentRowsOfPayout(db, payoutId);
  const { reviewedArtistPence, proposed, proposedArtistPence } = artistPartsOf(rows);
  const artistRoom = payout.grossPence - payout.deductionsPence;

  if (payout.status === "paid") {
    if (
      payout.blockedReason !== "clawback" &&
      (await payoutOwesBack(db, payoutId, { payout, rows }))
    ) {
      await db
        .update(shopPayoutLedger)
        .set({ blockedReason: "clawback" })
        .where(and(eq(shopPayoutLedger.id, payoutId), eq(shopPayoutLedger.status, "paid")));
    }
    return;
  }
  if (payout.status !== "pending_refund_period" && payout.status !== "due") return;
  if (proposedArtistPence <= 0 || reviewedArtistPence + proposedArtistPence < artistRoom) return;

  // Fully refunded: apply every refund that has a proposed split. The artist's total can never
  // pass what the artist would have been paid, whatever order the refunds were proposed in.
  let remainingRoom = artistRoom - reviewedArtistPence;
  let firstAppliedId: string | null = null;
  for (const { adjustment } of proposed) {
    const split = defaultSplitOf(adjustment);
    if (!split) continue;
    const artistPence = Math.min(split.artistPence, Math.max(0, remainingRoom));
    remainingRoom -= artistPence;
    firstAppliedId ??= adjustment.id;
    await changeAdjustment(
      db,
      adjustment,
      {
        status: "applied",
        artistPence,
        deliveryPence: split.deliveryPence,
        goodwillPence: split.goodwillPence + (split.artistPence - artistPence),
      },
      "refund_adjustment.status_changed",
      REFUND_ADJUSTMENT_ACTOR,
    );
  }
  await recomputePayoutRefunded(db, payoutId);
  const cancelled = await db
    .update(shopPayoutLedger)
    .set({ status: "cancelled", blockedReason: "refund" })
    .where(
      and(
        eq(shopPayoutLedger.id, payoutId),
        inArray(shopPayoutLedger.status, ["pending_refund_period", "due"]),
      ),
    )
    .returning({ id: shopPayoutLedger.id });
  // Nothing is left to wait for on a payout that is cancelled: a refund still on its way, or
  // one that failed, would otherwise stay open on it for good.
  if (cancelled.length > 0) {
    // The seller hears of it once (D17). The first adjustment applied names this cancellation, so
    // a replayed settlement queues the same email key and nothing is sent twice.
    if (firstAppliedId) {
      const [now] = await db
        .select({ refundedPence: shopPayoutLedger.refundedPence })
        .from(shopPayoutLedger)
        .where(eq(shopPayoutLedger.id, payoutId))
        .limit(1);
      await notifySellerPayoutReduced(
        db,
        { session: db, notifications: createDrizzleShopNotificationPublisher() },
        {
          payoutId,
          reviewKey: firstAppliedId,
          artistPence: now?.refundedPence ?? 0,
          accountOrigin: resolveLaxAccountOrigin(
            process.env.LAX_ACCOUNT_PUBLIC_ORIGIN,
            process.env.NODE_ENV,
          ),
        },
      );
    }
    // A to-review row with no split is open here too: nothing was proposed that could apply.
    await voidOpenAdjustments(db, [payoutId], "refunded_in_full", [
      "waiting_for_refund",
      "refund_failed",
      "to_review",
    ]);
  }
}

/**
 * A payout cancelled only because the item was refunded in full comes back when the bank sends
 * that refund back: its refunded figure is worked out again and it returns to the refund period,
 * with the hold it had before the refund cancelled it (waiting for delivery if the item has not
 * been handed over). A payout cancelled for any other reason (a lost dispute, a sale cancelled
 * after possession) is left as it is, and one already paid is never rewritten: the reopened
 * review decides what is owed back.
 */
async function updatePayoutAfterReopen(
  db: Database,
  orderId: string,
  payout: PayoutRow | undefined,
  reopenedBy: string,
): Promise<void> {
  if (!payout || payout.status === "paid") return;
  if (payout.status !== "cancelled") {
    await recomputePayoutRefunded(db, payout.id);
    return;
  }
  if (payout.blockedReason !== "refund") return;
  const [lost] = await db
    .select({ id: shopDispute.id })
    .from(shopDispute)
    .where(and(eq(shopDispute.orderId, orderId), eq(shopDispute.status, "lost")))
    .limit(1);
  if (lost) return;

  // The refund overwrote whatever held the payout before it. A sale cancelled after possession
  // stays cancelled; otherwise the delivery hold comes back if the item has not been handed over.
  if (!payout.orderLineId) return;
  const [cancellation] = await db
    .select({ id: shopRefund.id })
    .from(shopRefund)
    .where(
      and(
        eq(shopRefund.orderId, orderId),
        eq(shopRefund.orderLineId, payout.orderLineId),
        eq(shopRefund.source, "cancellation"),
      ),
    )
    .limit(1);
  if (cancellation) return;
  const [handedOver] = await db
    .select({ id: shopFulfilment.id })
    .from(shopFulfilment)
    .where(and(eq(shopFulfilment.orderId, orderId), isNotNull(shopFulfilment.possessionAt)))
    .limit(1);

  // The possession writers only stamp payouts held for possession, so one cancelled before the
  // item was handed over has no period: it takes the order's, or it could be paid inside it.
  let periodEndsAt: Date | null = null;
  if (handedOver) {
    const [ledger] = await db
      .select({ endsAt: shopPayoutLedger.cancellationPeriodEndsAt })
      .from(shopPayoutLedger)
      .where(eq(shopPayoutLedger.id, payout.id))
      .limit(1);
    if (!ledger?.endsAt) {
      const [order] = await db
        .select({ endsAt: shopOrder.refundPeriodEndsAt })
        .from(shopOrder)
        .where(eq(shopOrder.id, orderId))
        .limit(1);
      periodEndsAt = order?.endsAt ?? null;
    }
  }

  await recomputePayoutRefunded(db, payout.id);
  const reopened = await db
    .update(shopPayoutLedger)
    .set({
      status: "pending_refund_period",
      blockedReason: handedOver ? null : "pending_possession",
      ...(periodEndsAt
        ? { cancellationPeriodEndsAt: periodEndsAt, payoutDueAt: computePayoutDueAt(periodEndsAt) }
        : {}),
    })
    .where(
      and(
        eq(shopPayoutLedger.id, payout.id),
        eq(shopPayoutLedger.status, "cancelled"),
        eq(shopPayoutLedger.blockedReason, "refund"),
        sql`${shopPayoutLedger.refundedPence} + ${shopPayoutLedger.deductionsPence} < ${shopPayoutLedger.grossPence}`,
      ),
    )
    .returning({ id: shopPayoutLedger.id });
  if (reopened.length > 0) await restoreRefundsAfterReopen(db, orderId, payout.id, reopenedBy);
}

/**
 * A payout that comes back from cancelled takes its other refunds back too: rows closed because
 * the item was refunded in full are put back where their refund now is, and refunds raised while
 * it was cancelled (which got no adjustment) get theirs. A closed row whose refund is still
 * alive was closed for that reason: a lost dispute or a print swap never reopens a payout.
 */
async function restoreRefundsAfterReopen(
  db: Database,
  orderId: string,
  payoutId: string,
  reopenedBy: string,
): Promise<void> {
  const voided = await db
    .select({ adjustment: shopPayoutRefundAdjustment, refundStatus: shopRefund.status })
    .from(shopPayoutRefundAdjustment)
    .innerJoin(shopRefund, eq(shopRefund.id, shopPayoutRefundAdjustment.refundId))
    .where(
      and(
        eq(shopPayoutRefundAdjustment.payoutId, payoutId),
        eq(shopPayoutRefundAdjustment.status, "void"),
      ),
    )
    .orderBy(asc(shopPayoutRefundAdjustment.createdAt), asc(shopPayoutRefundAdjustment.id));
  for (const { adjustment, refundStatus } of voided) {
    if (adjustmentStatusForRefund(refundStatus) === "void") continue;
    await changeAdjustment(
      db,
      adjustment,
      { status: "waiting_for_refund" },
      "refund_adjustment.status_changed",
      REFUND_ADJUSTMENT_ACTOR,
      "payout_reopened",
    );
  }
  const alive = await db
    .select({ id: shopRefund.id })
    .from(shopRefund)
    .where(
      and(
        eq(shopRefund.orderId, orderId),
        ne(shopRefund.id, reopenedBy),
        inArray(shopRefund.status, ["pending", "failed", "succeeded"]),
      ),
    )
    .orderBy(asc(shopRefund.createdAt), asc(shopRefund.id));
  for (const refund of alive) {
    await reconcileRefundAdjustments(db, refund.id);
  }
}

/**
 * Brings the adjustments of one refund up to date with the refund as it stands: creates them
 * the first time, then moves them with the refund (waiting, failed, to review, void, reopened
 * after the bank sent the money back), and settles each payout they sit on. Safe to call after
 * any change to the refund, any number of times, in any order. Returns the rows it created, on
 * whichever of the order's payouts they went to.
 */
export async function reconcileRefundAdjustments(
  db: Database,
  refundId: string,
): Promise<CreatedRefundAdjustment[]> {
  const refund = await loadRefund(db, refundId);
  if (!refund) return [];
  const payouts = await lockOrderPayouts(db, refund.orderId);
  const payoutById = new Map(payouts.map((payout) => [payout.id, payout]));
  const created = await ensureAdjustments(db, refund, payouts);

  const rows = await db
    .select()
    .from(shopPayoutRefundAdjustment)
    .where(eq(shopPayoutRefundAdjustment.refundId, refund.id))
    .orderBy(asc(shopPayoutRefundAdjustment.payoutId));
  const payoutIds = new Set<string>();
  for (const row of rows) {
    const { reopened } = await followRefund(db, refund, row);
    if (reopened) {
      await updatePayoutAfterReopen(db, refund.orderId, payoutById.get(row.payoutId), refund.id);
    }
    payoutIds.add(row.payoutId);
  }
  for (const payoutId of [...payoutIds].sort()) {
    await settlePayout(db, payoutId);
  }
  return created;
}

/** Closes every adjustment still waiting, failed or to review on these payouts. Returns how many. */
async function voidOpenAdjustments(
  db: Database,
  payoutIds: readonly string[],
  reason: string,
  statuses: readonly AdjustmentRow["status"][] = HOLDING_REFUND_ADJUSTMENT_STATUSES,
): Promise<number> {
  if (payoutIds.length === 0) return 0;
  const open = await db
    .select()
    .from(shopPayoutRefundAdjustment)
    .where(
      and(
        inArray(shopPayoutRefundAdjustment.payoutId, [...payoutIds]),
        inArray(shopPayoutRefundAdjustment.status, [...statuses]),
      ),
    )
    .orderBy(asc(shopPayoutRefundAdjustment.payoutId), asc(shopPayoutRefundAdjustment.refundId));
  let closed = 0;
  for (const row of open) {
    const updated = await changeAdjustment(
      db,
      row,
      { status: "void" },
      "refund_adjustment.voided",
      REFUND_ADJUSTMENT_ACTOR,
      reason,
    );
    if (updated) closed += 1;
  }
  return closed;
}

/**
 * A lost dispute cancels payouts, so no refund review can change anything on them any more:
 * every open adjustment on the payouts the dispute handler just cancelled is closed. A payout
 * already paid is not one of them; its review stays open.
 */
export async function voidOpenAdjustmentsForPayouts(
  db: Database,
  payoutIds: readonly string[],
  reason: string,
): Promise<number> {
  return voidOpenAdjustments(db, payoutIds, reason);
}

/** A payout cancelled by a print swap no longer has an artist waiting on a review. */
export async function voidOpenAdjustmentsForPayout(
  db: Database,
  payoutId: string,
  reason: string,
): Promise<number> {
  return voidOpenAdjustments(db, [payoutId], reason);
}

/**
 * A payout created after refunds were already on the order (a print swapped from a LAX-owned
 * print to an artist's) takes on the refunds still on their way, so it is held for them too.
 * Refunds that settled before the payout existed were LAX's own and are left alone.
 */
export async function adoptRefundsInProgress(db: Database, orderId: string): Promise<void> {
  const inProgress = await db
    .select({ id: shopRefund.id })
    .from(shopRefund)
    .where(and(eq(shopRefund.orderId, orderId), inArray(shopRefund.status, ["pending", "failed"])))
    .orderBy(asc(shopRefund.createdAt), asc(shopRefund.id));
  for (const refund of inProgress) {
    await reconcileRefundAdjustments(db, refund.id);
  }
}
