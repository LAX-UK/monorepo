import { LOT_ENDED_UNNAMED } from "@auction/types";
import { z } from "zod";
import type { ParsedBidUpdateFromRealtime } from "./lot-bid-update.js";
import { bidOwnerUserId, isViewersBid } from "./public-bid.js";

const moneyString = z.string();

/**
 * The `bid_placed` contract below (this record, `lotRealtimeBidPlacedSealedSchema` and
 * `lotRealtimeBidPlacedPublicSchema`) is also checked by hand, without Zod, in `lot-bid-update.ts`
 * for public pages. A change here needs the same change there; `lot-bid-update.test.ts` fails
 * until the two agree.
 */

/**
 * The bid in a `bid_placed` message. Anything not listed is stripped, so a whole bid row handed to
 * the encoder cannot carry a maximum, an account or a clerk onto the channel.
 *
 * On Redis (publisher to gateway) the record still names the bidder, so the gateway can tell each
 * socket whether the bid is its own. What a socket receives is {@link bidPlacedFrameForViewer}.
 */
export const lotRealtimeBidRecordSchema = z
  .object({
    id: z.string(),
    amount: moneyString,
    bidderId: z.string().optional(),
    placedByUserId: z.string().optional(),
    /** Per-lot opaque bidder reference, the same one the lot's bid history shows. */
    bidderRef: z.string().optional(),
    /** Set per socket by the gateway: whether this is the receiving viewer's own bid. */
    isViewerOwn: z.boolean().optional(),
    isAutoBid: z.boolean().optional(),
    autoBidStepAmount: z.string().nullable().optional(),
    placedVia: z.string().nullable().optional(),
  })
  .strip();

export type LotRealtimeBidRecord = z.infer<typeof lotRealtimeBidRecordSchema>;

export const lotRealtimeBidPlacedSealedSchema = z.object({
  type: z.literal("bid_placed"),
  lotId: z.string(),
  sealed: z.literal(true),
});

export const lotRealtimeBidPlacedPublicSchema = z.object({
  type: z.literal("bid_placed"),
  lotId: z.string(),
  bid: lotRealtimeBidRecordSchema,
  currentPrice: moneyString,
  emittedAt: z.number().optional(),
  outbidUserId: z.string().optional(),
  /** The least a bidder can bid after this bid, so a displaced bidder can bid again at once. */
  nextBidAmount: z.string().optional(),
  bidCount: z.number().optional(),
  reserveMet: z.boolean().optional(),
});

/**
 * The lot's close moved: a late bid extended it, or staff changed it. One event for both, so every
 * open page follows the close however it moved. `changedAt` is the publisher's clock just after the
 * change was saved; a lot read that began later already has this close (see `asOf` on the lot read).
 */
export const lotRealtimeLotExtendedSchema = z.object({
  type: z.literal("lot_extended"),
  lotId: z.string(),
  newEndTime: z.string(),
  changedAt: z.string().optional(),
});

/**
 * The lot opened: its start time came and the lifecycle made it active. It names no bidder and no
 * price; a page that hears it reads the lot, which carries everything else.
 */
export const lotRealtimeLotOpenedSchema = z.object({
  type: z.literal("lot_opened"),
  lotId: z.string(),
  /** The publisher's clock when the lot was made active. */
  openedAt: z.string().optional(),
  /** The lot's close, so an open page can start its countdown without reading the lot. */
  endTime: z.string().optional(),
});

/**
 * The lot's public bid history reads differently now, without a new bid: a bidder was given their
 * sale paddle, so rows that read "Bidder" read "Paddle ••NN". It names no bidder and no paddle; a
 * page that hears it reads the history again.
 */
export const lotRealtimeHistoryChangedSchema = z.object({
  type: z.literal("lot_history_changed"),
  lotId: z.string(),
});

export const lotRealtimeProxyCancelledSchema = z.object({
  type: z.literal("proxy_cancelled"),
  lotId: z.string(),
  bidderUserId: z.string(),
  reason: z.string().optional(),
});

/**
 * The lot ended. On Redis (publisher to gateway) the message names the winner and the winning bid,
 * so the gateway can tell the winner. What a socket receives is {@link lotEndedFrameForViewer}.
 * Anything not listed is stripped, so a field a publisher adds never reaches a browser.
 */
