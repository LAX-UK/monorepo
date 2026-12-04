import type { Database } from "@auction/db";
import { bidIdentityDirectory, bidUserProfile, saleRegistration } from "@auction/db/schema";
import { and, eq, isNotNull } from "drizzle-orm";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import type {
  CheckInUndoResult,
  IPaddleRepository,
  PaddleChangeResult,
  PaddleRegistrationRow,
  PaddleWrittenHook,
} from "../interfaces/paddle.repository.js";
import type { ISalePaddleAllocator } from "../interfaces/sale-paddle-allocator.js";
import { createSalePaddleAllocator } from "./drizzle-sale-paddle.ledger.js";

export class DrizzlePaddleRepository implements IPaddleRepository {
  constructor(
    private readonly db: Database,
    private readonly paddles: ISalePaddleAllocator<DbTransaction> = createSalePaddleAllocator(),
  ) {}

  async findBySaleAndPaddle(
    saleId: string,
    paddleNumber: number,
  ): Promise<PaddleRegistrationRow | null> {
    const [row] = await this.db
      .select({
        registrationId: saleRegistration.id,
        saleId: saleRegistration.saleId,
        userId: saleRegistration.userId,
        buyerLegalEntityId: saleRegistration.buyerLegalEntityId,
        paddleNumber: saleRegistration.paddleNumber,
        bidLimit: saleRegistration.bidLimit,
        checkedInAt: saleRegistration.checkedInAt,
        userName: bidIdentityDirectory.name,
        userEmail: bidIdentityDirectory.email,
        kycStatus: bidUserProfile.kycStatus,
      })
      .from(saleRegistration)
      .innerJoin(bidIdentityDirectory, eq(bidIdentityDirectory.subjectId, saleRegistration.userId))
      .innerJoin(bidUserProfile, eq(bidUserProfile.userId, saleRegistration.userId))
      .where(
        and(
          eq(saleRegistration.saleId, saleId),
          eq(saleRegistration.paddleNumber, paddleNumber),
          eq(saleRegistration.status, "approved"),
        ),
      )
      .limit(1);
    if (!row?.paddleNumber) return null;
    return {
      registrationId: row.registrationId,
      saleId: row.saleId,
      userId: row.userId,
      buyerLegalEntityId: row.buyerLegalEntityId,
      paddleNumber: row.paddleNumber,
      bidLimit: row.bidLimit,
      checkedInAt: row.checkedInAt,
      userName: row.userName,
      userEmail: row.userEmail,
      kycStatus: row.kycStatus,
    };
  }

  async findRegistrationById(saleId: string, registrationId: string) {
    const [row] = await this.db
      .select({
        id: saleRegistration.id,
        saleId: saleRegistration.saleId,
        userId: saleRegistration.userId,
        buyerLegalEntityId: saleRegistration.buyerLegalEntityId,
        status: saleRegistration.status,
        paddleNumber: saleRegistration.paddleNumber,
        bidLimit: saleRegistration.bidLimit,
        kycStatus: bidUserProfile.kycStatus,
        preferredPaddleNumber: bidUserProfile.preferredPaddleNumber,
      })
      .from(saleRegistration)
      .innerJoin(bidIdentityDirectory, eq(bidIdentityDirectory.subjectId, saleRegistration.userId))
      .innerJoin(bidUserProfile, eq(bidUserProfile.userId, saleRegistration.userId))
      .where(and(eq(saleRegistration.id, registrationId), eq(saleRegistration.saleId, saleId)))
      .limit(1);
    return row ?? null;
  }

  async listRosterForSale(saleId: string): Promise<PaddleRegistrationRow[]> {
    const rows = await this.db
      .select({
        registrationId: saleRegistration.id,
        saleId: saleRegistration.saleId,
        userId: saleRegistration.userId,
        buyerLegalEntityId: saleRegistration.buyerLegalEntityId,
        paddleNumber: saleRegistration.paddleNumber,
        bidLimit: saleRegistration.bidLimit,
        checkedInAt: saleRegistration.checkedInAt,
        userName: bidIdentityDirectory.name,
        userEmail: bidIdentityDirectory.email,
        kycStatus: bidUserProfile.kycStatus,
      })
      .from(saleRegistration)
      .innerJoin(bidIdentityDirectory, eq(bidIdentityDirectory.subjectId, saleRegistration.userId))
      .innerJoin(bidUserProfile, eq(bidUserProfile.userId, saleRegistration.userId))
      .where(
        and(
          eq(saleRegistration.saleId, saleId),
          eq(saleRegistration.status, "approved"),
          isNotNull(saleRegistration.paddleNumber),
          isNotNull(saleRegistration.checkedInAt),
        ),
      )
      .orderBy(saleRegistration.paddleNumber);
    return rows
      .filter((r) => r.paddleNumber != null)
      .map((r) => ({
        registrationId: r.registrationId,
        saleId: r.saleId,
        userId: r.userId,
        buyerLegalEntityId: r.buyerLegalEntityId,
        paddleNumber: r.paddleNumber as number,
        bidLimit: r.bidLimit,
        checkedInAt: r.checkedInAt,
        userName: r.userName,
        userEmail: r.userEmail,
        kycStatus: r.kycStatus,
      }));
  }

  async changePaddle(
    input: { saleId: string; registrationId: string; requestedPaddleNumber: number | null },
    onWritten?: PaddleWrittenHook<PaddleChangeResult>,
  ): Promise<PaddleChangeResult> {
    return this.db.transaction(async (tx) => {
      // The number held now is read under the sale lock, so it is the one the change gives up.
      await this.paddles.lockSale(tx, input.saleId);
      const [held] = await tx
        .select({ paddleNumber: saleRegistration.paddleNumber })
        .from(saleRegistration)
        .where(eq(saleRegistration.id, input.registrationId))
        .limit(1);
      const allocation = await this.paddles.allocate(tx, {
        saleId: input.saleId,
        registrationId: input.registrationId,
        requested: input.requestedPaddleNumber,
        replaceCurrent: true,
      });
      const result = { ...allocation, previousPaddleNumber: held?.paddleNumber ?? null };
      if (onWritten) await onWritten(tx, result);
      return result;
    });
  }

  async undoCheckIn(
    input: { saleId: string; registrationId: string },
    onWritten?: PaddleWrittenHook<CheckInUndoResult>,
  ): Promise<CheckInUndoResult | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(saleRegistration)
        .set({ checkedInAt: null })
        .where(
          and(
            eq(saleRegistration.id, input.registrationId),
            eq(saleRegistration.saleId, input.saleId),
            isNotNull(saleRegistration.checkedInAt),
          ),
        )
        .returning({
          registrationId: saleRegistration.id,
          saleId: saleRegistration.saleId,
          userId: saleRegistration.userId,
          buyerLegalEntityId: saleRegistration.buyerLegalEntityId,
          paddleNumber: saleRegistration.paddleNumber,
        });
      if (!row) return null;
      if (onWritten) await onWritten(tx, row);
      return row;
    });
  }
}

export { isPaddleUniqueViolation } from "../lib/paddle-unique-violation.js";
