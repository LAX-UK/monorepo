import { bidUserProfile, salePaddle, saleRegistration } from "@auction/db/schema";
import { PADDLE_NUMBER_MAX } from "@auction/validators";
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

  async tryLockSale(saleId: string): Promise<boolean> {
    const result = await this.tx.execute(
      sql`select pg_try_advisory_xact_lock(hashtext(${`sale_paddle:${saleId}`})) as locked`,
    );
    return rowsOf<{ locked: boolean }>(result)[0]?.locked === true;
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
    countOwnAsHeld = false,
  ): Promise<boolean> {
    const notOwnLedgerRow = countOwnAsHeld
      ? sql`true`
      : sql`registration_id is distinct from ${registrationId}::uuid`;
    const result = await this.tx.execute(sql`
      select not exists (
        select 1 from sale_paddle
         where sale_id = ${saleId} and paddle_number = ${paddleNumber}
           and ${notOwnLedgerRow}
      ) and not exists (
        select 1 from sale_registration
         where sale_id = ${saleId} and paddle_number = ${paddleNumber}
           and id <> ${registrationId}::uuid
      ) as available`);
    return rowsOf<{ available: boolean }>(result)[0]?.available === true;
  }

  async lowestAvailable(
    saleId: string,
    minimum: number,
    maximum: number,
    registrationId: string,
    countOwnAsHeld = false,
  ): Promise<number | null> {
    const notOwnLedgerRow = countOwnAsHeld
      ? sql`true`
      : sql`registration_id is distinct from ${registrationId}::uuid`;
    const notOwnRegistration = countOwnAsHeld ? sql`true` : sql`id <> ${registrationId}::uuid`;
    // The answer is the minimum or the number after one that is held, so candidates are the held
    // numbers plus one: the work follows how many numbers the sale holds, not how large they are.
    const result = await this.tx.execute(sql`
      with held as (
        select paddle_number::bigint as n from sale_paddle
         where sale_id = ${saleId} and ${notOwnLedgerRow}
           and paddle_number between ${minimum} and ${maximum}
        union
        select paddle_number::bigint from sale_registration
         where sale_id = ${saleId} and ${notOwnRegistration}
           and paddle_number between ${minimum} and ${maximum}
      )
      select min(candidate.n) as paddle_number
        from (select ${minimum}::bigint as n union all select n + 1 from held) as candidate
       where candidate.n <= ${maximum}
         and not exists (select 1 from held where held.n = candidate.n)`);
    const found = rowsOf<{ paddle_number: string | number | null }>(result)[0]?.paddle_number;
    return found == null ? null : Number(found);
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

  async releaseRegistration(registrationId: string, reason: PaddleReleaseReason): Promise<void> {
    await this.tx
      .update(salePaddle)
      .set({ releasedAt: new Date(), releasedReason: reason })
      .where(and(eq(salePaddle.registrationId, registrationId), isNull(salePaddle.releasedAt)));
  }

  async reconcile(saleId: string): Promise<void> {
    // Ledger rows a registration no longer holds: it changed number or cleared it.
    await this.tx.execute(sql`
      update sale_paddle p
         set released_at = now(),
             released_reason = case when r.paddle_number is null then 'cleared' else 'changed' end
        from sale_registration r
       where p.sale_id = ${saleId} and p.registration_id = r.id and p.released_at is null
         and r.paddle_number is distinct from p.paddle_number`);
    // Numbers a registration holds that the ledger lacks (or holds as its own released row).
    // A number the ledger gives to another registration is left: the registration holds it, so it
    // is not free either way.
    await this.tx.execute(sql`
      insert into sale_paddle (sale_id, paddle_number, registration_id)
      select r.sale_id, r.paddle_number, r.id from sale_registration r
       where r.sale_id = ${saleId} and r.paddle_number between 1 and ${PADDLE_NUMBER_MAX}
         and not exists (
           select 1 from sale_paddle p
            where p.sale_id = r.sale_id and p.paddle_number = r.paddle_number
              and p.registration_id = r.id and p.released_at is null)
      on conflict (sale_id, paddle_number) do update
        set released_at = null, released_reason = null, assigned_at = now()
        where sale_paddle.registration_id = excluded.registration_id
          and sale_paddle.released_at is not null`);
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
