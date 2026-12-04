import type { Database } from "@auction/db";
import { saleRegistration } from "@auction/db/schema";
import { and, eq, sql } from "drizzle-orm";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import type { ISalePaddleAllocator } from "../interfaces/sale-paddle-allocator.js";
import type {
  AutomaticPaddleOptions,
  AutomaticPaddleOutcome,
  AutomaticPaddleWrittenHook,
  IAutomaticSalePaddleWriter,
  SalePaddleBuyer,
} from "../interfaces/sale-paddle-ensure.repository.js";
import { createSalePaddleAllocator } from "./drizzle-sale-paddle.ledger.js";

/**
 * The automatic registration of a bidder who needs none, and its paddle, written in one
 * transaction under the sale's paddle lock.
 */
export class DrizzleAutomaticSalePaddleWriter implements IAutomaticSalePaddleWriter {
  constructor(
    private readonly db: Database,
    private readonly paddles: ISalePaddleAllocator<DbTransaction> = createSalePaddleAllocator(),
  ) {}

  async ensure(
    input: SalePaddleBuyer & { saleId: string },
    options: AutomaticPaddleOptions,
    onWritten?: AutomaticPaddleWrittenHook,
  ): Promise<AutomaticPaddleOutcome> {
    return this.db.transaction(async (tx) => {
      // set_config takes bind parameters where SET LOCAL does not; the limits end with the transaction.
      await tx.execute(sql`select
        set_config('lock_timeout', ${millis(options.lockTimeoutMs)}, true),
        set_config('statement_timeout', ${millis(options.statementTimeoutMs)}, true),
        set_config('idle_in_transaction_session_timeout', ${millis(options.transactionTimeoutMs)}, true)`);
      // Never wait for the sale: staff approvals and the desk hold this lock, and a bid's paddle can wait.
      if (!(await this.paddles.tryLockSale(tx, input.saleId))) {
        return { outcome: "skipped", reason: "sale_busy" } as const;
      }

      const existing = await this.findRegistration(tx, input);
      if (existing && !this.isAutomaticWithoutPaddle(existing)) {
        return {
          outcome: "skipped",
          reason:
            existing.origin === "automatic" && existing.status === "approved"
              ? "already_assigned"
              : "registration_decided",
        } as const;
      }

      const registration = existing ?? (await this.insertAutomatic(tx, input));
      if (!registration) {
        // A writer outside the lock made the row between the read and the insert: leave it be.
        return { outcome: "skipped", reason: "registration_decided" } as const;
      }

      const allocation = await this.paddles.allocate(tx, {
        saleId: input.saleId,
        registrationId: registration.id,
      });
      const written = {
        saleId: input.saleId,
        registrationId: registration.id,
        userId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        paddleNumber: allocation.paddleNumber,
        registrationCreated: existing == null,
      };
      if (onWritten) await onWritten(tx, written);
      return { outcome: "assigned", ...written } as const;
    });
  }

  private isAutomaticWithoutPaddle(row: RegistrationRow): boolean {
    return row.origin === "automatic" && row.status === "approved" && row.paddleNumber == null;
  }

  private async findRegistration(
    tx: DbTransaction,
    input: SalePaddleBuyer & { saleId: string },
  ): Promise<RegistrationRow | null> {
    const [row] = await tx
      .select({
        id: saleRegistration.id,
        status: saleRegistration.status,
        origin: saleRegistration.origin,
        paddleNumber: saleRegistration.paddleNumber,
      })
      .from(saleRegistration)
      .where(
        and(
          eq(saleRegistration.saleId, input.saleId),
          eq(saleRegistration.userId, input.userId),
          eq(saleRegistration.buyerLegalEntityId, input.buyerLegalEntityId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** Approved with no decider and no limit: nobody decided, and no limit is set on the bidder. */
  private async insertAutomatic(
    tx: DbTransaction,
    input: SalePaddleBuyer & { saleId: string },
  ): Promise<RegistrationRow | null> {
    const [row] = await tx
      .insert(saleRegistration)
      .values({
        saleId: input.saleId,
        userId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        status: "approved",
        origin: "automatic",
        decidedAt: new Date(),
        decidedByUserId: null,
        bidLimit: null,
      })
      .onConflictDoNothing()
      .returning({
        id: saleRegistration.id,
        status: saleRegistration.status,
        origin: saleRegistration.origin,
        paddleNumber: saleRegistration.paddleNumber,
      });
    return row ?? null;
  }
}

const millis = (ms: number): string => `${Math.max(1, Math.floor(ms))}ms`;

type RegistrationRow = {
  id: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  origin: "requested" | "desk" | "automatic";
  paddleNumber: number | null;
};
