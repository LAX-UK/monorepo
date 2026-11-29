import { type LeadingRefusal, leadingRefusal } from "@auction/domain";
import type { NewBid } from "@auction/types";

/** What a strategy knows about the lot's current leader when it validates a bid. */
export type LeaderContext = {
  currentWinnerId?: string | null;
  currentWinnerLegalEntityId?: string | null;
  placedVia?: string | null;
};

/** The one "already leading" check every self-service strategy applies to a new bid. */
export function leadingRefusalForBid(bid: NewBid, ctx?: LeaderContext): LeadingRefusal | null {
  return leadingRefusal(
    {
      userId: ctx?.currentWinnerId ?? null,
      legalEntityId: ctx?.currentWinnerLegalEntityId ?? null,
    },
    {
      userId: bid.placedByUserId ?? bid.bidderId ?? null,
      legalEntityId: bid.buyerLegalEntityId ?? null,
    },
    ctx?.placedVia,
  );
}
