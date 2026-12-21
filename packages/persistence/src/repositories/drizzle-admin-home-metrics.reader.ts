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

const LONDON = "Europe/London";

/** Statuses of a payout that is neither paid out nor cancelled: money owed to a seller. */
const PAYOUT_LIVE = sql`('scheduled', 'sending', 'in_transit', 'failed', 'transfer_blocked', 'clawback_pending', 'paid')`;
const SUBMITTED = sql`('submitted', 'under_review', 'approved', 'rejected', 'withdrawn', 'converted', 'changes_requested')`;

type Rows = Record<string, unknown>[];

function rowsOf(result: unknown): Rows {
  return (Array.isArray(result) ? result : ((result as { rows?: Rows }).rows ?? [])) as Rows;
}

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

function list(values: readonly string[]): SQL {
  return values.length === 0
    ? sql`(NULL)`
    : sql`(${sql.join(
        values.map((v) => sql`${v}`),
        sql`, `,
      )})`;
}

/**
 * The first of the fourteen departments among a thing's categories (by sort order): the one
 * department each lot, sale or consignment is counted under.
 */
function departmentOf(
  link: "lot_categories" | "sale_categories" | "submission_categories",
  idColumn: "lot_id" | "sale_id" | "submission_id",
  ownerId: SQL,
  departments: readonly string[],
): SQL {
  return sql`(
    SELECT c.slug FROM ${sql.raw(link)} lk
    JOIN category c ON c.id = lk.category_id
    WHERE lk.${sql.raw(idColumn)} = ${ownerId} AND c.slug IN ${list(departments)}
    ORDER BY lk.sort_order, c.slug
    LIMIT 1
  )`;
}

/** The slugs the registry holds are passed in by the caller; a filter names one of them. */
type Dept = { department: string | null; departments: readonly string[] };

