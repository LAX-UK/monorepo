import type { Database } from "@auction/db";
import { type SQL, sql } from "drizzle-orm";
import type {
  HomeClosingSlot,
  HomeConsignmentFunnel,
  HomeDepartmentResult,
  HomeFlowKind,
  HomeFlowRow,
  HomeInterval,
  HomeIntervalKind,
  HomeMetricsGrain,
  HomeMetricsRange,
  HomePipeline,
  HomeSaleResult,
  HomeSaleRow,
  IAdminHomeMetricsReader,
} from "../interfaces/admin-home-metrics.reader.js";
import { ATG_RESULT_AT, AtgHomeResults, type IAtgHomeResults } from "./atg-home-results.sql.js";
import { type Rows, departmentOf, list, num, rowsOf } from "./home-sql.js";

const LONDON = "Europe/London";

/**
 * A payout the house owes a seller: a live status and a positive net. A clawback (status
 * `clawback_pending`, negative net) is money owed back to the house, so it is never counted here.
 * Reads the `po` alias of `payout`.
 */
const PAYOUT_OWED = sql`po.status IN ('scheduled', 'sending', 'in_transit', 'failed', 'transfer_blocked', 'paid') AND po.net_amount > 0`;
const SUBMITTED = sql`('submitted', 'under_review', 'approved', 'rejected', 'withdrawn', 'converted', 'changes_requested')`;

/** The slugs the registry holds are passed in by the caller; a filter names one of them. */
type Dept = { department: string | null; departments: readonly string[] };

function lotFilter(d: Dept): { join: SQL; where: SQL } {
  if (!d.department) return { join: sql``, where: sql`` };
  return {
    join: sql`JOIN LATERAL ${departmentOf("lot_categories", "lot_id", sql`l.id`, d.departments)} AS ld(slug) ON true`,
    where: sql`AND ld.slug = ${d.department}`,
  };
}

/**
 * Tenths of a day from `start` to `end`, or NULL when `end` is before `start`. A duration that
 * runs backwards is bad data: it would pull a mean below zero, so it is left out of the mean
 * (a NULL amount is not counted in `m`), never clamped to zero.
 */
function nonNegativeDuration(end: SQL, start: SQL): SQL {
  return sql`CASE WHEN ${end} >= ${start}
    THEN round(10 * extract(epoch FROM (${end} - ${start})) / 86400)::bigint END`;
}

function bucketKey(grain: HomeMetricsGrain): SQL {
  return grain === "hour"
    ? sql`to_char(date_trunc('hour', e.ts AT TIME ZONE ${LONDON}), 'YYYY-MM-DD"T"HH24')`
    : sql`to_char((e.ts AT TIME ZONE ${LONDON})::date, 'YYYY-MM-DD')`;
}

export class DrizzleAdminHomeMetricsReader implements IAdminHomeMetricsReader {
  constructor(
    private readonly db: Database,
    /** The department slugs from the one registry, passed in so this package stays below it. */
    private readonly departments: readonly string[],
    /** Where ATG results are read from; see `AtgHomeResults`. */
    private readonly atg: IAtgHomeResults = new AtgHomeResults(),
  ) {}

  private async run(query: SQL): Promise<Rows> {
    return rowsOf(await this.db.execute(query));
  }

