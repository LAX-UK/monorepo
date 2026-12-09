import { ATG_BID_LABEL } from "@/lib/catalog/atg-public-copy";
import type { BidCoverViewer } from "@/lib/marketing-cover/bid-cover.adapter";

/** How a live sale takes bids, which decides what its card can offer besides "View lots". */
export type LiveCardBidding =
  /** Run on ATG: bidding and registration happen on LAX Auctions. */
  | { kind: "atg"; href: string }
  /** In the room only: no web bid or registration from the home page. */
  | { kind: "in-room" }
  /** Online or hybrid on LAX: registration starts on the sale page. */
  | { kind: "web"; registerHref: string };

/** Who is looking: staff, or a visitor by where they stand with the sale's registration. */
export type LiveCardViewer = BidCoverViewer | "staff";

/** The card's second action beside "View lots": a link or a quiet status line. */
export type LiveCardAction =
  | { kind: "link"; label: string; href: string; external?: true }
  | { kind: "status"; label: string };

export const LIVE_CARD_REGISTER_LABEL = "Register to bid";
export const LIVE_CARD_PENDING_LABEL = "Registration pending";
export const LIVE_CARD_REGISTERED_LABEL = "You’re registered";

/**
 * The one decision table for a live card's second action, or `null` for "View lots" alone. Staff
 * get no bidding actions; a sale run on ATG sends everyone else to LAX Auctions; an in-room sale
 * takes no web registration; a declined registration is not offered another try from here.
 * Otherwise the action follows the viewer's registration, as the cover does.
 */
export function liveCardAction(
  bidding: LiveCardBidding,
  viewer: LiveCardViewer,
): LiveCardAction | null {
  if (viewer === "staff") return null;
  if (bidding.kind === "atg")
    return { kind: "link", label: ATG_BID_LABEL, href: bidding.href, external: true };
  if (bidding.kind === "in-room") return null;
  switch (viewer) {
    case "declined":
      return null;
    case "pending":
      return { kind: "status", label: LIVE_CARD_PENDING_LABEL };
    case "approved":
      return { kind: "status", label: LIVE_CARD_REGISTERED_LABEL };
    case "anonymous":
      return { kind: "link", label: LIVE_CARD_REGISTER_LABEL, href: bidding.registerHref };
  }
}

/**
 * Whether the card can ever offer a second action to this viewer. Staff and an in-room sale never
 * get one, so the row draws no action slot for them; the rest depends on the registration, which
 * is read in the browser.
 */
export function liveCardMayOfferAction(bidding: LiveCardBidding, staff: boolean): boolean {
  return !staff && bidding.kind !== "in-room";
}

/** Whether the card needs the viewer's registration: only a signed-in buyer on a web sale has one. */
export function liveCardReadsViewer(bidding: LiveCardBidding, signedInBuyer: boolean): boolean {
  return bidding.kind === "web" && signedInBuyer;
}
