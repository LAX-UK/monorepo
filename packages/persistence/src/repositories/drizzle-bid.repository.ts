import type { Database } from "@auction/db";
import { bid, lot } from "@auction/db/schema";
import type { InferSelectModel, SQL } from "drizzle-orm";
import { and, asc, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { CreateBidRow, IBidRepository } from "../interfaces/index.js";
import { mapBidRow } from "../lib/entity-row-mappers.js";

function rowsFromExecute(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && "rows" in result) {
    return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
  }
  return [];
}

/**
 * Settlement tie-break between bids of the same amount on a proxy-bidding lot: the standing
 * leader first. A proxy answers an equal bid at that amount and keeps the lead because its
 * maximum is the earlier one, but its answer is the later row. Sealed and Dutch lots keep
 * "earliest bid wins".
 */
function leadsEarlierOnTie(isWinning: SQL, lotId: SQL): SQL {
  return sql`(${isWinning} AND EXISTS (
    SELECT 1 FROM lot tie_lot
    WHERE tie_lot.id = ${lotId} AND tie_lot.auction_type IN ('english', 'buy_it_now')
  ))`;
}

export class DrizzleBidRepository implements IBidRepository {
  constructor(private readonly db: Database) {}

  async create(row: CreateBidRow) {
    const [created] = await this.db
      .insert(bid)
      .values({
        lotId: row.lotId,
        bidderId: row.placedByUserId,
        subjectId: row.placedByUserId,
        buyerLegalEntityId: row.buyerLegalEntityId,
        amount: row.amount,
        isWinning: row.isWinning,
        isAutoBid: row.isAutoBid,
        maxAutoBidAmount: row.maxAutoBidAmount,
        maxAutoBidSetAt:
          row.maxAutoBidAmount == null ? null : (row.maxAutoBidSetAt ?? sql`clock_timestamp()`),
        autoBidStepAmount: row.autoBidStepAmount ?? null,
        placedVia: row.placedVia ?? null,
        telephoneBookingId: row.telephoneBookingId ?? null,
        clerkUserId: row.clerkUserId ?? null,
        internalPlacementKey: row.internalPlacementKey ?? null,
      })
      .returning();
    if (!created) throw new Error("Failed to create bid");
    return mapBidRow(created);
  }

  async findByInternalPlacementKey(key: string) {
    const rows = await this.db.select().from(bid).where(eq(bid.internalPlacementKey, key)).limit(1);
    const row = rows[0];
    return row ? mapBidRow(row) : null;
  }

  async findHighestForLot(lotId: string) {
    const rows = await this.db
      .select()
      .from(bid)
      .where(eq(bid.lotId, lotId))
      .orderBy(desc(bid.amount))
      .limit(1);
    const row = rows[0];
    return row ? mapBidRow(row) : null;
  }

  async listForLot(lotId: string, limit: number) {
    const rows = await this.db
      .select()
      .from(bid)
      .where(eq(bid.lotId, lotId))
      .orderBy(desc(bid.createdAt))
      .limit(limit);
    return rows.map(mapBidRow);
  }

  async countForLot(lotId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(bid)
      .where(eq(bid.lotId, lotId));
    return row?.count ?? 0;
  }

  async listForLotSettlement(lotId: string, limit: number) {
    const rows = await this.db
      .select()
      .from(bid)
      .where(eq(bid.lotId, lotId))
      .orderBy(
        desc(bid.amount),
        sql`${leadsEarlierOnTie(sql`${bid.isWinning}`, sql`${bid.lotId}`)} DESC`,
        asc(bid.createdAt),
      )
      .limit(limit);
    return rows.map(mapBidRow);
  }

