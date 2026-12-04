import type { LotAuctionType, LotStatus, SaleDeliveryMode } from "@auction/types";

/** Raw facts about one account's part in one lot, as the database holds them. */
export type LotViewerRawFacts = {
  lotId: string;
  saleId: string | null;
  /** How the lot's sale is run; `null` for a lot with no sale. */
  saleDeliveryMode: SaleDeliveryMode | null;
  lotStatus: LotStatus;
  auctionType: LotAuctionType;
  /** Decimal strings, major units. */
  currentPrice: string;
  startingPrice: string;
  minBidIncrement: string;
  /** The account's registration for the lot's sale; `null` when it never registered. */
  registration: "pending" | "approved" | "rejected" | "withdrawn" | null;
  /** How that registration came to exist; `null` when there is none. */
  registrationOrigin: "requested" | "desk" | "automatic" | null;
  /** The person's paddle for the lot's sale once registered; `null` until one is given. */
  paddleNumber: number | null;
  /** The person's identity check is approved. */
  identityVerified: boolean;
  /** The ceiling of the person's own scheduled absentee bid on the lot, or `null`. Read only when `includeInRoom` is set. */
  absenteeMax: string | null;
  /** The account's telephone line for the lot: asked for, or confirmed by staff. */
  telephone: "none" | "requested" | "booked";
  /** The booking behind `telephone`, for a link to it; `null` when there is none. */
  telephoneBookingId: string | null;
  /** The account placed the winning bid on a lot still open. */
  leading: boolean;
  /** The account (or the person, for a personal account) won the lot. */
  won: boolean;
  /** The account has placed at least one bid on the lot. */
  hasBid: boolean;
  /** The account's highest bid, or `null`. */
  highestBid: string | null;
  /** The account's highest proxy ceiling or scheduled absentee bid, or `null`. */
  maxBid: string | null;
  /** The invoice behind a won lot, as far as its payment state needs it. */
  payment: {
    id: string;
    status:
      | "pending"
      | "authorized"
      | "captured"
      | "refunded"
      | "requires_manual_review"
      | "cancelled";
    raisedAt: Date;
    /** The due date stored on the invoice; `null` for a payment with no stored invoice. */
    dueAt: Date | null;
  } | null;
};

export type LotViewerFactsQuery = {
  lotIds: readonly string[];
  userId: string;
  /** The account the person is acting for. */
  legalEntityId: string;
  /**
   * Also read the person's own in-room standing: their absentee maximum, telephone line and
   * identity check. Lot cards leave it off; the lot page asks for it on the one lot it draws.
   */
  includeInRoom?: boolean | undefined;
};

/**
 * Reads one account's standing on several lots in a handful of queries, however many lots there
 * are. A lot the account has no part in still comes back, with empty facts.
 */
export interface ILotViewerFactsReader {
  load(query: LotViewerFactsQuery): Promise<LotViewerRawFacts[]>;
}