  /** Each source is `ts` (when it happened) and `amount` (pence or tenths of a day, or null). */
  private flowSource(
    kind: HomeFlowKind,
    range: HomeMetricsRange,
    department: string | null,
    saleId: string | undefined,
  ): SQL {
    const { start, end } = range;
    const lot = lotFilter({ department, departments: this.departments });
    const closedLots = (extra: SQL, amount: SQL) => sql`
      SELECT l.end_time AS ts, ${amount} AS amount
      FROM lot l
      JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
      ${lot.join}
      WHERE l.status = 'ended' AND l.deleted_at IS NULL
        AND l.end_time >= ${start} AND l.end_time < ${end} ${extra} ${lot.where}`;

    const atgLots = (outcome: "closed" | "sold") =>
      this.atg.lotEvents({ outcome, start, end, lot });

    switch (kind) {
      case "lots_closed":
        return sql`${closedLots(sql``, sql`NULL::bigint`)} UNION ALL ${atgLots("closed")}`;
      case "lots_closed_bids":
        // LAX lots only: ATG gives no LAX bids, so its lots would only dilute the mean.
        return closedLots(sql``, sql`(SELECT count(*) FROM bid b WHERE b.lot_id = l.id)::bigint`);
      case "lots_sold":
        return sql`${closedLots(
          sql`AND l.winner_id IS NOT NULL`,
          sql`round(l.current_price * 100)::bigint`,
        )} UNION ALL ${atgLots("sold")}`;
      case "lots_ending":
        return sql`
          SELECT l.end_time AS ts, NULL::bigint AS amount
          FROM lot l
          JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE l.status IN ('scheduled', 'active', 'ended') AND l.deleted_at IS NULL
            AND l.end_time >= ${start} AND l.end_time < ${end}`;
      case "bids":
        return sql`
          SELECT b.created_at AS ts, NULL::bigint AS amount
          FROM bid b
          JOIN lot l ON l.id = b.lot_id
          JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE b.created_at >= ${start} AND b.created_at < ${end}`;
      case "bidders_first_seen":
        return sql`
          SELECT min(b.created_at) AS ts, NULL::bigint AS amount
          FROM bid b
          JOIN lot l ON l.id = b.lot_id
          JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE b.created_at >= ${start} AND b.created_at < ${end}
          GROUP BY b.bidder_id`;
      case "registrations":
        return sql`
          SELECT r.requested_at AS ts, NULL::bigint AS amount
          FROM sale_registration r
          JOIN sale s ON s.id = r.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE r.requested_at >= ${start} AND r.requested_at < ${end}
            AND r.status <> 'withdrawn'
            ${saleId ? sql`AND r.sale_id = ${saleId}` : sql``}`;
      case "registrations_approved":
        return sql`
          SELECT r.decided_at AS ts, NULL::bigint AS amount
          FROM sale_registration r
          JOIN sale s ON s.id = r.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE r.status = 'approved' AND r.decided_at >= ${start} AND r.decided_at < ${end}`;
      case "bidders_approved":
        return sql`
          SELECT min(r.decided_at) AS ts, NULL::bigint AS amount
          FROM sale_registration r
          JOIN sale s ON s.id = r.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE r.status = 'approved' AND r.decided_at >= ${start} AND r.decided_at < ${end}
          GROUP BY r.user_id`;
      case "telephone_bookings":
        return sql`
          SELECT s.end_time AS ts, NULL::bigint AS amount
          FROM telephone_bid_booking t
          JOIN sale s ON s.id = t.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE t.status <> 'cancelled' AND s.end_time >= ${start} AND s.end_time < ${end}`;
      case "absentee_bids":
        return sql`
          SELECT l.end_time AS ts, NULL::bigint AS amount
          FROM absentee_bid a
          JOIN lot l ON l.id = a.lot_id AND l.deleted_at IS NULL
          JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE a.status IN ('scheduled', 'executing', 'executed')
            AND l.end_time >= ${start} AND l.end_time < ${end}`;
      case "refunds":
        return sql`
          SELECT r.created_at AS ts, r.amount_pence::bigint AS amount
          FROM payment_refund r
          WHERE r.created_at >= ${start} AND r.created_at < ${end}`;
      case "enquiries_answered":
        return sql`
          SELECT m.created_at AS ts, NULL::bigint AS amount
          FROM marketing_enquiry_message m
          WHERE m.direction = 'outbound' AND m.sent_by_user_id IS NOT NULL
            AND m.created_at >= ${start} AND m.created_at < ${end}`;
      case "sales_closed": {
        const filter = department
          ? sql`JOIN LATERAL ${departmentOf("sale_categories", "sale_id", sql`s.id`, this.departments)} AS sd(slug) ON sd.slug = ${department}`
          : sql``;
        return sql`
          SELECT s.end_time AS ts, NULL::bigint AS amount
          FROM sale s ${filter}
          WHERE s.status = 'ended' AND s.is_test = false AND s.deleted_at IS NULL
            AND s.end_time >= ${start} AND s.end_time < ${end}
          UNION ALL
          ${this.atg.saleEvents({ start, end, filter })}`;
      }
      case "invoiced":
        return sql`
          SELECT i.raised_at AS ts, i.total_pence AS amount
          FROM bid_invoice i
          WHERE i.voided_at IS NULL AND i.raised_at >= ${start} AND i.raised_at < ${end}`;
      case "cash_in":
        // The day the payment cleared, from the fulfilment it released.
        return sql`
          SELECT lf.payment_cleared_at AS ts, round(p.amount * 100)::bigint AS amount
          FROM lot_fulfilment lf
          JOIN payment p ON p.id = lf.payment_id AND p.status = 'captured'
          WHERE lf.payment_cleared_at >= ${start} AND lf.payment_cleared_at < ${end}`;
      case "cash_out":
        return sql`
          SELECT po.processed_at AS ts, round(po.net_amount * 100)::bigint AS amount
          FROM payout po
          WHERE po.status = 'paid' AND po.processed_at >= ${start} AND po.processed_at < ${end}`;
      case "consignments_received": {
        const filter = department
          ? sql`JOIN LATERAL ${departmentOf("submission_categories", "submission_id", sql`i.id`, this.departments)} AS id_(slug) ON id_.slug = ${department}`
          : sql``;
        return sql`
          SELECT i.created_at AS ts, NULL::bigint AS amount
          FROM item_submission i ${filter}
          WHERE i.status IN ${SUBMITTED} AND i.deleted_at IS NULL
            AND i.created_at >= ${start} AND i.created_at < ${end}`;
      }
      case "consignments_decided": {
        // A decision dated before the consignment arrived is bad data: such a row is left out of
        // the count and the mean, never clamped (see nonNegativeDuration).
        const filter = department
          ? sql`JOIN LATERAL ${departmentOf("submission_categories", "submission_id", sql`i.id`, this.departments)} AS id_(slug) ON id_.slug = ${department}`
          : sql``;
        return sql`
          SELECT i.reviewed_at AS ts,
            ${nonNegativeDuration(sql`i.reviewed_at`, sql`i.created_at`)} AS amount
          FROM item_submission i ${filter}
          WHERE i.status IN ${SUBMITTED} AND i.deleted_at IS NULL AND i.reviewed_at IS NOT NULL
            AND i.reviewed_at >= i.created_at
            AND i.reviewed_at >= ${start} AND i.reviewed_at < ${end}`;
      }
      case "dispatched":
        // `collected_at` is when the work was handed over (to the buyer, or to the carrier). A
        // fulfilment sent before it was recorded has none and is left out rather than guessed.
        return sql`
          SELECT lf.collected_at AS ts,
            ${nonNegativeDuration(sql`lf.collected_at`, sql`lf.payment_cleared_at`)} AS amount
          FROM lot_fulfilment lf
          WHERE lf.status IN ('in_transit', 'delivered')
            AND lf.collected_at >= ${start} AND lf.collected_at < ${end}`;
      case "delivered":
        return sql`
          SELECT lf.collected_at AS ts,
            ${nonNegativeDuration(sql`lf.collected_at`, sql`s.end_time`)} AS amount
          FROM lot_fulfilment lf
          JOIN lot l ON l.id = lf.lot_id
          JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
          WHERE lf.status = 'delivered' AND s.end_time IS NOT NULL
            AND lf.collected_at >= ${start} AND lf.collected_at < ${end}`;
      case "collections_booked":
        return sql`
          SELECT cb.slot_start AS ts, NULL::bigint AS amount
          FROM collection_booking cb
          WHERE cb.status = 'booked' AND cb.slot_start >= ${start} AND cb.slot_start < ${end}`;
      case "collections":
        return sql`
          SELECT cb.slot_start AS ts, NULL::bigint AS amount
          FROM collection_booking cb
          WHERE cb.status <> 'cancelled' AND cb.slot_start >= ${start} AND cb.slot_start < ${end}`;
      case "cases_opened":
        return sql`
          SELECT k.created_at AS ts, NULL::bigint AS amount FROM kyc_watchlist_screening k
          WHERE k.review_status <> 'not_required' AND k.created_at >= ${start} AND k.created_at < ${end}
          UNION ALL
          SELECT f.created_at, NULL::bigint FROM source_of_funds f
          WHERE f.created_at >= ${start} AND f.created_at < ${end}`;
      case "cases_closed":
        return sql`
          SELECT k.reviewed_at AS ts,
            ${nonNegativeDuration(sql`k.reviewed_at`, sql`k.created_at`)} AS amount
          FROM kyc_watchlist_screening k
          WHERE k.review_status IN ('cleared', 'blocked')
            AND k.reviewed_at >= ${start} AND k.reviewed_at < ${end}
          UNION ALL
          SELECT f.reviewed_at,
            ${nonNegativeDuration(sql`f.reviewed_at`, sql`f.created_at`)}
          FROM source_of_funds f
          WHERE f.status IN ('approved', 'rejected')
            AND f.reviewed_at >= ${start} AND f.reviewed_at < ${end}`;
    }
  }