export const lotRealtimeLotEndedSchema = z.object({
  type: z.literal("lot_ended"),
  lotId: z.string(),
  winnerId: z.string().nullable().optional(),
  bidId: z.string().nullable().optional(),
  currentPrice: moneyString,
  status: z.string(),
  noSale: z.boolean().optional(),
  outcome: z.enum(["sold", "no_sale"]).optional(),
  noSaleReason: z
    .enum(["reserve_not_met", "no_bids", "clerk_passed", "sale_ended", "voided"])
    .optional(),
  reserveMet: z.boolean().optional(),
  hadBids: z.boolean().optional(),
  trigger: z
    .enum(["timed", "clerk_hammer", "clerk_no_sale", "onsite_sale_end", "early_close"])
    .optional(),
});

export type LotRealtimeLotEnded = z.infer<typeof lotRealtimeLotEndedSchema>;

export const lotRealtimeRedisMessageSchema = z.union([
  lotRealtimeBidPlacedSealedSchema,
  lotRealtimeBidPlacedPublicSchema,
  lotRealtimeLotExtendedSchema,
  lotRealtimeLotOpenedSchema,
  lotRealtimeHistoryChangedSchema,
  lotRealtimeProxyCancelledSchema,
  lotRealtimeLotEndedSchema,
]);

export type LotRealtimeRedisMessage = z.infer<typeof lotRealtimeRedisMessageSchema>;

export type LotRealtimeBidPlacedPublic = z.infer<typeof lotRealtimeBidPlacedPublicSchema>;

/** The socket a `bid_placed` frame is for: its signed-in user, and whether it is staff who may see bidders. */
export type BidFrameViewer = {
  userId?: string | null | undefined;
  canSeeBidders: boolean;
};

/**
 * The `bid_placed` frame one viewer receives. Staff who may see bidders get the message as
 * published. Everyone else gets the bid's amount, channel and the per-lot bidder reference, with
 * `isViewerOwn` saying whether it is theirs; only the bidder themselves also gets their user id and
 * proxy step, and only the displaced bidder learns they were the one outbid.
 */
export function bidPlacedFrameForViewer(
  message: LotRealtimeBidPlacedPublic,
  viewer: BidFrameViewer,
): LotRealtimeBidPlacedPublic {
  if (viewer.canSeeBidders) return message;
  const { bid, outbidUserId, ...rest } = message;
  const own = isViewersBid(bid, viewer);
  const owner = own ? bidOwnerUserId(bid) : undefined;
  // A message from a publisher older than `bidderRef` still names nobody: the bid id stands in.
  const bidderRef = bid.bidderRef ?? bid.id;
  return {
    ...rest,
    bid: {
      id: bid.id,
      amount: bid.amount,
      bidderId: owner ?? bidderRef,
      ...(owner ? { placedByUserId: owner } : {}),
      bidderRef,
      isViewerOwn: own,
      ...(bid.isAutoBid !== undefined ? { isAutoBid: bid.isAutoBid } : {}),
      ...(own && bid.autoBidStepAmount !== undefined
        ? { autoBidStepAmount: bid.autoBidStepAmount }
        : {}),
      ...(bid.placedVia !== undefined ? { placedVia: bid.placedVia } : {}),
    },
    ...(outbidUserId && viewer.userId === outbidUserId ? { outbidUserId } : {}),
  };
}

/** The socket a `lot_ended` frame is for: its signed-in user, and whether it is staff who run sales. */
export type LotEndedFrameViewer = {
  userId?: string | null | undefined;
  canSeeBidders: boolean;
};

/** Whether `viewer` is this lot's winner, or staff who may see who won; anyone else may not. */
export function mayLearnLotWinner(
  message: Pick<LotRealtimeLotEnded, "winnerId">,
  viewer: LotEndedFrameViewer,
): boolean {
  if (viewer.canSeeBidders) return true;
  return Boolean(viewer.userId && message.winnerId && viewer.userId === message.winnerId);
}

/**
 * The `lot_ended` frame one viewer receives. Staff who run sales and the winner get the message as
 * published. Everyone else gets how the lot ended (`outcome`, the price, the reason) but not who
 * won or which bid: a signed-out visitor can join the lot's room, so the frame names nobody (see
 * {@link LOT_ENDED_UNNAMED}).
 */
export function lotEndedFrameForViewer(
  message: LotRealtimeLotEnded,
  viewer: LotEndedFrameViewer,
): LotRealtimeLotEnded {
  if (mayLearnLotWinner(message, viewer)) return message;
  const { winnerId: _winnerId, bidId: _bidId, ...anonymous } = message;
  return message.outcome === "sold" || message.winnerId
    ? { ...anonymous, winnerId: LOT_ENDED_UNNAMED, bidId: LOT_ENDED_UNNAMED }
    : anonymous;
}

