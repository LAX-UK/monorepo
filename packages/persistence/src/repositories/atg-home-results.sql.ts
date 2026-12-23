import { type SQL, sql } from "drizzle-orm";
import { atgLotEndedSql, atgLotSoldSql } from "./atg-lot-link.sql.js";
import { departmentOf } from "./home-sql.js";

/**
 * ATG results for the Bid admin home.
 *
 * Sales run on ATG (the white label) are never ended on LAX: the sale stays `draft`, no lot has a
 * winner and no LAX invoice exists. Their results live only on `atg_lot_link` and
 * `atg_auction_link`. This query object is the one place the home reads them, so each metric adds
 * a fragment instead of repeating the joins.
 *
 * Rules, shared by every fragment:
 * - A sale counts once its ATG auction is `public_marketplace` (private_test auctions never count,
 *   as in the Sales list summary) and is `closed` or past `remote_ends_at`: the poll never sets
 *   `closed`, only the staff Close action does. Test and deleted sales never count.
 * - A lot counts once ATG says it ended (sold, or an ended status), through `atgLotEndedSql`;
 *   it is sold by `atgLotSoldSql`.
 * - The result date is `atg_auction_link.remote_ends_at`, else the latest lot end time, else
 *   `closed_at`. See `ATG_RESULT_AT`.
 * - A lot or sale LAX already counts as ended (`status = 'ended'`) is left out here, so nothing is
 *   counted twice whichever path matches.
 * - Bids are not read. ATG's bid counts are not LAX bids, so the home draws no bids for these lots.
 *
 * The fragments read the aliases `s` (sale), `al` (atg_auction_link) and, for lots, `l` (lot) and
 * `ll` (atg_lot_link), which they declare themselves.
 */

/** When an ATG sale's lots count as having closed: remote_ends_at, else the last lot end, else closed_at. */
export const ATG_RESULT_AT = sql`coalesce(
  al.remote_ends_at,
  (SELECT max(ml.end_time) FROM lot ml WHERE ml.sale_id = s.id AND ml.deleted_at IS NULL),
  al.closed_at
)`;
const ATG_SALE_RESULT_AT = ATG_RESULT_AT;

/** Staff pressed Close, or the auction's end time has passed (the poll never sets `closed`). */
const ATG_AUCTION_RESULTS = sql`al.distribution = 'public_marketplace'
  AND (al.remote_status = 'closed' OR al.remote_ends_at <= now())`;

const ATG_LOT_SOLD = atgLotSoldSql(sql`ll.sold`, sql`ll.status`);
const ATG_LOT_ENDED = atgLotEndedSql(sql`ll.sold`, sql`ll.status`);
const HAMMER_PENCE = sql`CASE WHEN ${ATG_LOT_SOLD} THEN round(coalesce(ll.hammer_price, 0) * 100)::bigint ELSE 0 END`;

/** The lot-level department filter the reader builds (`join` and `where` read the alias `l`). */
export type AtgLotScope = { join: SQL; where: SQL };

export type AtgLotOutcome = "closed" | "sold";

/** What the home asks of ATG. A small port so the reader and its tests need not know the tables. */
export interface IAtgHomeResults {
  /** ATG lots that closed in `[start, end)`: `ts`, and `amount` (hammer pence) for sold lots. */
  lotEvents(input: {
    outcome: AtgLotOutcome;
    start: Date;
    end: Date;
    lot: AtgLotScope;
  }): SQL;
  /** ATG sales that closed in `[start, end)`: `ts` and a null `amount`. `filter` joins `s`. */
  saleEvents(input: { start: Date; end: Date; filter: SQL }): SQL;
  /** The same sales as rows for the By sale views: `id`, `title`, `department`, `end_time`, `platform`. */
  saleRows(input: { departments: readonly string[]; department: string | null }): SQL;
  /** Closed, sold and hammer per sale, for the given sales (ATG sales only; others have no row). */
  lotResultsBySale(saleIds: SQL): SQL;
  /** Closed and sold ATG lots per department; `scope` reads `ll`, `al` and `l`. */
  departmentRows(input: { scope: SQL; departments: readonly string[] }): SQL;
}

