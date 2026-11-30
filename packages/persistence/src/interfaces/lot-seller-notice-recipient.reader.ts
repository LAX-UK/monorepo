import type { Database } from "@auction/db";

/**
 * Who hears about a lot's outcome on behalf of the selling account.
 * A lot is owned by a legal entity, never by one person, so the notice goes to the
 * entity's active owners, admins and consignors (and its primary admin).
 */
export interface ILotSellerNoticeRecipientReader {
  /** Distinct user ids; pass `tx` to read inside the caller's transaction. */
  listSellerNoticeUserIds(legalEntityId: string, tx?: Database): Promise<string[]>;
}