  async flow(input: {
    kind: HomeFlowKind;
    range: HomeMetricsRange;
    grain: HomeMetricsGrain;
    department: string | null;
    saleId?: string | undefined;
  }): Promise<HomeFlowRow[]> {
    const source = this.flowSource(input.kind, input.range, input.department, input.saleId);
    const rows = await this.run(sql`
      SELECT ${bucketKey(input.grain)} AS bucket,
        count(*)::int AS n,
        count(e.amount)::int AS m,
        coalesce(sum(e.amount), 0)::bigint AS total
      FROM (${source}) e
      GROUP BY 1
      ORDER BY 1
    `);
    return rows.map((r) => ({
      bucket: String(r.bucket),
      n: num(r.n),
      m: num(r.m),
      total: num(r.total),
    }));
  }

  private intervalSource(
    kind: HomeIntervalKind,
    from: Date,
    to: Date,
    department: string | null,
  ): SQL {
    switch (kind) {
      case "unpaid_invoices":
        return sql`
          SELECT i.raised_at AS start, paid.at AS "end", i.total_pence AS amount
          FROM bid_invoice i
          LEFT JOIN (
            SELECT p.invoice_id, min(coalesce(lf.payment_cleared_at, p.created_at)) AS at
            FROM payment p
            LEFT JOIN lot_fulfilment lf ON lf.payment_id = p.id
            WHERE p.invoice_id IS NOT NULL AND p.status = 'captured'
            GROUP BY p.invoice_id
          ) paid ON paid.invoice_id = i.id
          WHERE i.voided_at IS NULL AND i.raised_at <= ${to}
            AND NOT EXISTS (
              SELECT 1 FROM lot tl JOIN sale ts ON ts.id = tl.sale_id
              WHERE tl.id = i.lot_id AND ts.is_test = true
            )
            AND (paid.at IS NULL OR paid.at > ${from})`;
      case "payouts_due":
        return sql`
          SELECT po.created_at AS start,
            CASE WHEN po.status = 'paid' THEN coalesce(po.processed_at, po.created_at) END AS "end",
            round(po.net_amount * 100)::bigint AS amount
          FROM payout po
          WHERE ${PAYOUT_OWED} AND po.created_at <= ${to}
            AND (po.status <> 'paid' OR coalesce(po.processed_at, po.created_at) > ${from})`;
      case "to_dispatch":
        return sql`
          SELECT lf.payment_cleared_at AS start,
            CASE WHEN lf.status IN ('in_transit', 'delivered')
              THEN coalesce(lf.collected_at, lf.updated_at) END AS "end",
            NULL::bigint AS amount
          FROM lot_fulfilment lf
          WHERE lf.payment_cleared_at IS NOT NULL AND lf.status <> 'cancelled'
            AND lf.payment_cleared_at <= ${to}
            AND (lf.status NOT IN ('in_transit', 'delivered')
              OR coalesce(lf.collected_at, lf.updated_at) > ${from})`;
      case "open_cases":
        return sql`
          SELECT k.created_at AS start,
            CASE WHEN k.review_status IN ('cleared', 'blocked')
              THEN coalesce(k.reviewed_at, k.created_at) END AS "end",
            NULL::bigint AS amount
          FROM kyc_watchlist_screening k
          WHERE k.review_status <> 'not_required' AND k.created_at <= ${to}
            AND (k.review_status NOT IN ('cleared', 'blocked')
              OR coalesce(k.reviewed_at, k.created_at) > ${from})
          UNION ALL
          SELECT f.created_at,
            CASE WHEN f.status <> 'pending' THEN coalesce(f.reviewed_at, f.updated_at) END,
            NULL::bigint
          FROM source_of_funds f
          WHERE f.created_at <= ${to}
            AND (f.status = 'pending' OR coalesce(f.reviewed_at, f.updated_at) > ${from})`;
      case "source_of_funds_open":
        return sql`
          SELECT f.created_at AS start,
            CASE WHEN f.status <> 'pending' THEN coalesce(f.reviewed_at, f.updated_at) END AS "end",
            NULL::bigint AS amount
          FROM source_of_funds f
          WHERE f.created_at <= ${to}
            AND (f.status = 'pending' OR coalesce(f.reviewed_at, f.updated_at) > ${from})`;
      case "aml_matches":
        return sql`
          SELECT k.created_at AS start,
            CASE WHEN k.review_status IN ('cleared', 'blocked')
              THEN coalesce(k.reviewed_at, k.created_at) END AS "end",
            NULL::bigint AS amount
          FROM kyc_watchlist_screening k
          WHERE k.review_status <> 'not_required' AND k.created_at <= ${to}
            AND (k.review_status NOT IN ('cleared', 'blocked')
              OR coalesce(k.reviewed_at, k.created_at) > ${from})`;
      case "consignments_in_review": {
        const filter = department
          ? sql`JOIN LATERAL ${departmentOf("submission_categories", "submission_id", sql`i.id`, this.departments)} AS id_(slug) ON id_.slug = ${department}`
          : sql``;
        return sql`
          SELECT i.created_at AS start,
            CASE WHEN i.status IN ('approved', 'rejected', 'withdrawn', 'converted')
              THEN coalesce(i.reviewed_at, i.updated_at) END AS "end",
            NULL::bigint AS amount
          FROM item_submission i ${filter}
          WHERE i.status IN ${SUBMITTED} AND i.deleted_at IS NULL AND i.created_at <= ${to}
            AND (i.status NOT IN ('approved', 'rejected', 'withdrawn', 'converted')
              OR coalesce(i.reviewed_at, i.updated_at) > ${from})`;
      }
    }
  }