export class AtgHomeResults implements IAtgHomeResults {
  /** A lot in an ATG sale that has closed on ATG and that LAX has not itself ended. */
  private static readonly LOTS = sql`
    FROM atg_lot_link ll
    JOIN atg_auction_link al ON al.sale_id = ll.sale_id AND ${ATG_AUCTION_RESULTS}
    JOIN lot l ON l.id = ll.lot_id AND l.deleted_at IS NULL AND l.status <> 'ended'
    JOIN sale s ON s.id = ll.sale_id AND s.is_test = false AND s.deleted_at IS NULL`;

  lotEvents(input: {
    outcome: AtgLotOutcome;
    start: Date;
    end: Date;
    lot: AtgLotScope;
  }): SQL {
    const sold = input.outcome === "sold";
    return sql`
      SELECT ${ATG_RESULT_AT} AS ts,
        ${sold ? HAMMER_PENCE : sql`NULL::bigint`} AS amount
      ${AtgHomeResults.LOTS}
      ${input.lot.join}
      WHERE ${ATG_LOT_ENDED} ${sold ? sql`AND ${ATG_LOT_SOLD}` : sql``}
        AND ${ATG_RESULT_AT} >= ${input.start} AND ${ATG_RESULT_AT} < ${input.end}
        ${input.lot.where}`;
  }

  saleEvents(input: { start: Date; end: Date; filter: SQL }): SQL {
    return sql`
      SELECT ${ATG_SALE_RESULT_AT} AS ts, NULL::bigint AS amount
      FROM sale s
      ${input.filter}
      JOIN atg_auction_link al ON al.sale_id = s.id AND ${ATG_AUCTION_RESULTS}
      WHERE s.is_test = false AND s.deleted_at IS NULL AND s.status <> 'ended'
        AND EXISTS (SELECT 1 FROM atg_lot_link x WHERE x.sale_id = s.id)
        AND ${ATG_SALE_RESULT_AT} >= ${input.start} AND ${ATG_SALE_RESULT_AT} < ${input.end}`;
  }

  saleRows(input: { departments: readonly string[]; department: string | null }): SQL {
    return sql`
      SELECT s.id, s.title, sd.slug AS department, ${ATG_SALE_RESULT_AT} AS end_time,
        'atg' AS platform
      FROM sale s
      JOIN atg_auction_link al ON al.sale_id = s.id AND ${ATG_AUCTION_RESULTS}
      LEFT JOIN LATERAL ${departmentOf("sale_categories", "sale_id", sql`s.id`, input.departments)} AS sd(slug) ON true
      WHERE s.is_test = false AND s.deleted_at IS NULL AND s.status <> 'ended'
        AND EXISTS (SELECT 1 FROM atg_lot_link x WHERE x.sale_id = s.id)
        AND ${ATG_SALE_RESULT_AT} IS NOT NULL
        ${input.department ? sql`AND sd.slug = ${input.department}` : sql``}`;
  }

  lotResultsBySale(saleIds: SQL): SQL {
    return sql`
      SELECT s.id AS sale_id,
        count(*)::int AS closed,
        count(*) FILTER (WHERE ${ATG_LOT_SOLD})::int AS sold,
        coalesce(sum(${HAMMER_PENCE}), 0)::bigint AS hammer
      ${AtgHomeResults.LOTS}
      WHERE ${ATG_LOT_ENDED} AND s.id IN ${saleIds}
      GROUP BY s.id`;
  }

  departmentRows(input: { scope: SQL; departments: readonly string[] }): SQL {
    return sql`
      SELECT ld.slug AS department,
        count(*)::int AS closed,
        count(*) FILTER (WHERE ${ATG_LOT_SOLD})::int AS sold
      ${AtgHomeResults.LOTS}
      LEFT JOIN LATERAL ${departmentOf("lot_categories", "lot_id", sql`l.id`, input.departments)} AS ld(slug) ON true
      WHERE ${ATG_LOT_ENDED} AND ${input.scope}
      GROUP BY ld.slug`;
  }
}
