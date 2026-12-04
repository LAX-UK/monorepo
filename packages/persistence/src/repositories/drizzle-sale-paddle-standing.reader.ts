import type { Database } from "@auction/db";
import { legalEntityMember, lot, sale, saleRegistration } from "@auction/db/schema";
import type { LegalEntityMemberRole, SaleDeliveryMode } from "@auction/types";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type {
  ISalePaddleStandingReader,
  SalePaddleBuyer,
  SalePaddleStanding,
  SalePaddleTarget,
} from "../interfaces/sale-paddle-ensure.repository.js";

/**
 * The sale, the buyer's role and the buyer's registration for it, in one read. This is the read
 * every bid makes once a bidder holds a paddle, so it stays a single indexed lookup.
 */
export class DrizzleSalePaddleStandingReader implements ISalePaddleStandingReader {
  constructor(private readonly db: Database) {}

  async find(target: SalePaddleTarget, buyer: SalePaddleBuyer): Promise<SalePaddleStanding | null> {
    const saleMatch =
      "saleId" in target
        ? eq(sale.id, target.saleId)
        : eq(sale.id, sql`(select ${lot.saleId} from ${lot} where ${lot.id} = ${target.lotId})`);
    const [row] = await this.db
      .select({
        saleId: sale.id,
        saleStatus: sale.status,
        deliveryMode: sale.deliveryMode,
        memberRole: legalEntityMember.role,
        regStatus: saleRegistration.status,
        regOrigin: saleRegistration.origin,
        regPaddle: saleRegistration.paddleNumber,
      })
      .from(sale)
      .leftJoin(
        legalEntityMember,
        and(
          eq(legalEntityMember.legalEntityId, buyer.buyerLegalEntityId),
          eq(legalEntityMember.userId, buyer.userId),
          isNull(legalEntityMember.removedAt),
          isNotNull(legalEntityMember.acceptedAt),
        ),
      )
      .leftJoin(
        saleRegistration,
        and(
          eq(saleRegistration.saleId, sale.id),
          eq(saleRegistration.userId, buyer.userId),
          eq(saleRegistration.buyerLegalEntityId, buyer.buyerLegalEntityId),
        ),
      )
      .where(and(saleMatch, isNull(sale.deletedAt)))
      .limit(1);
    if (!row) return null;
    return {
      saleId: row.saleId,
      saleStatus: row.saleStatus,
      deliveryMode: row.deliveryMode as SaleDeliveryMode,
      memberRole: (row.memberRole ?? null) as LegalEntityMemberRole | null,
      registration:
        row.regStatus && row.regOrigin
          ? { status: row.regStatus, origin: row.regOrigin, paddleNumber: row.regPaddle }
          : null,
    };
  }
}
