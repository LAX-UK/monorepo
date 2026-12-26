import { LONDON_TIME_ZONE, formatDayMonth, formatWeekday } from "@auction/datetime";
import type { Database } from "@auction/db";
import {
  shopArtwork,
  shopEdition,
  shopOrderLine,
  shopParty,
  shopPayoutLedger,
} from "@auction/db/schema";
import { editionDisplayLabel } from "@auction/shop-domain";
import { eq } from "drizzle-orm";
import type { ShopNotificationPublisher } from "../../../application/ports/shop-notification.publisher.js";

/** What sending needs from a transaction: the session to write in and the publisher. */
export type PayoutReducedEffects = {
  session: unknown;
  notifications: Pick<ShopNotificationPublisher, "queuePayoutReducedSeller">;
};

/**
 * What a change to the payout tells this sender: a confirmed refund review, or a full refund
 * cancelling the payout. The caller knows the artist part; everything else is read from the
 * payout as it now stands, so call it in the same transaction, after `refunded_pence` and
 * `net_pence` are written.
 */
export type SellerPayoutReducedInput = {
  /** The payout the review changed. */
  payoutId: string;
  /**
   * Identifies this change, so a replayed request or settlement never sends a second email. Use
   * the review's idempotency key or the id of the adjustment it confirmed or applied, never the
   * payout alone: a payout can be reviewed more than once, and each reduction is its own email.
   */
  reviewKey: string;
  /** The artist part this review confirmed, in pence. Zero when lax bears the whole refund. */
  artistPence: number;
  /** lax account's public origin, e.g. `https://account.lax.example`. */
  accountOrigin: string;
  /** The current time; defaults to now. Only a test sets it. */
  now?: Date;
};

/** "Fri 18 Dec", with the year when it is not this one. */
function payableOn(date: Date, now: Date): string {
  return `${formatWeekday(date, LONDON_TIME_ZONE)} ${formatDayMonth(date, LONDON_TIME_ZONE, now)}`;
}

/**
 * Tells the seller, once, that a refund review lowered their payout or that a full refund cancelled
 * it (D17): what the buyer was refunded for the print and what the payout is now ("no payout will
 * be made for it" when nothing is left). Nothing is sent when lax bears the whole refund or when
 * the seller has no sign-in (lax's own stock). A payout that has already been paid sends nothing
 * either: D12 records what is owed back and leaves recovery to staff by hand, and D17 names no
 * email for it. The email carries nothing about the buyer or why the refund was made.
 */
export async function notifySellerPayoutReduced(
  db: Database,
  tx: PayoutReducedEffects,
  input: SellerPayoutReducedInput,
): Promise<void> {
  if (input.artistPence <= 0) return;

  const [payout] = await db
    .select({
      status: shopPayoutLedger.status,
      netPence: shopPayoutLedger.netPence,
      payoutDueAt: shopPayoutLedger.payoutDueAt,
      cancellationPeriodEndsAt: shopPayoutLedger.cancellationPeriodEndsAt,
      sellerIdentitySubjectId: shopParty.identitySubjectId,
      artworkTitle: shopArtwork.title,
      editionNumber: shopEdition.editionNumber,
      proofNumber: shopEdition.proofNumber,
    })
    .from(shopPayoutLedger)
    .innerJoin(shopParty, eq(shopParty.id, shopPayoutLedger.ownerPartyId))
    .innerJoin(shopOrderLine, eq(shopOrderLine.id, shopPayoutLedger.orderLineId))
    .innerJoin(shopEdition, eq(shopEdition.id, shopOrderLine.editionId))
    .innerJoin(shopArtwork, eq(shopArtwork.id, shopEdition.artworkId))
    .where(eq(shopPayoutLedger.id, input.payoutId))
    .limit(1);
  if (!payout?.sellerIdentitySubjectId) return;
  // D12: after payment the artist part is recorded as owed back and recovered by hand. There is no
  // payout left to change, so the seller gets no automatic email for it.
  if (payout.status === "paid") return;

  // Before the delivery is recorded the payout has only a placeholder date, so none is promised.
  const hasRealDate = payout.status !== "cancelled" && payout.cancellationPeriodEndsAt !== null;
  await tx.notifications.queuePayoutReducedSeller(tx.session, {
    idempotencyKey: `payout-reduced-seller:${input.reviewKey}`,
    sellerIdentitySubjectId: payout.sellerIdentitySubjectId,
    artworkTitle: payout.artworkTitle,
    editionLabel: editionDisplayLabel(payout),
    refundedPence: input.artistPence,
    payoutNowPence: payout.netPence,
    payableOn: hasRealDate ? payableOn(payout.payoutDueAt, input.now ?? new Date()) : null,
    payoutUrl: `${input.accountOrigin.replace(/\/+$/, "")}/account/selling/payouts#payout-${input.payoutId}`,
  });
}