  async findEligibleBidsForLotClose(
    lotId: string,
    params: {
      sellerLegalEntityId: string | null;
      reservePrice: string | null;
      sort: "english" | "dutch";
    },
  ) {
    const reserveClause =
      params.reservePrice && params.reservePrice.trim() !== ""
        ? sql`AND b.amount::numeric >= ${params.reservePrice.trim()}::numeric`
        : sql``;

    const antiClause = params.sellerLegalEntityId
      ? sql`AND NOT EXISTS (
          SELECT 1 FROM legal_entity_member lem
          WHERE lem.legal_entity_id = ${params.sellerLegalEntityId}::uuid
            AND lem.user_id = b.bidder_id
            AND lem.removed_at IS NULL
            AND lem.accepted_at IS NOT NULL
        )
        AND b.buyer_legal_entity_id <> ${params.sellerLegalEntityId}::uuid
        AND NOT EXISTS (
          SELECT 1 FROM legal_entity_member mbuy
          INNER JOIN legal_entity_member msel ON mbuy.user_id = msel.user_id
          WHERE mbuy.legal_entity_id = b.buyer_legal_entity_id
            AND msel.legal_entity_id = ${params.sellerLegalEntityId}::uuid
            AND mbuy.removed_at IS NULL
            AND msel.removed_at IS NULL
            AND mbuy.accepted_at IS NOT NULL
            AND msel.accepted_at IS NOT NULL
        )`
      : sql``;

    // A suspended account cannot win at close, whatever it led with; the next eligible bid wins
    // or, if none, the lot is voided as `no_valid_winner`. Lifting the suspension restores it.
    const suspensionClause = sql`AND NOT EXISTS (
          SELECT 1 FROM bid_user_profile bup
          WHERE bup.user_id = b.bidder_id
            AND bup.suspended_at IS NOT NULL
        )`;

    const orderClause =
      params.sort === "dutch"
        ? sql`ORDER BY b.created_at ASC`
        : sql`ORDER BY b.amount::numeric DESC, ${leadsEarlierOnTie(sql`b.is_winning`, sql`b.lot_id`)} DESC, b.created_at ASC`;

    const res = await this.db.execute(sql`
      SELECT
        b.id,
        b.lot_id AS "lotId",
        b.bidder_id AS "bidderId",
        b.buyer_legal_entity_id AS "buyerLegalEntityId",
        b.amount,
        b.is_winning AS "isWinning",
        b.is_auto_bid AS "isAutoBid",
        b.max_auto_bid_amount AS "maxAutoBidAmount",
        b.created_at AS "createdAt"
      FROM bid b
      WHERE b.lot_id = ${lotId}::uuid
      ${reserveClause}
      ${antiClause}
      ${suspensionClause}
      ${orderClause}
      LIMIT 50
    `);

    const rawRows = rowsFromExecute(res);
    return rawRows.map((row) => {
      const typed = row as Record<string, unknown>;
      return mapBidRow({
        id: String(typed.id),
        lotId: String(typed.lotId),
        bidderId: String(typed.bidderId),
        buyerLegalEntityId: String(typed.buyerLegalEntityId),
        amount: typed.amount,
        isWinning: Boolean(typed.isWinning),
        isAutoBid: Boolean(typed.isAutoBid),
        maxAutoBidAmount: typed.maxAutoBidAmount ?? null,
        createdAt:
          typed.createdAt instanceof Date ? typed.createdAt : new Date(String(typed.createdAt)),
      } as InferSelectModel<typeof bid>);
    });
  }

  async findWinningBid(lotId: string) {
    const rows = await this.db
      .select()
      .from(bid)
      .where(and(eq(bid.lotId, lotId), eq(bid.isWinning, true)))
      .orderBy(desc(bid.amount), asc(bid.createdAt))
      .limit(1);
    const row = rows[0];
    return row ? mapBidRow(row) : null;
  }

  async aggregateBidderCeilings(lotId: string): Promise<Map<string, number>> {
    const rows = await this.db
      .select({
        bidderId: bid.bidderId,
        ceiling:
          sql<string>`max(greatest(${bid.amount}::numeric, coalesce(${bid.maxAutoBidAmount}::numeric, ${bid.amount}::numeric)))`.as(
            "ceiling",
          ),
      })
      .from(bid)
      .where(eq(bid.lotId, lotId))
      .groupBy(bid.bidderId);
    const m = new Map<string, number>();
    for (const r of rows) {
      m.set(r.bidderId, Number(r.ceiling));
    }
    return m;
  }

