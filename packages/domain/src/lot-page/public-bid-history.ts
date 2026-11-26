/** How a bid reached the lot, in the words the public history uses. */
export type PublicBidChannel = "online" | "room" | "phone";

const CHANNEL_BY_PLACED_VIA: Readonly<Record<string, PublicBidChannel>> = {
  web: "online",
  // A commission bid is left in advance and executed online when the lot opens.
  absentee: "online",
  saleroom: "room",
  telephone: "phone",
};

/** The public channel for a stored `placed_via`; an unrecorded one was placed online. */
export function publicBidChannel(placedVia: string | null | undefined): PublicBidChannel {
  return (placedVia ? CHANNEL_BY_PLACED_VIA[placedVia] : undefined) ?? "online";
}

/**
 * The last two digits of a sale paddle, zero-padded ("47", "07"): the only part of a paddle that
 * ever leaves the server for the public. `null` when the bidder holds no paddle.
 */
export function paddleEnding(paddleNumber: number | null | undefined): string | null {
  if (paddleNumber === null || paddleNumber === undefined) return null;
  if (!Number.isInteger(paddleNumber) || paddleNumber < 0) return null;
  return String(paddleNumber % 100).padStart(2, "0");
}

/** How a masked paddle reads on screen: "Paddle ••47". */
export function maskedPaddleLabel(ending: string): string {
  return `Paddle ••${ending}`;
}

/** How a masked paddle is announced: "Paddle ending 47". */
export function maskedPaddleAccessibleName(ending: string): string {
  return `Paddle ending ${ending}`;
}

/** What a bid reads as when its bidder holds no paddle in the sale. */
export const UNPADDLED_BIDDER_LABEL = "Bidder";

/** One row of the public history: the bidder's paddle masked to its last two digits, no account. */
export type PublicBidHistoryEntry = {
  /** Last two digits of the bidder's sale paddle; `null` when they hold none. */
  paddleEnding: string | null;
  amount: string;
  channel: PublicBidChannel;
  placedAt: string;
  /** The row is the viewer's own bid, so the page can say "You". */
  isViewer: boolean;
};

export type PublicBidHistory = {
  entries: PublicBidHistoryEntry[];
  /** Every bid on the lot, not only those listed. */
  total: number;
};

type BidRowForHistory = {
  amount: string;
  placedVia?: string | null;
  createdAt: Date | string;
  /** Whether the viewer's account placed this bid. */
  placedByViewer: boolean;
  /** Last two digits of the bidder's sale paddle, when they hold one (see {@link paddleEnding}). */
  paddleEnding?: string | null;
};

/** Anonymises bids for the public: only what a bidder in the room could see or hear. */
export function toPublicBidHistory(
  rows: readonly BidRowForHistory[],
  total: number,
): PublicBidHistory {
  return {
    entries: rows.map((row) => ({
      amount: row.amount,
      channel: publicBidChannel(row.placedVia),
      placedAt: new Date(row.createdAt).toISOString(),
      isViewer: row.placedByViewer,
      paddleEnding: row.paddleEnding ?? null,
    })),
    total: Math.max(total, rows.length),
  };
}