export function parseLotRealtimeRedisMessage(raw: unknown): LotRealtimeRedisMessage | null {
  const parsed = lotRealtimeRedisMessageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function encodeBidPlacedSealedRedisMessage(lotId: string): string {
  return JSON.stringify(
    lotRealtimeBidPlacedSealedSchema.parse({ type: "bid_placed", lotId, sealed: true }),
  );
}

export type EncodeBidPlacedPublicInput = {
  lotId: string;
  bid: LotRealtimeBidRecord;
  currentPrice: string;
  emittedAt?: number;
  outbidUserId?: string;
  nextBidAmount?: string;
  bidCount?: number;
  reserveMet?: boolean;
};

export function encodeBidPlacedPublicRedisMessage(input: EncodeBidPlacedPublicInput): string {
  const payload = lotRealtimeBidPlacedPublicSchema.parse({
    type: "bid_placed",
    lotId: input.lotId,
    bid: input.bid,
    currentPrice: input.currentPrice,
    emittedAt: input.emittedAt ?? Date.now(),
    ...(input.outbidUserId ? { outbidUserId: input.outbidUserId } : {}),
    ...(input.nextBidAmount ? { nextBidAmount: input.nextBidAmount } : {}),
    ...(input.bidCount != null ? { bidCount: input.bidCount } : {}),
    ...(input.reserveMet !== undefined ? { reserveMet: input.reserveMet } : {}),
  });
  return JSON.stringify(payload);
}

export function encodeLotExtendedRedisMessage(input: {
  lotId: string;
  newEndTime: string;
  changedAt?: string;
}): string {
  return JSON.stringify(
    lotRealtimeLotExtendedSchema.parse({
      type: "lot_extended",
      lotId: input.lotId,
      newEndTime: input.newEndTime,
      ...(input.changedAt ? { changedAt: input.changedAt } : {}),
    }),
  );
}

export function encodeLotOpenedRedisMessage(input: {
  lotId: string;
  openedAt?: string;
  endTime?: string;
}): string {
  return JSON.stringify(
    lotRealtimeLotOpenedSchema.parse({
      type: "lot_opened",
      lotId: input.lotId,
      ...(input.openedAt ? { openedAt: input.openedAt } : {}),
      ...(input.endTime ? { endTime: input.endTime } : {}),
    }),
  );
}

export function encodeLotHistoryChangedRedisMessage(input: { lotId: string }): string {
  return JSON.stringify(
    lotRealtimeHistoryChangedSchema.parse({ type: "lot_history_changed", lotId: input.lotId }),
  );
}

export function encodeProxyCancelledRedisMessage(input: {
  lotId: string;
  bidderUserId: string;
  reason?: string;
}): string {
  return JSON.stringify(
    lotRealtimeProxyCancelledSchema.parse({
      type: "proxy_cancelled",
      lotId: input.lotId,
      bidderUserId: input.bidderUserId,
      ...(input.reason ? { reason: input.reason } : {}),
    }),
  );
}

export function bidPlacedRedisMessageToBidUpdate(
  message: LotRealtimeRedisMessage,
): ParsedBidUpdateFromRealtime | null {
  if (message.type !== "bid_placed" || "sealed" in message) return null;
  const bid = message.bid;
  const bidderId = bid.placedByUserId ?? bid.bidderId;
  if (!bidderId) return null;
  const placedByUserId = bid.placedByUserId ?? bid.bidderId ?? bidderId;
  return {
    lotId: message.lotId,
    bidId: bid.id,
    bidderId,
    amount: bid.amount,
    currentPrice: message.currentPrice,
    placedByUserId,
    ...(message.outbidUserId ? { outbidUserId: message.outbidUserId } : {}),
    ...(message.emittedAt != null ? { emittedAt: message.emittedAt } : {}),
    isAutoBid: bid.isAutoBid === true,
    ...(bid.autoBidStepAmount != null ? { autoBidStepAmount: bid.autoBidStepAmount } : {}),
    ...(bid.placedVia != null ? { placedVia: bid.placedVia } : {}),
    ...(message.bidCount != null ? { bidCount: message.bidCount } : {}),
    ...(message.reserveMet !== undefined ? { reserveMet: message.reserveMet } : {}),
  };
}

/** Sealed active lots must never expose bidder-identifying fields on non-admin fan-out. */
export function sealedBidPlacedHasNoBidderIdentity(payload: LotRealtimeRedisMessage): boolean {
  if (payload.type !== "bid_placed" || !("sealed" in payload)) return false;
  return payload.sealed === true && !("bid" in payload);
}
