import type { Database } from "@auction/db";
import type { absenteeBid } from "@auction/db/schema";
import type { Lot } from "@auction/types";
import type { InferSelectModel } from "drizzle-orm";

export type AbsenteeBidRow = InferSelectModel<typeof absenteeBid>;

export interface IAbsenteeBidRepository {
  /**
   * Locks a lot that has not opened (`FOR UPDATE`) in the caller's transaction, so the opening
   * cannot start while a maximum is booked. Returns the locked row, read on `conn`; `null` when the lot has opened, is deleted or is gone. The row carries no category ids. Callers
   * that also take an organisation lock take this one first: the bid pipeline orders them the
   * same way (lot, then organisation).
   */
  lockScheduledLot(lotId: string, conn: Database): Promise<Lot | null>;
  /** `conn` books the maximum inside a caller's transaction (for example after a locked limit check). */
  insertScheduled(
    input: {
      lotId: string;
      userId: string;
      buyerLegalEntityId: string;
      maxAmount: string;
      /** When the bidder confirmed a large maximum at booking; replay never asks again. */
      largeConfirmedAt?: Date | null;
    },
    conn?: Database,
  ): Promise<{ id: string } | null>;
  expireStaleExecutingLeases(cutoff: Date): Promise<void>;
  /** Executing rows whose lease expired (for durable-key reconciliation). */
  listStaleExecuting(cutoff: Date): Promise<AbsenteeBidRow[]>;
  listScheduledForLot(lotId: string): Promise<AbsenteeBidRow[]>;
  /**
   * Open lots (not deleted) that still hold a maximum nobody has bid, waiting or stuck executing
   * since before `staleExecutingBefore`: the opening replay did not finish for them. Oldest first,
   * at most `limit` lots.
   */
  listActiveLotIdsAwaitingReplay(limit: number, staleExecutingBefore: Date): Promise<string[]>;
  /**
   * Puts a maximum that was claimed but never bid back to `scheduled`. `false` when it is no
   * longer executing, or a newer scheduled maximum of the same account already holds the place.
   */
  returnToScheduled(id: string): Promise<boolean>;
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
   * Replaces the caller's still-scheduled maximum on a lot: the old one is closed as `voided`
   * with reason "replaced" and a new one is booked, in one transaction. Only while the lot has
   * not opened; `null` when the lot has opened or none is waiting. With `conn` the caller's
   * transaction is used and its `lockScheduledLot` lock is relied on; without it the method opens
   * a transaction and takes that lock itself.
   */
  replaceScheduledAmount(
    input: {
      lotId: string;
      userId: string;
      buyerLegalEntityId: string;
      maxAmount: string;
      /** When the bidder confirmed a large maximum at booking; replay never asks again. */
      largeConfirmedAt?: Date | null;
    },
    conn?: Database,
  ): Promise<{ id: string } | null>;
  markVoided(id: string, cancellationReason: string): Promise<void>;
  /**
   * Settles a maximum as lost. By default a waiting or executing one; a caller that has not
   * claimed the row passes `["scheduled"]`, so it can never overwrite a claim another replay holds.
   */
  markLost(
    id: string,
    cancellationReason?: string,
    from?: readonly ("scheduled" | "executing")[],
  ): Promise<void>;
  claimExecuting(id: string, executingAt: Date): Promise<boolean>;
  markExecuted(id: string, executedBidId: string): Promise<void>;
}
