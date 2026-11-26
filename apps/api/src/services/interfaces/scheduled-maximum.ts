import type { AbsenteeBidRow } from "@auction/persistence/interfaces";

/** A maximum left on a lot before it opens, waiting to be bid for the bidder from the opening. */
export type ScheduledMaximum = {
  id: string;
  lotId: string;
  /** The member who left it. */
  userId: string;
  /** The account it was left for. */
  buyerLegalEntityId: string;
  maxAmount: string;
  placedAt: Date;
  /** The member's name, set only on a staff read. */
  bidderName?: string | null;
};

export function toScheduledMaximum(row: AbsenteeBidRow): ScheduledMaximum {
  return {
    id: row.id,
    lotId: row.lotId,
    userId: row.userId,
    buyerLegalEntityId: row.buyerLegalEntityId,
    maxAmount: row.maxAmount,
    placedAt: row.placedAt,
  };
}