  async intervals(input: {
    kind: HomeIntervalKind;
    from: Date;
    to: Date;
    department: string | null;
  }): Promise<HomeInterval[]> {
    const rows = await this.run(
      this.intervalSource(input.kind, input.from, input.to, input.department),
    );
    return rows.map((r) => ({
      start: new Date(r.start as string | Date),
      end: r.end ? new Date(r.end as string | Date) : null,
      amount: num(r.amount),
    }));
  }

  /** The closed sales of LAX and of ATG, one row each, with where each ran. */
  private closedSaleRows(departments: readonly string[], department: string | null): SQL {
    return sql`
      SELECT s.id, s.title, sd.slug AS department, s.end_time, 'lax' AS platform
      FROM sale s
      LEFT JOIN LATERAL ${departmentOf("sale_categories", "sale_id", sql`s.id`, departments)} AS sd(slug) ON true
      WHERE s.status = 'ended' AND s.is_test = false AND s.deleted_at IS NULL
        ${department ? sql`AND sd.slug = ${department}` : sql``}
      UNION ALL
      ${this.atg.saleRows({ departments, department })}`;
  }

  async closedSales(input: {
    department: string | null;
    departments: readonly string[];
    limit: number;
  }): Promise<HomeSaleRow[]> {
    const rows = await this.run(sql`
      SELECT id, title, department, end_time, platform
      FROM (${this.closedSaleRows(input.departments, input.department)}) closed
      ORDER BY end_time DESC, id
      LIMIT ${input.limit}
    `);
    return rows.map(toSaleRow);
  }