  async listBidderCeilingStates(lotId: string): Promise<
    Array<{
      bidderId: string;
      buyerLegalEntityId: string;
      ceiling: string;
      autoBidStepAmount: string | null;
      ceilingSetAt: Date | null;
    }>
  > {
    const res = await this.db.execute(sql`
      SELECT DISTINCT ON (bidder_id)
        bidder_id AS "bidderId",
        buyer_legal_entity_id AS "buyerLegalEntityId",
        (greatest(amount::numeric, coalesce(max_auto_bid_amount::numeric, amount::numeric)))::text AS ceiling,
        auto_bid_step_amount::text AS "autoBidStepAmount",
        CASE
          WHEN max_auto_bid_amount IS NOT NULL AND max_auto_bid_amount >= amount THEN
            COALESCE(
              max_auto_bid_set_at,
              (
                SELECT MIN(b2.created_at)
                FROM bid b2
                WHERE b2.lot_id = ${lotId}::uuid
                  AND b2.bidder_id = bid.bidder_id
                  AND b2.max_auto_bid_amount IS NOT NULL
              )
            )
          ELSE created_at
        END AS "ceilingSetAt"
      FROM bid
      WHERE lot_id = ${lotId}::uuid
      ORDER BY bidder_id,
        greatest(amount::numeric, coalesce(max_auto_bid_amount::numeric, amount::numeric)) DESC,
        created_at DESC
    `);
    return rowsFromExecute(res).map((row) => ({
      bidderId: String(row.bidderId),
      buyerLegalEntityId: String(row.buyerLegalEntityId),
      ceiling: String(row.ceiling),
      autoBidStepAmount:
        row.autoBidStepAmount == null || row.autoBidStepAmount === ""
          ? null
          : String(row.autoBidStepAmount),
      ceilingSetAt:
        row.ceilingSetAt == null
          ? null
          : row.ceilingSetAt instanceof Date
            ? row.ceilingSetAt
            : new Date(String(row.ceilingSetAt)),
    }));
  }

  async updateProxySettingsForBidderOnLot(
    lotId: string,
    bidderId: string,
    settings: { maxAutoBidAmount: string; autoBidStepAmount: string },
  ): Promise<number> {
    // Drizzle drops an `undefined` interpolation, which would leave a bare `::numeric` in the SQL
    // (`syntax error at or near "::"`). A bound `null` keeps the statement well formed.
    const newMax = settings.maxAutoBidAmount ?? null;
    const updated = await this.db
      .update(bid)
      .set({
        maxAutoBidAmount: settings.maxAutoBidAmount,
        autoBidStepAmount: settings.autoBidStepAmount,
        isAutoBid: true,
        maxAutoBidSetAt: sql`CASE
          WHEN ${bid.maxAutoBidAmount} IS NOT DISTINCT FROM ${newMax}::numeric
            THEN ${bid.maxAutoBidSetAt}
          ELSE clock_timestamp()
        END`,
      })
      .where(and(eq(bid.lotId, lotId), eq(bid.bidderId, bidderId)))
      .returning({ id: bid.id });
    return updated.length;
  }

  async findProxySettingsForBidderOnLot(lotId: string, bidderId: string) {
    const rows = await this.db
      .select({
        maxAutoBidAmount: bid.maxAutoBidAmount,
        autoBidStepAmount: bid.autoBidStepAmount,
        createdAt: bid.createdAt,
      })
      .from(bid)
      .where(
        and(
          eq(bid.lotId, lotId),
          eq(bid.bidderId, bidderId),
          or(isNotNull(bid.maxAutoBidAmount), eq(bid.isAutoBid, true)),
        ),
      )
      .orderBy(desc(bid.createdAt))
      .limit(1);
    const row = rows[0];
    if (!row?.maxAutoBidAmount) return null;
    return {
      maxAutoBidAmount: String(row.maxAutoBidAmount),
      autoBidStepAmount: row.autoBidStepAmount != null ? String(row.autoBidStepAmount) : null,
    };
  }

