import { paddleEnding } from "@auction/domain";
import type { IBidderPaddleReader } from "@auction/persistence/interfaces";
import type { Bid } from "@auction/types";
import { bidOwnerUserId } from "@auction/validators";

/** The fields of a bid that say which account placed it. */
type BidAccountFields = Pick<Bid, "bidderId" | "placedByUserId" | "buyerLegalEntityId">;

/** The last two paddle digits for the bids of one sale, looked up together. */
export type PaddleEndings = {
  /** The bidder's paddle ending, or `null` when they hold none (or the bid names no account). */
  forBid(bid: BidAccountFields): string | null;
};

const accountKey = (userId: string, legalEntityId: string): string => `${userId}:${legalEntityId}`;

function bidAccountKey(bid: BidAccountFields): string | null {
  const userId = bidOwnerUserId(bid);
  return userId && bid.buyerLegalEntityId ? accountKey(userId, bid.buyerLegalEntityId) : null;
}

const NO_PADDLES: PaddleEndings = { forBid: () => null };

/**
 * The one place a bid's bidder is matched to their sale paddle. A bid placed by staff on someone's
 * behalf carries that bidder's account, so it resolves to their paddle. One read serves every bid
 * given; a lot outside a sale, or no reader, resolves nothing. Only the last two digits are kept.
 */
export async function resolvePaddleEndings(
  reader: IBidderPaddleReader | null | undefined,
  saleId: string | null | undefined,
  bids: readonly BidAccountFields[],
): Promise<PaddleEndings> {
  if (!reader || !saleId) return NO_PADDLES;
  const accounts = new Map<string, { userId: string; legalEntityId: string }>();
  for (const bid of bids) {
    const userId = bidOwnerUserId(bid);
    if (userId && bid.buyerLegalEntityId) {
      accounts.set(accountKey(userId, bid.buyerLegalEntityId), {
        userId,
        legalEntityId: bid.buyerLegalEntityId,
      });
    }
  }
  if (accounts.size === 0) return NO_PADDLES;
  const rows = await reader.paddlesForBidders(saleId, [...accounts.values()]);
  const endings = new Map<string, string>();
  for (const row of rows) {
    const ending = paddleEnding(row.paddleNumber);
    if (ending) endings.set(accountKey(row.userId, row.legalEntityId), ending);
  }
  return {
    forBid: (bid) => {
      const key = bidAccountKey(bid);
      return key ? (endings.get(key) ?? null) : null;
    },
  };
}
