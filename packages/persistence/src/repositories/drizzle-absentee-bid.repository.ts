import type { Database } from "@auction/db";
import { lotNotDeleted } from "@auction/db";
import { absenteeBid, lot } from "@auction/db/schema";
import type { Lot } from "@auction/types";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { IAbsenteeBidRepository } from "../interfaces/absentee-bid.repository.js";
import { mapLotRow } from "../lib/mappers/lot-row-mapper.js";
import { isPgUniqueViolation } from "../lib/pg-unique-violation.js";

/**
 * A maximum can still be settled while it waits or is being bid. Once it is executed, lost or
 * voided it stays so: opening replay and replay after a late insert can run side by side, and
 * the slower one must not rewrite what the other decided.
 */
const OPEN_STATUSES: ("scheduled" | "executing")[] = ["scheduled", "executing"];

export class DrizzleAbsenteeBidRepository implements IAbsenteeBidRepository {
  constructor(private readonly db: Database) {}

  async insertScheduled(
    input: {
      lotId: string;
      userId: string;
      buyerLegalEntityId: string;
      maxAmount: string;
      largeConfirmedAt?: Date | null;
    },
    conn: Database = this.db,
  ): Promise<{ id: string } | null> {
    const [row] = await conn
      .insert(absenteeBid)
      .values({
        lotId: input.lotId,
        userId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        maxAmount: input.maxAmount,
        status: "scheduled",
        largeConfirmedAt: input.largeConfirmedAt ?? null,
      })
      .returning({ id: absenteeBid.id });
    return row ?? null;
  }

  async expireStaleExecutingLeases(cutoff: Date): Promise<void> {
    await this.db
      .update(absenteeBid)
      .set({
        status: "lost",
        cancellationReason: "executing_lease_expired",
        executingAt: null,
      })
      .where(
        and(
          eq(absenteeBid.status, "executing"),
          or(isNull(absenteeBid.executingAt), lt(absenteeBid.executingAt, cutoff)),
        ),
      );
  }

  async listStaleExecuting(cutoff: Date) {
    return this.db
      .select()
      .from(absenteeBid)
      .where(
        and(
          eq(absenteeBid.status, "executing"),
          or(isNull(absenteeBid.executingAt), lt(absenteeBid.executingAt, cutoff)),
        ),
      );
  }

  async listScheduledForLot(lotId: string) {
    return this.db
      .select()
      .from(absenteeBid)
      .where(and(eq(absenteeBid.lotId, lotId), eq(absenteeBid.status, "scheduled")))
      .orderBy(desc(absenteeBid.maxAmount), asc(absenteeBid.placedAt));
  }

  async listActiveLotIdsAwaitingReplay(limit: number, staleExecutingBefore: Date) {
    const awaiting = or(
      eq(absenteeBid.status, "scheduled"),
      and(
        eq(absenteeBid.status, "executing"),
        or(isNull(absenteeBid.executingAt), lt(absenteeBid.executingAt, staleExecutingBefore)),
      ),
    );
    const rows = await this.db
      .select({ lotId: absenteeBid.lotId, waitingSince: sql<Date>`min(${absenteeBid.placedAt})` })
      .from(absenteeBid)
      .innerJoin(lot, eq(lot.id, absenteeBid.lotId))
      .where(and(awaiting, eq(lot.status, "active"), lotNotDeleted()))
      .groupBy(absenteeBid.lotId)
      .orderBy(sql`min(${absenteeBid.placedAt})`)
      .limit(limit);
    return rows.map((r) => r.lotId);
  }

  async returnToScheduled(id: string): Promise<boolean> {
    try {
      const [released] = await this.db
        .update(absenteeBid)
        .set({ status: "scheduled", executingAt: null })
        .where(and(eq(absenteeBid.id, id), eq(absenteeBid.status, "executing")))
        .returning({ id: absenteeBid.id });
      return released != null;
    } catch (e) {
      if (isPgUniqueViolation(e)) return false;
      throw e;
    }
  }

  async listScheduledForBidder(userId: string, limit: number) {
    return this.db
      .select()
      .from(absenteeBid)
      .where(and(eq(absenteeBid.userId, userId), eq(absenteeBid.status, "scheduled")))
      .orderBy(desc(absenteeBid.placedAt))
      .limit(limit);
  }

