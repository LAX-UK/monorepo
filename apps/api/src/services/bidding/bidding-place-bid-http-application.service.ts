import { publicBidForViewer } from "@auction/bidding-runtime";
import { typedPlaceBidRefusal } from "@auction/domain";
import type { PublicBid } from "@auction/validators";
import type { IBiddingPlaceBidHttpApplicationService } from "../interfaces/bidding-routes/bidding-place-bid-http.js";
import {
  type BiddingRouteOutcome,
  biddingRouteFromBidError,
} from "../interfaces/bidding-routes/bidding-route-http.js";
import type { IBidPlacerWithIdempotency } from "../interfaces/place-bid.js";
import type { IBidRefusalObserver } from "./bid-limit-refusal.notifier.js";

export class BiddingPlaceBidHttpApplicationService
  implements IBiddingPlaceBidHttpApplicationService
{
  constructor(
    private readonly bidPlacer: IBidPlacerWithIdempotency,
    /** Told about refused bids (for the bidding-limit notices); never delays the answer. */
    private readonly refusals: IBidRefusalObserver | null = null,
  ) {}

  async placeBid(
    input: Parameters<IBidPlacerWithIdempotency["placeBidWithIdempotency"]>[0],
  ): Promise<BiddingRouteOutcome<PublicBid>> {
    const out = await this.bidPlacer.placeBidWithIdempotency(input);
    // The placed row can be another bidder's proxy answer: it is shown to this bidder as anyone's
    // bid would be, their own maximum only on their own row. A replay is projected the same way.
    const viewer = { userId: input.placedByUserId };
    if (out.type === "replay") {
      return { kind: "replay", data: publicBidForViewer(out.body.data, viewer), status: 201 };
    }
    if (out.type === "err") {
      void this.refusals
        ?.refused({
          placedByUserId: input.placedByUserId,
          buyerLegalEntityId: input.buyerLegalEntityId,
          lotId: input.lotId,
          amount: Math.max(input.amount, input.maxAutoBidAmount ?? 0),
          error: out.error,
        })
        .catch(() => undefined);
      const route = biddingRouteFromBidError(out.error);
      const typed = typedPlaceBidRefusal(out.error.code, out.error.details);
      if (!typed) return route;
      return { kind: "err", error: { ...route.error, code: typed.code, details: typed.details } };
    }
    return { kind: "ok", data: publicBidForViewer(out.body.data, viewer), status: 201 };
  }
}