  async closedSalesPerDepartment(input: {
    departments: readonly string[];
    perDepartment: number;
  }): Promise<HomeSaleRow[]> {
    const rows = await this.run(sql`
      SELECT id, title, department, end_time, platform FROM (
        SELECT id, title, department, end_time, platform,
          row_number() OVER (PARTITION BY department ORDER BY end_time DESC, id) AS rn
        FROM (${this.closedSaleRows(input.departments, null)}) closed
        WHERE department IS NOT NULL
      ) ranked
      WHERE rn <= ${input.perDepartment}
      ORDER BY end_time DESC, id
    `);
    return rows.map(toSaleRow);
  }

  async lotResultsBySale(saleIds: readonly string[]): Promise<HomeSaleResult[]> {
    if (saleIds.length === 0) return [];
    const [rows, atgRows] = await Promise.all([
      this.run(sql`
        SELECT l.sale_id,
          count(*) FILTER (WHERE l.status = 'ended')::int AS closed,
          count(*) FILTER (WHERE l.status = 'ended' AND l.winner_id IS NOT NULL)::int AS sold,
          coalesce(sum(round(l.current_price * 100)) FILTER (WHERE l.status = 'ended' AND l.winner_id IS NOT NULL), 0)::bigint AS hammer,
          coalesce(sum(bc.n) FILTER (WHERE l.status = 'ended'), 0)::bigint AS bids
        FROM lot l
        LEFT JOIN LATERAL (SELECT count(*) AS n FROM bid b WHERE b.lot_id = l.id) bc ON true
        WHERE l.sale_id IN ${list(saleIds)} AND l.deleted_at IS NULL
        GROUP BY l.sale_id
      `),
      this.run(this.atg.lotResultsBySale(list(saleIds))),
    ]);
    const results = new Map<string, HomeSaleResult>();
    for (const r of rows) {
      const closedLots = num(r.closed);
      results.set(String(r.sale_id), {
        saleId: String(r.sale_id),
        closedLots,
        soldLots: num(r.sold),
        hammerPence: num(r.hammer),
        bids: num(r.bids),
        bidLots: closedLots,
      });
    }
    // The ATG path leaves out lots LAX ended itself, so its counts add to LAX's, never repeat them.
    for (const r of atgRows) {
      const id = String(r.sale_id);
      const own = results.get(id);
      results.set(id, {
        saleId: id,
        closedLots: (own?.closedLots ?? 0) + num(r.closed),
        soldLots: (own?.soldLots ?? 0) + num(r.sold),
        hammerPence: (own?.hammerPence ?? 0) + num(r.hammer),
        bids: own?.bids ?? 0,
        bidLots: own?.bidLots ?? 0,
      });
    }
    return [...results.values()];
  }

