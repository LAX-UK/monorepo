import type { Database } from "@auction/db";
import { bidLargeConfirmationUse } from "@auction/db/schema";
import type { ILargeBidConfirmationUseStore } from "../interfaces/large-bid-confirmation-use.store.js";

/**
 * Claims a confirmation token with `INSERT ... ON CONFLICT DO NOTHING` on the token id's primary
 * key. The role only needs INSERT on the table: it never reads or changes a row to decide.
 */
export class DrizzleLargeBidConfirmationUseStore implements ILargeBidConfirmationUseStore {
  async claim(tokenId: string, conn: Database): Promise<boolean> {
    const rows = await conn
      .insert(bidLargeConfirmationUse)
      .values({ tokenId })
      .onConflictDoNothing({ target: bidLargeConfirmationUse.tokenId })
      .returning({ tokenId: bidLargeConfirmationUse.tokenId });
    return rows.length === 1;
  }
}
