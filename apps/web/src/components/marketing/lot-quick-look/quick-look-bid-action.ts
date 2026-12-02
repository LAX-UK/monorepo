import { lotCardBidAction } from "@/lib/lot-card/lot-card-bid-action";
import type { LotQuickLookOpenOptions, LotQuickLookVM } from "./types";

/** The words for a viewer who must sign in before they can bid; the bid area's own title. */
export const QUICK_LOOK_SIGN_IN_TO_BID = "Sign in to bid";

export type QuickLookMainAction =
  /** Goes to a page: the lot's bid area, the sale's register step, or the advance-bid dialog. */
  | { kind: "bid" | "register" | "leave_bid"; label: string; href: string }
  /** Signed out on an open lot: sign in first, then come back to the lot. */
  | { kind: "sign_in"; label: string }
  /** The place is kept while the viewer is read; nothing is drawn. */
  | null;

/**
 * The quick look's main action for this viewer, worded exactly as the lot card and the lot page
 * word it ("Bid", "Register to bid", "Leave a bid", "Sign in to bid"). In-room lots (the card's own
 * `inRoomOnly` rule) and lots run on ATG never offer a web Bid.
 */
export function quickLookMainAction(
  vm: LotQuickLookVM,
  options: Pick<
    LotQuickLookOpenOptions,
    "isAuthenticated" | "bidSale" | "bidViewer" | "bidOffered"
  >,
): QuickLookMainAction {
  if (vm.external || options.bidOffered === false) return null;
  const action = lotCardBidAction({
    lotStatus: vm.status,
    lotHref: vm.href,
    sale: options.bidSale ?? null,
    inRoomOnly: vm.inRoom === true,
    viewer:
      options.bidViewer === undefined
        ? { signedIn: options.isAuthenticated, register: null }
        : options.bidViewer,
  });
  if (!action || action.kind === "pending") return null;
  if (!options.isAuthenticated && action.kind === "bid") {
    return { kind: "sign_in", label: QUICK_LOOK_SIGN_IN_TO_BID };
  }
  // The lot page's own bid area is where Bid lands, so it opens at that entry.
  return action.kind === "bid" ? { ...action, href: `${action.href}#lot-bid-entry` } : action;
}