  async bidderHasProxyMaxOnLot(lotId: string, bidderId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: bid.id })
      .from(bid)
      .where(and(eq(bid.lotId, lotId), eq(bid.bidderId, bidderId), isNotNull(bid.maxAutoBidAmount)))
      .limit(1);
    return rows.length > 0;
  }

  async clearProxyAutoBidForBidderOnLot(lotId: string, bidderId: string): Promise<number> {
    const updated = await this.db
      .update(bid)
      .set({
        maxAutoBidAmount: null,
        maxAutoBidSetAt: null,
        isAutoBid: false,
        autoBidStepAmount: null,
      })
      .where(
        and(
          eq(bid.lotId, lotId),
          eq(bid.bidderId, bidderId),
          or(isNotNull(bid.maxAutoBidAmount), eq(bid.isAutoBid, true)),
        ),
      )
      .returning({ id: bid.id });
    return updated.length;
  }

  async listActiveProxyBidPairsForBuyerEntity(
    buyerLegalEntityId: string,
  ): Promise<{ lotId: string; bidderId: string }[]> {
    const rows = await this.db
      .selectDistinct({ lotId: bid.lotId, bidderId: bid.bidderId })
      .from(bid)
      .innerJoin(lot, eq(lot.id, bid.lotId))
      .where(
        and(
          eq(bid.buyerLegalEntityId, buyerLegalEntityId),
          eq(lot.status, "active"),
          or(isNotNull(bid.maxAutoBidAmount), eq(bid.isAutoBid, true)),
        ),
      );
    return rows.map((r) => ({ lotId: r.lotId, bidderId: r.bidderId }));
  }

  async listActiveProxyBidPairsForMemberOnEntity(
    placedByUserId: string,
    buyerLegalEntityId: string,
  ): Promise<{ lotId: string; bidderId: string }[]> {
    const rows = await this.db
      .selectDistinct({ lotId: bid.lotId, bidderId: bid.bidderId })
      .from(bid)
      .innerJoin(lot, eq(lot.id, bid.lotId))
      .where(
        and(
          eq(bid.buyerLegalEntityId, buyerLegalEntityId),
          eq(bid.bidderId, placedByUserId),
          eq(lot.status, "active"),
          or(isNotNull(bid.maxAutoBidAmount), eq(bid.isAutoBid, true)),
        ),
      );
    return rows.map((r) => ({ lotId: r.lotId, bidderId: r.bidderId }));
  }

  async listDistinctBidderIds(lotId: string) {
    const rows = await this.db
      .selectDistinct({ bidderId: bid.bidderId })
      .from(bid)
      .where(eq(bid.lotId, lotId));
    return rows.map((r) => r.bidderId);
  }

  async listDistinctBidderAccounts(lotId: string) {
    const rows = await this.db
      .selectDistinctOn([bid.bidderId], {
        userId: bid.bidderId,
        legalEntityId: bid.buyerLegalEntityId,
      })
      .from(bid)
      .where(eq(bid.lotId, lotId))
      .orderBy(bid.bidderId, desc(bid.createdAt));
    return rows;
  }

  async listForBidder(bidderId: string, limit: number) {
    const rows = await this.db
      .select()
      .from(bid)
      .where(eq(bid.bidderId, bidderId))
      .orderBy(desc(bid.createdAt))
      .limit(limit);
    return rows.map(mapBidRow);
  }

  async listForBidderOnLots(bidderId: string, lotIds: readonly string[]) {
    if (lotIds.length === 0) return [];
    // Bounded by the lots asked for, not by how many bids the person has placed elsewhere. Served
    // by bid_lot_id_amount_idx (lot_id leads) with the bidder as a filter on one lot's bids, or by
    // bid_bidder_id_idx; no new index is needed.
    const rows = await this.db
      .select()
      .from(bid)
      .where(and(eq(bid.bidderId, bidderId), inArray(bid.lotId, [...lotIds])))
      .orderBy(desc(bid.createdAt));
    return rows.map(mapBidRow);
  }

  async listForBuyerAccount(
    buyerLegalEntityId: string,
    bidderId: string | null,
    limit: number,
    saleId?: string,
  ) {
    const rows = await this.db
      .select()
      .from(bid)
      .where(
        and(
          eq(bid.buyerLegalEntityId, buyerLegalEntityId),
          bidderId ? eq(bid.bidderId, bidderId) : undefined,
          saleId
            ? inArray(
                bid.lotId,
                this.db.select({ id: lot.id }).from(lot).where(eq(lot.saleId, saleId)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(bid.createdAt))
      .limit(limit);
    return rows.map(mapBidRow);
  }

  async markWinningBid(lotId: string, bidId: string) {
    // Two steps avoid violating bid_one_winner_per_lot_uniq: a single UPDATE that
    // demotes the old winner and promotes the new bid can briefly have two winners.
    await this.clearWinningBid(lotId);
    await this.db.execute(sql`
      UPDATE bid
      SET is_winning = true
      WHERE lot_id = ${lotId}::uuid
        AND id = ${bidId}::uuid
    `);
  }

  async clearWinningBid(lotId: string) {
    await this.db.execute(sql`
      UPDATE bid
      SET is_winning = false
      WHERE lot_id = ${lotId}::uuid
        AND is_winning = true
    `);
  }
}
