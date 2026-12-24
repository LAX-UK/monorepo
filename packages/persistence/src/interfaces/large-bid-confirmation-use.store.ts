import type { Database } from "@auction/db";

/**
 * Makes a large-bid confirmation token single-use (bid limits design, "Confirmation token"). One
 * row per used token id; the table's primary key decides a race, so two requests that present the
 * same token at the same moment cannot both succeed.
 */
export interface ILargeBidConfirmationUseStore {
  /**
   * Records the token as used, inside the caller's transaction, so the use commits or rolls back
   * with the bid it confirms. `true` when this call used it; `false` when it had been used before.
   * A second caller racing on the same token waits for the first to finish, then gets `false` if
   * the first committed, or `true` if the first rolled back.
   */
  claim(tokenId: string, conn: Database): Promise<boolean>;
}
