import { bidUserProfile, salePaddle, saleRegistration } from "@auction/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { writeBidUserProfile } from "../bid-user-profile-sync.js";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import {
  type ISalePaddleLedger,
  type PaddleRegistrationState,
  type PaddleReleaseReason,
  SalePaddleConflictError,
} from "../interfaces/sale-paddle-allocator.js";
import { isPaddleUniqueViolation } from "../lib/paddle-unique-violation.js";
import { SalePaddleAllocator } from "../lib/sale-paddle-allocator.js";

/** The ledger on one Drizzle transaction. Every statement runs in the caller's transaction. */
export class DrizzleSalePaddleLedger implements ISalePaddleLedger {
  constructor(private readonly tx: DbTransaction) {}

  async lockSale(saleId: string): Promise<void> {
    await this.tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sale_paddle:${saleId}`}))`);
  }

  attempt<T>(work: (ledger: ISalePaddleLedger) => Promise<T>): Promise<T> {
    return this.tx.transaction((savepoint) => work(new DrizzleSalePaddleLedger(savepoint)));
  }

  async readRegistration(registrationId: string): Promise<PaddleRegistrationState | null> {
    const [row] = await this.tx
      .select({
        saleId: saleRegistration.saleId,
        userId: saleRegistration.userId,
        paddleNumber: saleRegistration.paddleNumber,
        preferredPaddleNumber: bidUserProfile.preferredPaddleNumber,
      })
      .from(saleRegistration)
      .leftJoin(bidUserProfile, eq(bidUserProfile.userId, saleRegistration.userId))
      .where(eq(saleRegistration.id, registrationId))
      .limit(1);
    return row ?? null;
  }

  async isAvailable(
    saleId: string,
    paddleNumber: number,
    registrationId: string,
  ): Promise<boolean> {
    const result = await this.tx.execute(sql`
      select not exists (
        select 1 from sale_paddle
         where sale_id = ${saleId} and paddle_number = ${paddleNumber}
           and registration_id is distinct from ${registrationId}::uuid
      ) and not exists (
        select 1 from sale_registration
         where sale_id = ${saleId} and paddle_number = ${paddleNumber}
           and id <> ${registrationId}::uuid
      ) as available`);
    return rowsOf<{ available: boolean }>(result)[0]?.available === true;
  }

  async lowestAvailable(saleId: string, minimum: number, registrationId: string): Promise<number> {
    const result = await this.tx.execute(sql`
      select candidate.n as paddle_number
        from generate_series(
          ${minimum}::int,
          (select greatest(coalesce(max(paddle_number), 0), ${minimum}::int) + 1
             from (
               select paddle_number from sale_paddle where sale_id = ${saleId}
               union all
               select paddle_number from sale_registration where sale_id = ${saleId}
             ) held)
        ) as candidate(n)
       where not exists (
         select 1 from sale_paddle
          where sale_id = ${saleId} and paddle_number = candidate.n
            and registration_id is distinct from ${registrationId}::uuid
       ) and not exists (
         select 1 from sale_registration
          where sale_id = ${saleId} and paddle_number = candidate.n
            and id <> ${registrationId}::uuid
       )
       order by candidate.n
       limit 1`);
    const found = rowsOf<{ paddle_number: number }>(result)[0]?.paddle_number;
    if (found == null) throw new Error("sale_paddle_no_number_available");
    return found;
  }

  async hold(saleId: string, paddleNumber: number, registrationId: string): Promise<void> {
    const written = await this.tx
      .insert(salePaddle)
      .values({ saleId, paddleNumber, registrationId })
      .onConflictDoUpdate({
        target: [salePaddle.saleId, salePaddle.paddleNumber],
        set: { releasedAt: null, releasedReason: null, assignedAt: new Date() },
        setWhere: eq(salePaddle.registrationId, registrationId),
      })
      .returning({ paddleNumber: salePaddle.paddleNumber });
    if (written.length === 0) throw new SalePaddleConflictError();
  }

  async release(saleId: string, paddleNumber: number, reason: PaddleReleaseReason): Promise<void> {
    await this.tx
      .update(salePaddle)
      .set({ releasedAt: new Date(), releasedReason: reason })
      .where(
        and(
          eq(salePaddle.saleId, saleId),
          eq(salePaddle.paddleNumber, paddleNumber),
          isNull(salePaddle.releasedAt),
        ),
      );
  }

  async setRegistrationPaddle(registrationId: string, paddleNumber: number | null): Promise<void> {
    await this.tx
      .update(saleRegistration)
      .set({ paddleNumber })
      .where(eq(saleRegistration.id, registrationId));
  }

  async rememberPreferred(userId: string, paddleNumber: number): Promise<void> {
    await writeBidUserProfile(this.tx, userId, { preferredPaddleNumber: paddleNumber });
  }

  isConflict(error: unknown): boolean {
    return error instanceof SalePaddleConflictError || isPaddleUniqueViolation(error);
  }
}

function rowsOf<Row>(result: unknown): Row[] {
  return (result as { rows?: Row[] }).rows ?? [];
}

/** The allocator over Drizzle transactions: the one used by every paddle path. */
export function createSalePaddleAllocator(): SalePaddleAllocator<DbTransaction> {
  return new SalePaddleAllocator((tx) => new DrizzleSalePaddleLedger(tx));
}
