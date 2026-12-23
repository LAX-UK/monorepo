import type { Database } from "@auction/db";
import { sale, saleRegistration } from "@auction/db/schema";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import type { ISalePaddleAllocator } from "../interfaces/sale-paddle-allocator.js";
import type {
  ApprovedPaddleOutcome,
  ApprovedPaddleWrittenHook,
  IApprovedRegistrationPaddleWriter,
} from "../interfaces/sale-paddle-backfill.repository.js";
import { createSalePaddleAllocator } from "./drizzle-sale-paddle.ledger.js";

/**
 * A paddle for a registration that was approved before approvals gave one, written under the
 * sale's paddle lock in one short transaction.
 */
export class DrizzleApprovedRegistrationPaddleWriter implements IApprovedRegistrationPaddleWriter {
  constructor(
    private readonly db: Database,
    private readonly paddles: ISalePaddleAllocator<DbTransaction> = createSalePaddleAllocator(),
  ) {}

  async assign(
    registrationId: string,
    options: { lockTimeoutMs: number; statementTimeoutMs: number },
    onWritten?: ApprovedPaddleWrittenHook,
  ): Promise<ApprovedPaddleOutcome> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select
        set_config('lock_timeout', ${millis(options.lockTimeoutMs)}, true),
        set_config('statement_timeout', ${millis(options.statementTimeoutMs)}, true)`);
      const [target] = await tx
        .select({ saleId: saleRegistration.saleId })
        .from(saleRegistration)
        .where(eq(saleRegistration.id, registrationId))
        .limit(1);
      if (!target) return { outcome: "skipped", reason: "changed" } as const;
      if (!(await this.paddles.tryLockSale(tx, target.saleId))) {
        return { outcome: "skipped", reason: "sale_busy" } as const;
      }
      // Read again under the lock: approvals, check-ins and bids may have moved on since the listing.
      const [row] = await tx
        .select({
          saleId: saleRegistration.saleId,
          userId: saleRegistration.userId,
          buyerLegalEntityId: saleRegistration.buyerLegalEntityId,
        })
        .from(saleRegistration)
        .innerJoin(sale, eq(sale.id, saleRegistration.saleId))
        .where(
          and(
            eq(saleRegistration.id, registrationId),
            eq(saleRegistration.status, "approved"),
            isNull(saleRegistration.paddleNumber),
            inArray(sale.status, ["scheduled", "active"]),
            isNull(sale.deletedAt),
          ),
        )
        .limit(1);
      if (!row) return { outcome: "skipped", reason: "changed" } as const;

      const allocation = await this.paddles.allocate(tx, { saleId: row.saleId, registrationId });
      const written = { ...row, registrationId, paddleNumber: allocation.paddleNumber };
      if (onWritten) await onWritten(tx, written);
      return { outcome: "assigned", ...written } as const;
    });
  }
}

const millis = (ms: number): string => `${Math.max(1, Math.floor(ms))}ms`;