  async departmentResults(input: {
    range: HomeMetricsRange;
    departments: readonly string[];
  }): Promise<HomeDepartmentResult[]> {
    return this.departmentRows(
      sql`l.end_time >= ${input.range.start} AND l.end_time < ${input.range.end}`,
      sql`${ATG_RESULT_AT} >= ${input.range.start} AND ${ATG_RESULT_AT} < ${input.range.end}`,
      input.departments,
    );
  }

  async departmentResultsForSales(input: {
    saleIds: readonly string[];
    departments: readonly string[];
  }): Promise<HomeDepartmentResult[]> {
    if (input.saleIds.length === 0) return [];
    return this.departmentRows(
      sql`l.sale_id IN ${list(input.saleIds)}`,
      sql`l.sale_id IN ${list(input.saleIds)}`,
      input.departments,
    );
  }

  private async departmentRows(
    scope: SQL,
    atgScope: SQL,
    departments: readonly string[],
  ): Promise<HomeDepartmentResult[]> {
    const [rows, atgRows] = await Promise.all([
      this.run(sql`
        SELECT ld.slug AS department,
          count(*)::int AS closed,
          count(*) FILTER (WHERE l.winner_id IS NOT NULL)::int AS sold,
          coalesce(sum(bc.n), 0)::bigint AS bids
        FROM lot l
        JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
        LEFT JOIN LATERAL ${departmentOf("lot_categories", "lot_id", sql`l.id`, departments)} AS ld(slug) ON true
        LEFT JOIN LATERAL (SELECT count(*) AS n FROM bid b WHERE b.lot_id = l.id) bc ON true
        WHERE l.status = 'ended' AND l.deleted_at IS NULL AND ${scope}
        GROUP BY ld.slug
      `),
      this.run(this.atg.departmentRows({ scope: atgScope, departments })),
    ]);
    const byDepartment = new Map<string | null, HomeDepartmentResult>();
    for (const r of rows) {
      const department = r.department === null ? null : String(r.department);
      byDepartment.set(department, {
        department,
        closedLots: num(r.closed),
        soldLots: num(r.sold),
        bids: num(r.bids),
        bidLots: num(r.closed),
      });
    }
    // ATG lots add to closed and sold only: ATG gives no LAX bids, so `bidLots` stays LAX's.
    for (const r of atgRows) {
      const department = r.department === null ? null : String(r.department);
      const own = byDepartment.get(department);
      byDepartment.set(department, {
        department,
        closedLots: (own?.closedLots ?? 0) + num(r.closed),
        soldLots: (own?.soldLots ?? 0) + num(r.sold),
        bids: own?.bids ?? 0,
        bidLots: own?.bidLots ?? 0,
      });
    }
    return [...byDepartment.values()];
  }