  async listScheduledForBuyerAccount(
    buyerLegalEntityId: string,
    userId: string | null,
    limit: number,
    saleId?: string,
  ) {
    return this.db
      .select()
      .from(absenteeBid)
      .where(
        and(
          eq(absenteeBid.buyerLegalEntityId, buyerLegalEntityId),
          eq(absenteeBid.status, "scheduled"),
          userId ? eq(absenteeBid.userId, userId) : undefined,
          saleId
            ? inArray(
                absenteeBid.lotId,
                this.db.select({ id: lot.id }).from(lot).where(eq(lot.saleId, saleId)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(absenteeBid.placedAt))
      .limit(limit);
  }

  async countScheduledForSale(saleId: string) {
    const [row] = await this.db
      .select({ maximums: sql<number>`count(*)::int` })
      .from(absenteeBid)
      .innerJoin(lot, eq(lot.id, absenteeBid.lotId))
      .where(and(eq(lot.saleId, saleId), eq(absenteeBid.status, "scheduled")));
    return row?.maximums ?? 0;
  }

  async lockScheduledLot(lotId: string, conn: Database): Promise<Lot | null> {
    const [waiting] = await conn
      .select()
      .from(lot)
      .where(and(eq(lot.id, lotId), eq(lot.status, "scheduled"), lotNotDeleted()))
      .for("update");
    // The row read under the lock, on the same connection: callers need no second read.
    // Category ids are not loaded (`mapLotRow` leaves them out), so the returned lot has none.
    return waiting ? mapLotRow(waiting) : null;
  }

  async replaceScheduledAmount(
    input: {
      lotId: string;
      userId: string;
      buyerLegalEntityId: string;
      maxAmount: string;
      largeConfirmedAt?: Date | null;
    },
    conn?: Database,
  ) {
    if (conn) return this.replaceUnderLotLock(conn, input);
    return this.db.transaction(async (tx) => {
      // Holding the lot row while it still waits keeps the opening from starting between this
      // check and the change: the opening reads the waiting maximums only after it commits.
      if (!(await this.lockScheduledLot(input.lotId, tx))) return null;
      return this.replaceUnderLotLock(tx, input);
    });
  }

  private async replaceUnderLotLock(
    tx: Database,
    input: {
      lotId: string;
      userId: string;
      buyerLegalEntityId: string;
      maxAmount: string;
      largeConfirmedAt?: Date | null;
    },
  ): Promise<{ id: string } | null> {
    // The old maximum is closed, never edited, so what the bidder once asked for stays on record.
    const closed = await tx
      .update(absenteeBid)
      .set({ status: "voided", cancellationReason: "replaced", cancelledAt: new Date() })
      .where(
        and(
          eq(absenteeBid.lotId, input.lotId),
          eq(absenteeBid.userId, input.userId),
          eq(absenteeBid.buyerLegalEntityId, input.buyerLegalEntityId),
          eq(absenteeBid.status, "scheduled"),
        ),
      )
      .returning({ id: absenteeBid.id });
    if (closed.length === 0) return null;
    const [row] = await tx
      .insert(absenteeBid)
      .values({
        lotId: input.lotId,
        userId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        maxAmount: input.maxAmount,
        status: "scheduled",
        largeConfirmedAt: input.largeConfirmedAt ?? null,
      })
      .returning({ id: absenteeBid.id });
    return row ?? null;
  }

  async markVoided(id: string, cancellationReason: string): Promise<void> {
    await this.db
      .update(absenteeBid)
      .set({ status: "voided", cancellationReason, executingAt: null })
      .where(and(eq(absenteeBid.id, id), inArray(absenteeBid.status, OPEN_STATUSES)));
  }

  async markLost(
    id: string,
    cancellationReason?: string,
    from: readonly ("scheduled" | "executing")[] = OPEN_STATUSES,
  ): Promise<void> {
    await this.db
      .update(absenteeBid)
      .set({
        status: "lost",
        ...(cancellationReason ? { cancellationReason } : {}),
        executingAt: null,
      })
      .where(and(eq(absenteeBid.id, id), inArray(absenteeBid.status, [...from])));
  }

  async claimExecuting(id: string, executingAt: Date): Promise<boolean> {
    const [claimed] = await this.db
      .update(absenteeBid)
      .set({ status: "executing", executingAt })
      .where(and(eq(absenteeBid.id, id), eq(absenteeBid.status, "scheduled")))
      .returning({ id: absenteeBid.id });
    return claimed != null;
  }

  async markExecuted(id: string, executedBidId: string): Promise<void> {
    await this.db
      .update(absenteeBid)
      .set({
        status: "executed",
        executedBidId,
        executingAt: null,
      })
      .where(and(eq(absenteeBid.id, id), inArray(absenteeBid.status, OPEN_STATUSES)));
  }
}