function lotFilter(d: Dept): { join: SQL; where: SQL } {
  if (!d.department) return { join: sql``, where: sql`` };
  return {
    join: sql`JOIN LATERAL ${departmentOf("lot_categories", "lot_id", sql`l.id`, d.departments)} AS ld(slug) ON true`,
    where: sql`AND ld.slug = ${d.department}`,
  };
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

    switch (kind) {
      case "lots_closed":
        return closedLots(sql``, sql`NULL::bigint`);
      case "lots_sold":
        return closedLots(
          sql`AND l.winner_id IS NOT NULL`,
          sql`round(l.current_price * 100)::bigint`,
        );
      case "lots_ending":
        return sql`
          SELECT l.end_time AS ts, NULL::bigint AS amount
          FROM lot l
          WHERE l.status IN ('scheduled', 'active', 'ended') AND l.deleted_at IS NULL
            AND l.end_time >= ${start} AND l.end_time < ${end}`;
      case "bids":
        return sql`
          SELECT b.created_at AS ts, NULL::bigint AS amount
          FROM bid b WHERE b.created_at >= ${start} AND b.created_at < ${end}`;
      case "bidders_first_seen":
        return sql`
          SELECT min(b.created_at) AS ts, NULL::bigint AS amount
          FROM bid b WHERE b.created_at >= ${start} AND b.created_at < ${end}
          GROUP BY b.bidder_id`;
      case "registrations":
        return sql`
          SELECT r.requested_at AS ts, NULL::bigint AS amount
          FROM sale_registration r
          WHERE r.requested_at >= ${start} AND r.requested_at < ${end}
            AND r.status <> 'withdrawn'
            ${saleId ? sql`AND r.sale_id = ${saleId}` : sql``}`;
      case "sales_closed": {
        const filter = department
          ? sql`JOIN LATERAL ${departmentOf("sale_categories", "sale_id", sql`s.id`, this.departments)} AS sd(slug) ON sd.slug = ${department}`
          : sql``;
        return sql`
          SELECT s.end_time AS ts, NULL::bigint AS amount
          FROM sale s ${filter}
          WHERE s.status = 'ended' AND s.is_test = false AND s.deleted_at IS NULL
            AND s.end_time >= ${start} AND s.end_time < ${end}`;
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
      case "dispatched":
        // `updated_at` is never before the dispatch, so it bounds the scan on the indexed column.
        return sql`
          SELECT coalesce(lf.collected_at, lf.updated_at) AS ts,
            CASE WHEN lf.payment_cleared_at IS NULL THEN NULL
              ELSE round(10 * extract(epoch FROM (coalesce(lf.collected_at, lf.updated_at) - lf.payment_cleared_at)) / 86400)::bigint
            END AS amount
          FROM lot_fulfilment lf
          WHERE lf.status IN ('in_transit', 'delivered') AND lf.updated_at >= ${start}
            AND coalesce(lf.collected_at, lf.updated_at) >= ${start}
            AND coalesce(lf.collected_at, lf.updated_at) < ${end}`;
      case "collections_booked":
        return sql`
          SELECT cb.slot_start AS ts, NULL::bigint AS amount
          FROM collection_booking cb
          WHERE cb.status = 'booked' AND cb.slot_start >= ${start} AND cb.slot_start < ${end}`;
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
            round(10 * extract(epoch FROM (k.reviewed_at - k.created_at)) / 86400)::bigint AS amount
          FROM kyc_watchlist_screening k
          WHERE k.review_status IN ('cleared', 'blocked')
            AND k.reviewed_at >= ${start} AND k.reviewed_at < ${end}
          UNION ALL
          SELECT f.reviewed_at,
            round(10 * extract(epoch FROM (f.reviewed_at - f.created_at)) / 86400)::bigint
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
            AND (paid.at IS NULL OR paid.at > ${from})`;
      case "payouts_due":
        return sql`
          SELECT po.created_at AS start,
            CASE WHEN po.status = 'paid' THEN coalesce(po.processed_at, po.created_at) END AS "end",
            round(po.net_amount * 100)::bigint AS amount
          FROM payout po
          WHERE po.status IN ${PAYOUT_LIVE} AND po.created_at <= ${to}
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

  async closedSales(input: {
    department: string | null;
    departments: readonly string[];
    limit: number;
  }): Promise<HomeSaleRow[]> {
    const rows = await this.run(sql`
      SELECT s.id, s.title, sd.slug AS department, s.end_time
      FROM sale s
      LEFT JOIN LATERAL ${departmentOf("sale_categories", "sale_id", sql`s.id`, input.departments)} AS sd(slug) ON true
      WHERE s.status = 'ended' AND s.is_test = false AND s.deleted_at IS NULL
        ${input.department ? sql`AND sd.slug = ${input.department}` : sql``}
      ORDER BY s.end_time DESC, s.id
      LIMIT ${input.limit}
    `);
    return rows.map(toSaleRow);
  }

  async closedSalesPerDepartment(input: {
    departments: readonly string[];
    perDepartment: number;
  }): Promise<HomeSaleRow[]> {
    const rows = await this.run(sql`
      SELECT id, title, department, end_time FROM (
        SELECT s.id, s.title, sd.slug AS department, s.end_time,
          row_number() OVER (PARTITION BY sd.slug ORDER BY s.end_time DESC, s.id) AS rn
        FROM sale s
        JOIN LATERAL ${departmentOf("sale_categories", "sale_id", sql`s.id`, input.departments)} AS sd(slug) ON true
        WHERE s.status = 'ended' AND s.is_test = false AND s.deleted_at IS NULL
      ) ranked
      WHERE rn <= ${input.perDepartment}
      ORDER BY end_time DESC, id
    `);
    return rows.map(toSaleRow);
  }

  async lotResultsBySale(saleIds: readonly string[]): Promise<HomeSaleResult[]> {
    if (saleIds.length === 0) return [];
    const rows = await this.run(sql`
      SELECT l.sale_id,
        count(*) FILTER (WHERE l.status = 'ended')::int AS closed,
        count(*) FILTER (WHERE l.status = 'ended' AND l.winner_id IS NOT NULL)::int AS sold,
        coalesce(sum(round(l.current_price * 100)) FILTER (WHERE l.status = 'ended' AND l.winner_id IS NOT NULL), 0)::bigint AS hammer,
        coalesce(sum(bc.n) FILTER (WHERE l.status = 'ended'), 0)::bigint AS bids
      FROM lot l
      LEFT JOIN LATERAL (SELECT count(*) AS n FROM bid b WHERE b.lot_id = l.id) bc ON true
      WHERE l.sale_id IN ${list(saleIds)} AND l.deleted_at IS NULL
      GROUP BY l.sale_id
    `);
    return rows.map((r) => ({
      saleId: String(r.sale_id),
      closedLots: num(r.closed),
      soldLots: num(r.sold),
      hammerPence: num(r.hammer),
      bids: num(r.bids),
    }));
  }

  async registrationsBySale(saleIds: readonly string[]): Promise<Map<string, number>> {
    if (saleIds.length === 0) return new Map();
    const rows = await this.run(sql`
      SELECT r.sale_id, count(*)::int AS n FROM sale_registration r
      WHERE r.sale_id IN ${list(saleIds)} AND r.status <> 'withdrawn'
      GROUP BY r.sale_id
    `);
    return new Map(rows.map((r) => [String(r.sale_id), num(r.n)]));
  }

  async departmentResults(input: {
    range: HomeMetricsRange;
    departments: readonly string[];
  }): Promise<HomeDepartmentResult[]> {
    return this.departmentRows(
      sql`l.end_time >= ${input.range.start} AND l.end_time < ${input.range.end}`,
      input.departments,
    );
  }

  async departmentResultsForSales(input: {
    saleIds: readonly string[];
    departments: readonly string[];
  }): Promise<HomeDepartmentResult[]> {
    if (input.saleIds.length === 0) return [];
    return this.departmentRows(sql`l.sale_id IN ${list(input.saleIds)}`, input.departments);
  }

  private async departmentRows(
    scope: SQL,
    departments: readonly string[],
  ): Promise<HomeDepartmentResult[]> {
    const rows = await this.run(sql`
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
    `);
    return rows.map((r) => ({
      department: r.department === null ? null : String(r.department),
      closedLots: num(r.closed),
      soldLots: num(r.sold),
      bids: num(r.bids),
    }));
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
      WHERE po.status IN ${PAYOUT_LIVE}
        AND po.created_at >= ${range.start} AND po.created_at < ${range.end}
    `);
    return {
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
  };
}
