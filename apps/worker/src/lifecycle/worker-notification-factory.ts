import { formatMoneyMajor } from "@auction/email";
import { paymentDueNotification } from "@auction/finance-runtime";
import type { CreateNotificationRow } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";

/** Minimal notification row builder for worker-owned lot lifecycle (mirrors API factory). */
export class WorkerNotificationFactory {
  createWon(
    lot: Lot,
    winnerId: string,
    opts?: { hammerPrice?: string; totalDue?: string },
  ): CreateNotificationRow {
    return {
      userId: winnerId,
      type: "lot_won",
      title: "Congratulations — you won",
      message: `You won "${lot.title}". Complete payment from your portfolio when ready.`,
      lotId: lot.id,
      legalEntityId: lot.buyerLegalEntityId ?? null,
      meta: {
        lotTitle: lot.title,
        bidAmount: lot.currentPrice,
        ...(opts?.hammerPrice ? { hammerPrice: opts.hammerPrice } : {}),
        ...(opts?.totalDue ? { totalDue: opts.totalDue } : {}),
      },
    };
  }

  createEndedSeller(
    lot: Lot,
    sellerId: string,
    opts?: { hammerPrice?: string },
  ): CreateNotificationRow {
    const sold = typeof opts?.hammerPrice === "string" && opts.hammerPrice.length > 0;
    return {
      userId: sellerId,
      type: "lot_ended_seller",
      title: sold ? "Your lot has sold" : "Your lot closed unsold",
      message: sold
        ? `"${lot.title}" sold with a hammer price of ${formatMoneyMajor(opts?.hammerPrice) ?? opts?.hammerPrice}.`
        : `"${lot.title}" closed without a sale. Choose what happens next: relist it, offer it by private sale, or have it returned.`,
      lotId: lot.id,
      legalEntityId: lot.sellerLegalEntityId ?? null,
      meta: {
        lotTitle: lot.title,
        outcome: sold ? "sold" : "unsold",
        ...(sold && opts?.hammerPrice ? { hammerPrice: opts.hammerPrice } : {}),
      },
    };
  }

  createLost(lot: Lot, bidderId: string, legalEntityId: string | null): CreateNotificationRow {
    return {
      userId: bidderId,
      type: "lot_lost",
      title: "Lot ended",
      message: `The lot "${lot.title}" has ended. Another bidder had the winning bid.`,
      lotId: lot.id,
      legalEntityId,
      meta: { lotTitle: lot.title },
    };
  }

  /**
   * For a bidder on a lot that closed with no winner. Same type as `createLost`, so it follows the
   * same preference and shows in the same place; only the words differ.
   */
  createUnsold(lot: Lot, bidderId: string, legalEntityId: string | null): CreateNotificationRow {
    return {
      userId: bidderId,
      type: "lot_lost",
      title: "Lot did not sell",
      message: `The lot "${lot.title}" did not sell.`,
      lotId: lot.id,
      legalEntityId,
      meta: { lotTitle: lot.title, outcome: "unsold" },
    };
  }

  createEndingSoon(lot: Lot, userId: string, legalEntityId: string | null): CreateNotificationRow {
    return {
      userId,
      type: "lot_ending_soon",
      title: "Lot ending soon",
      message: `"${lot.title}" ends in about one hour.`,
      lotId: lot.id,
      legalEntityId,
      meta: { lotTitle: lot.title },
    };
  }

  createWatchlistStarting(lot: Lot, userId: string): CreateNotificationRow {
    return {
      userId,
      type: "watchlist_starting",
      title: "A lot you’re watching is now live",
      message: `"${lot.title}" is now accepting bids.`,
      lotId: lot.id,
      legalEntityId: null,
      meta: { lotTitle: lot.title },
    };
  }

  createWatchlistEndingSoon(lot: Lot, userId: string): CreateNotificationRow {
    return {
      userId,
      type: "watchlist_ending_soon",
      title: "A lot you’re watching ends soon",
      message: `"${lot.title}" ends in about one hour.`,
      lotId: lot.id,
      legalEntityId: null,
      meta: { lotTitle: lot.title },
    };
  }

  createPaymentDue(
    lot: Lot,
    buyerId: string,
    input: { paymentId: string; amount: string; checkoutUrl: string | null; dueDate?: string },
  ): CreateNotificationRow {
    return paymentDueNotification(lot, buyerId, input);
  }
}

export function notificationRowToPayload(
  row: CreateNotificationRow,
): import("@auction/persistence/interfaces").NotificationPayload {
  return {
    type: row.type,
    title: row.title,
    message: row.message,
    lotId: row.lotId,
    submissionId: row.submissionId,
    legalEntityId: row.legalEntityId,
    ...(row.meta != null ? { meta: row.meta } : {}),
  };
}
