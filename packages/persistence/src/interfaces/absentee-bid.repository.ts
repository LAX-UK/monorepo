import type { absenteeBid } from "@auction/db/schema";
import type { InferSelectModel } from "drizzle-orm";

export type AbsenteeBidRow = InferSelectModel<typeof absenteeBid>;

export interface IAbsenteeBidRepository {
  insertScheduled(input: {
    lotId: string;
    userId: string;
    buyerLegalEntityId: string;
    maxAmount: string;
  }): Promise<{ id: string } | null>;
  expireStaleExecutingLeases(cutoff: Date): Promise<void>;
  /** Executing rows whose lease expired (for durable-key reconciliation). */
  listStaleExecuting(cutoff: Date): Promise<AbsenteeBidRow[]>;
  listScheduledForLot(lotId: string): Promise<AbsenteeBidRow[]>;
  /** A person's own scheduled maximums across accounts, newest first. */
  listScheduledForBidder(userId: string, limit: number): Promise<AbsenteeBidRow[]>;
  /** An account's scheduled maximums; `userId` narrows to one member's, `saleId` to one sale. */
  listScheduledForBuyerAccount(
    buyerLegalEntityId: string,
    userId: string | null,
    limit: number,
    saleId?: string,
  ): Promise<AbsenteeBidRow[]>;
  /** How many maximums are waiting on a sale's lots. */
  countScheduledForSale(saleId: string): Promise<number>;
  /**
   * Gives the caller's still-scheduled maximum on a lot a new amount; `placedAt` moves to now, as a
   * fresh booking. `null` when none is waiting.
   */
  replaceScheduledAmount(input: {
    lotId: string;
    userId: string;
    buyerLegalEntityId: string;
    maxAmount: string;
  }): Promise<{ id: string } | null>;
  markVoided(id: string, cancellationReason: string): Promise<void>;
  markLost(id: string, cancellationReason?: string): Promise<void>;
  claimExecuting(id: string, executingAt: Date): Promise<boolean>;
  markExecuted(id: string, executedBidId: string): Promise<void>;
}