  async atgSalesClosed(input: {
    range: HomeMetricsRange;
    department: string | null;
  }): Promise<number> {
    const filter = input.department
      ? sql`JOIN LATERAL ${departmentOf("sale_categories", "sale_id", sql`s.id`, this.departments)} AS sd(slug) ON sd.slug = ${input.department}`
      : sql``;
    const [row] = await this.run(sql`
      SELECT count(*)::int AS n FROM (
        ${this.atg.saleEvents({ start: input.range.start, end: input.range.end, filter })}
      ) e
    `);
    return num(row?.n);
  }

  async pipeline(range: HomeMetricsRange): Promise<HomePipeline> {
    const [buyers] = await this.run(sql`
      SELECT coalesce(sum(i.total_pence), 0)::bigint AS invoiced,
        coalesce(sum(i.total_pence) FILTER (WHERE EXISTS (
          SELECT 1 FROM payment p WHERE p.invoice_id = i.id AND p.status = 'captured'
        )), 0)::bigint AS paid
      FROM bid_invoice i
      WHERE i.voided_at IS NULL AND i.raised_at >= ${range.start} AND i.raised_at < ${range.end}
    `);
    const [sellers] = await this.run(sql`
      SELECT coalesce(sum(round(po.net_amount * 100)), 0)::bigint AS owed,
        coalesce(sum(round(po.net_amount * 100)) FILTER (WHERE po.status = 'paid'), 0)::bigint AS paid_out,
        coalesce(sum(round(po.net_amount * 100)) FILTER (WHERE po.status = 'failed'), 0)::bigint AS failed
      FROM payout po
      WHERE ${PAYOUT_OWED}
        AND po.created_at >= ${range.start} AND po.created_at < ${range.end}
    `);
    const [[lax], atgSalesClosed] = await Promise.all([
      this.run(sql`
      SELECT count(*)::int AS n FROM sale s
      WHERE s.status = 'ended' AND s.is_test = false AND s.deleted_at IS NULL
        AND s.end_time >= ${range.start} AND s.end_time < ${range.end}
    `),
      this.atgSalesClosed({ range, department: null }),
    ]);
    return {
      laxSalesClosed: num(lax?.n),
      atgSalesClosed,
      invoicedPence: num(buyers?.invoiced),
      paidPence: num(buyers?.paid),
      owedPence: num(sellers?.owed),
      paidOutPence: num(sellers?.paid_out),
      failedPence: num(sellers?.failed),
    };
  }

