import { type LotCardBidViewer, lotCardBidAction } from "@/lib/lot-card/lot-card-bid-action";
import { type LotLifecycleKind, lotLifecycleCopy } from "@auction/domain";
import type { LotQuickLookOpenOptions, LotQuickLookVM } from "./types";

/** The words for a viewer who must sign in before they can bid; the bid area's own title. */
export const QUICK_LOOK_SIGN_IN_TO_BID = "Sign in to bid";

export type QuickLookMainAction =
  /** Goes to a page: the lot's bid area, the sale's register step, or the advance-bid dialog. */
  | { kind: "bid" | "register" | "leave_bid"; label: string; href: string }
  /** Signed out on an open lot: sign in first, then come back to the lot. */
  | { kind: "sign_in"; label: string }
  /** No action, or its place is kept while the viewer or the lot is read; nothing is drawn. */
  | null;

type ActionOptions = Pick<
  LotQuickLookOpenOptions,
  "isAuthenticated" | "bidSale" | "bidViewer" | "bidOffered"
>;

/** The lot takes bids now, as the lot page decides it: not while it is closing or bids are off. */
function biddingOpen(lifecycle: LotLifecycleKind | null): boolean {
  if (lifecycle === null) return true;
  const copy = lotLifecycleCopy(lifecycle);
  return copy.biddingOpen && copy.action !== "bid_disabled";
}

/** The opener's viewer: its read when it has one, else signed in or out with no register step. */
function viewerOf(options: ActionOptions): LotCardBidViewer {
  return options.bidViewer === undefined
    ? { signedIn: options.isAuthenticated, register: null }
    : options.bidViewer;
}

/**
 * The opener's options with the viewer's own right to take part (`useViewerMayTakePart`), so no
 * opener offers an action to a viewer who may not bid (staff), however little it knows of them;
 * while the session is being read the viewer is pending, as an opener's own pending read is.
 */
export function withViewerParticipation<T extends ActionOptions>(
  options: T,
  mayTakePart: boolean | null,
): T {
  if (mayTakePart === false) return { ...options, bidOffered: false };
  if (mayTakePart === null) return { ...options, bidViewer: null };
  return options;
}

/**
 * The quick look's main action for this viewer, worded exactly as the lot card and the lot page
 * word it ("Bid", "Register to bid", "Leave a bid", "Sign in to bid"). In-room lots (the card's own
 * `inRoomOnly` rule) and lots run on ATG never offer a web Bid; a lot whose status is not known
 * yet, a viewer still being read and a lot that is closing offer none.
 *
 * `lifecycle` is the lot page's own lifecycle for the lot (`quickLookLifecycle`), `null` when the
 * lot has none (run on ATG).
 */
export function quickLookMainAction(
  vm: LotQuickLookVM,
  options: ActionOptions,
  lifecycle: LotLifecycleKind | null,
): QuickLookMainAction {
  if (vm.external || vm.pending || options.bidOffered === false) return null;
  const viewer = viewerOf(options);
  // The viewer read is pending: whoever they turn out to be decides the action, so none yet.
  if (viewer === null) return null;
  const action = lotCardBidAction({
    lotStatus: vm.status,
    lotHref: vm.href,
    sale: options.bidSale ?? null,
    inRoomOnly: vm.inRoom === true,
    viewer,
  });
  if (!action || action.kind === "pending") return null;
  if (action.kind === "bid" && !biddingOpen(lifecycle)) return null;
  if (!viewer.signedIn && action.kind === "bid") {
    return { kind: "sign_in", label: QUICK_LOOK_SIGN_IN_TO_BID };
  }
  // The lot page's own bid area is where Bid lands, so it opens at that entry.
  return action.kind === "bid" ? { ...action, href: `${action.href}#lot-bid-entry` } : action;
}

/**
 * A main action may still appear: the viewer read is pending on a lot that offers one to some
 * viewer, or the lot's own status is still being read. View lot keeps the variant it will have
 * once that action is drawn, so it does not switch from primary to secondary under the pointer.
 */
export function quickLookMainActionPending(
  vm: LotQuickLookVM,
  options: ActionOptions,
  lifecycle: LotLifecycleKind | null,
  enriching: boolean,
): boolean {
  if (vm.external || options.bidOffered === false || vm.inRoom) return false;
  if (vm.pending) {
    if (!enriching) return false;
    // Whatever the status turns out to be, an open lot is the one that offers an action.
    return (
      lotCardBidAction({
        lotStatus: "active",
        lotHref: vm.href,
        sale: options.bidSale ?? null,
        viewer: null,
      }) !== null
    );
  }
  if (viewerOf(options) !== null) return false;
  const action = lotCardBidAction({
    lotStatus: vm.status,
    lotHref: vm.href,
    sale: options.bidSale ?? null,
    viewer: null,
  });
  if (action === null) return false;
  return action.kind === "pending" || biddingOpen(lifecycle);
}
