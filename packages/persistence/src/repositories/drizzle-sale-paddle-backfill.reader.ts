import type { Database } from "@auction/db";
import { sale, saleRegistration } from "@auction/db/schema";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type {
  ApprovedWithoutPaddle,
  CommittedBidderWithoutPaddle,
  ISalePaddleBackfillReader,
  PaddleBackfillSale,
} from "../interfaces/sale-paddle-backfill.repository.js";

/** Reads who still needs a paddle in a sale, in the order the backfill hands them out. */
export class DrizzleSalePaddleBackfillReader implements ISalePaddleBackfillReader {
  constructor(private readonly db: Database) {}

  async listSales(saleId?: string): Promise<PaddleBackfillSale[]> {
    const where = saleId
      ? and(eq(sale.id, saleId), isNull(sale.deletedAt))
      : and(inArray(sale.status, ["scheduled", "active"]), isNull(sale.deletedAt));
    return this.db
      .select({ saleId: sale.id, title: sale.title, status: sale.status })
      .from(sale)
      .where(where)
      .orderBy(asc(sale.startTime), asc(sale.id));
  }

  async approvedWithoutPaddle(
    saleId: string,
    page: { offset: number; limit: number },
  ): Promise<ApprovedWithoutPaddle[]> {
    return this.db
      .select({
        registrationId: saleRegistration.id,
        userId: saleRegistration.userId,
        buyerLegalEntityId: saleRegistration.buyerLegalEntityId,
      })
      .from(saleRegistration)
      .where(
        and(
          eq(saleRegistration.saleId, saleId),
          eq(saleRegistration.status, "approved"),
          isNull(saleRegistration.paddleNumber),
          inArray(saleRegistration.origin, ["requested", "desk"]),
        ),
      )
      .orderBy(
        sql`${saleRegistration.decidedAt} asc nulls last`,
        asc(saleRegistration.requestedAt),
        asc(saleRegistration.id),
      )
      .offset(page.offset)
      .limit(page.limit);
  }

  async committedBiddersWithoutPaddle(
    saleId: string,
    page: { offset: number; limit: number },
  ): Promise<CommittedBidderWithoutPaddle[]> {
    const result = await this.db.execute(sql`
      with commitments as (
        select b.bidder_id as user_id, b.buyer_legal_entity_id as entity_id, b.created_at as at
          from bid b join lot l on l.id = b.lot_id
         where l.sale_id = ${saleId}
        union all
        select a.user_id, a.buyer_legal_entity_id, a.placed_at
          from absentee_bid a join lot l on l.id = a.lot_id
         where l.sale_id = ${saleId} and a.status not in ('cancelled', 'voided')
        union all
        select t.user_id, t.buyer_legal_entity_id, t.created_at
          from telephone_bid_booking t
         where t.sale_id = ${saleId} and t.status <> 'cancelled'
      ), firsts as (
        select user_id, entity_id, min(at) as first_at from commitments group by user_id, entity_id
      )
      select f.user_id, f.entity_id, f.first_at
        from firsts f
        left join sale_registration r
          on r.sale_id = ${saleId} and r.user_id = f.user_id and r.buyer_legal_entity_id = f.entity_id
       where r.id is null
          or (r.status = 'approved' and r.origin = 'automatic' and r.paddle_number is null)
       order by f.first_at, f.user_id, f.entity_id
      offset ${page.offset} limit ${page.limit}`);
    const rows = (result as unknown as { rows?: CommittedRow[] }).rows ?? [];
    return rows.map((row) => ({
      userId: row.user_id,
      buyerLegalEntityId: row.entity_id,
      firstCommittedAt: new Date(row.first_at),
    }));
  }
}

type CommittedRow = { user_id: string; entity_id: string; first_at: string | Date };