  async consignmentFunnel(input: {
    range: HomeMetricsRange;
    department: string | null;
  }): Promise<HomeConsignmentFunnel> {
    const filter = input.department
      ? sql`JOIN LATERAL ${departmentOf("submission_categories", "submission_id", sql`i.id`, this.departments)} AS id_(slug) ON id_.slug = ${input.department}`
      : sql``;
    const [row] = await this.run(sql`
      SELECT count(*)::int AS received,
        count(*) FILTER (WHERE i.reviewed_at IS NOT NULL
          OR i.status IN ('approved', 'rejected', 'converted'))::int AS reviewed,
        count(*) FILTER (WHERE i.status IN ('approved', 'converted'))::int AS accepted,
        count(*) FILTER (WHERE i.status = 'converted')::int AS converted
      FROM item_submission i ${filter}
      WHERE i.status IN ${SUBMITTED} AND i.deleted_at IS NULL
        AND i.created_at >= ${input.range.start} AND i.created_at < ${input.range.end}
    `);
    return {
      received: num(row?.received),
      reviewed: num(row?.reviewed),
      accepted: num(row?.accepted),
      converted: num(row?.converted),
    };
  }

  async closingSlots(range: HomeMetricsRange): Promise<HomeClosingSlot[]> {
    const rows = await this.run(sql`
      SELECT to_timestamp(floor(extract(epoch FROM l.end_time) / 900) * 900) AS slot,
        count(*)::int AS lots, coalesce(sum(bc.n), 0)::bigint AS bids
      FROM lot l
      JOIN sale s ON s.id = l.sale_id AND s.is_test = false AND s.deleted_at IS NULL
      LEFT JOIN LATERAL (SELECT count(*) AS n FROM bid b WHERE b.lot_id = l.id) bc ON true
      WHERE l.status IN ('scheduled', 'active', 'ended') AND l.deleted_at IS NULL
        AND l.end_time >= ${range.start} AND l.end_time < ${range.end}
      GROUP BY 1
      ORDER BY 1
    `);
    return rows.map((r) => ({
      startsAt: new Date(r.slot as string | Date),
      lots: num(r.lots),
      bids: num(r.bids),
    }));
  }
}

function toSaleRow(r: Record<string, unknown>): HomeSaleRow {
  return {
    id: String(r.id),
    title: String(r.title),
    department: r.department === null || r.department === undefined ? null : String(r.department),
    endedAt: new Date(r.end_time as string | Date),
    platform: r.platform === "atg" ? "atg" : "lax",
  };
}
