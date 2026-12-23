import type { PublicBid } from "@auction/validators";
import type { PlaceBidWithIdempotencyInput } from "../place-bid.js";
import type { BiddingRouteOutcome } from "./bidding-route-http.js";

export interface IBiddingPlaceBidHttpApplicationService {
  /** The placed bid as the bidder may read it, fresh or replayed: never another bidder's row in full. */
  placeBid(input: PlaceBidWithIdempotencyInput): Promise<BiddingRouteOutcome<PublicBid>>;
}
