import type { Database } from "@auction/db";
import { sql } from "drizzle-orm";
import type {
  IAdminSaleLiveProgressReader,
  SaleLiveProgressRow,
} from "../interfaces/admin-sale-live-progress.reader.js";
import { list, num, rowsOf } from "./home-sql.js";

const asDateOrNull = (v: unknown): Date | null => {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v : new Date(String(v));
};

/** Three grouped reads for however many sales are asked about, never one per sale. */
export class DrizzleAdminSaleLiveProgressReader implements IAdminSaleLiveProgressReader {
  constructor(private readonly db: Database) {}

  async readProgress(saleIds: readonly string[]): Promise<Map<string, SaleLiveProgressRow>> {
    const out = new Map<string, SaleLiveProgressRow>();
    if (saleIds.length === 0) return out;
    const ids = list(saleIds);
    const [lots, bids, bidders] = await Promise.all([
      this.db.execute(sql`
        SELECT l.sale_id,
          count(*) AS total,
          count(*) FILTER (WHERE l.status = 'ended') AS closed,
          count(*) FILTER (WHERE l.status = 'ended' AND l.winner_id IS NOT NULL) AS sold,
          COALESCE(sum(round(l.current_price * 100)) FILTER (
            WHERE l.status = 'ended' AND l.winner_id IS NOT NULL), 0) AS hammer,
          min(l.end_time) FILTER (WHERE l.status IN ('scheduled', 'active')) AS next_close,
          (array_agg(l.lot_number ORDER BY l.end_time, l.lot_number)
            FILTER (WHERE l.status IN ('scheduled', 'active')))[1] AS next_number
        FROM lot l
        WHERE l.sale_id IN ${ids} AND l.deleted_at IS NULL
        GROUP BY l.sale_id
      `),
      this.db.execute(sql`
        SELECT l.sale_id, count(*) AS n
        FROM bid b JOIN lot l ON l.id = b.lot_id
        WHERE l.sale_id IN ${ids}
        GROUP BY l.sale_id
      `),
      this.db.execute(sql`
        SELECT sale_id, count(*) AS n FROM sale_registration
        WHERE sale_id IN ${ids} AND status = 'approved'
        GROUP BY sale_id
      `),
    ]);
    const bidsBySale = new Map(rowsOf(bids).map((r) => [String(r.sale_id), num(r.n)]));
    const biddersBySale = new Map(rowsOf(bidders).map((r) => [String(r.sale_id), num(r.n)]));
    for (const r of rowsOf(lots)) {
      const saleId = String(r.sale_id);
      out.set(saleId, {
        saleId,
        lotsTotal: num(r.total),
        lotsClosed: num(r.closed),
        lotsSold: num(r.sold),
        hammerPence: num(r.hammer),
        nextLotClosesAt: asDateOrNull(r.next_close),
        nextLotNumber:
          r.next_number === null || r.next_number === undefined ? null : num(r.next_number),
        bids: bidsBySale.get(saleId) ?? 0,
        bidders: biddersBySale.get(saleId) ?? 0,
      });
    }
    // A sale with no lots yet still has bidders and (in theory) no bids.
    for (const saleId of saleIds) {
      if (out.has(saleId)) continue;
      out.set(saleId, {
        saleId,
        lotsTotal: 0,
        lotsClosed: 0,
        lotsSold: 0,
        hammerPence: 0,
        nextLotClosesAt: null,
        nextLotNumber: null,
        bids: bidsBySale.get(saleId) ?? 0,
        bidders: biddersBySale.get(saleId) ?? 0,
      });
    }
    return out;
  }
}
