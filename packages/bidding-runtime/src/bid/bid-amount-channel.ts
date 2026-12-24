import type { PlaceBidPlacement } from "../ports.js";

/**
 * The way a bid reached the server, as far as the amount rules care. A confirmation token is good
 * for one channel only, so a token issued to a bidder on the lot page cannot confirm a maximum
 * sent through the auto-bid route, or a bid a clerk enters.
 */
export type BidAmountChannel = "web" | "auto_bid" | "absentee" | "telephone" | "saleroom";

export const BID_AMOUNT_CHANNELS: readonly BidAmountChannel[] = [
  "web",
  "auto_bid",
  "absentee",
  "telephone",
  "saleroom",
];

/** Channels where staff enter the bid for a client. The clerk is then the one who confirms. */
export function isStaffBidChannel(channel: BidAmountChannel): boolean {
  return channel === "telephone" || channel === "saleroom";
}

/**
 * The channel of a placement: the one the caller names (the auto-bid route and an absentee
 * booking place their bids through the same entry as the lot page), else the one the placement
 * says (`placedVia`), else a bid from the lot page.
 */
export function bidAmountChannel(input: {
  amountChannel?: BidAmountChannel | undefined;
  placement?: Pick<PlaceBidPlacement, "placedVia"> | undefined;
}): BidAmountChannel {
  if (input.amountChannel) return input.amountChannel;
  switch (input.placement?.placedVia) {
    case "telephone":
      return "telephone";
    case "saleroom":
      return "saleroom";
    case "absentee":
      return "absentee";
    default:
      return "web";
  }
}
