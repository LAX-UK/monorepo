import type { Database } from "@auction/db";
import { saleRegistration } from "@auction/db/schema";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type {
  BidderAccountRef,
  BidderPaddleRow,
  IBidderPaddleReader,
} from "../interfaces/bidder-paddle.reader.js";

export class DrizzleBidderPaddleReader implements IBidderPaddleReader {
  constructor(private readonly db: Database) {}

  async paddlesForBidders(
    saleId: string,
    bidders: readonly BidderAccountRef[],
  ): Promise<readonly BidderPaddleRow[]> {
    if (bidders.length === 0) return [];
    const userIds = [...new Set(bidders.map((bidder) => bidder.userId))];
    const rows = await this.db
      .select({
        userId: saleRegistration.userId,
        legalEntityId: saleRegistration.buyerLegalEntityId,
        paddleNumber: saleRegistration.paddleNumber,
      })
      .from(saleRegistration)
      .where(
        and(
          eq(saleRegistration.saleId, saleId),
          inArray(saleRegistration.userId, userIds),
          isNotNull(saleRegistration.paddleNumber),
        ),
      );
    const wanted = new Set(bidders.map((bidder) => `${bidder.userId}:${bidder.legalEntityId}`));
    return rows.flatMap((row) =>
      row.paddleNumber !== null && wanted.has(`${row.userId}:${row.legalEntityId}`)
        ? [{ userId: row.userId, legalEntityId: row.legalEntityId, paddleNumber: row.paddleNumber }]
        : [],
    );
  }
}
