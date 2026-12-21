import type { Database } from "@auction/db";
import { type SQL, sql } from "drizzle-orm";
import type {
  HomeTodayCollectionRow,
  HomeTodayDisputeRow,
  HomeTodaySaleRow,
  HomeTodaySpan,
  IAdminHomeTodayReader,
} from "../interfaces/admin-home-today.reader.js";
import { departmentOf, num, rowsOf } from "./home-sql.js";
import { saleStaffStateSql } from "./sale-staff-state.sql.js";

const asDate = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v)));
const asDateOrNull = (v: unknown): Date | null =>
  v === null || v === undefined ? null : asDate(v);

/** One bounded read per kind of event, each on a time column that is indexed. */
export class DrizzleAdminHomeTodayReader implements IAdminHomeTodayReader {
  constructor(
    private readonly db: Database,
    /** The department slugs from the one registry, passed in so this package stays below it. */
    private readonly departments: readonly string[],
  ) {}

  private async run(query: SQL) {
    return rowsOf(await this.db.execute(query));
  }

  async sales({ start, end }: HomeTodaySpan, now: Date): Promise<HomeTodaySaleRow[]> {
    // The same twin the Sales list counts with: live and upcoming as staff see them, ATG's
    // included, and a sale that ended earlier today, so its events stay on the timeline, muted.
    const buckets = saleStaffStateSql(now);
    const rows = await this.run(sql`
      SELECT sale.id, sale.title, sale.start_time, sale.end_time,
        ${departmentOf("sale_categories", "sale_id", sql`sale.id`, this.departments)} AS department,
        ${buckets.live} AS live,
        (SELECT min(l.end_time) FROM lot l
          WHERE l.sale_id = sale.id AND l.deleted_at IS NULL
            AND l.end_time >= ${start} AND l.end_time < ${end}) AS first_lot,
        (SELECT count(*) FROM telephone_bid_booking t
          WHERE t.sale_id = sale.id AND t.status <> 'cancelled') AS phones
      FROM sale
      WHERE sale.is_test = false AND sale.deleted_at IS NULL
        AND (${buckets.live} OR ${buckets.upcoming} OR ${buckets.ended})
        AND (
          (sale.start_time >= ${start} AND sale.start_time < ${end})
          OR (sale.end_time >= ${start} AND sale.end_time < ${end})
          OR EXISTS (SELECT 1 FROM lot l
            WHERE l.sale_id = sale.id AND l.deleted_at IS NULL
              AND l.end_time >= ${start} AND l.end_time < ${end})
        )
      ORDER BY sale.start_time, sale.id
      LIMIT 50
    `);
    return rows.map((r) => ({
      saleId: String(r.id),
      title: String(r.title),
      department: r.department === null ? null : String(r.department),
      startTime: asDate(r.start_time),
      endTime: asDate(r.end_time),
      firstLotClosesAt: asDateOrNull(r.first_lot),
      live: r.live === true || r.live === "t",
      telephoneBookings: num(r.phones),
    }));
  }

  async collections({ start, end }: HomeTodaySpan): Promise<HomeTodayCollectionRow[]> {
    const rows = await this.run(sql`
      SELECT b.venue_id, v.name, b.slot_start, count(*) AS n
      FROM collection_booking b
      JOIN venue v ON v.id = b.venue_id
      WHERE b.status = 'booked' AND b.slot_start >= ${start} AND b.slot_start < ${end}
      GROUP BY b.venue_id, v.name, b.slot_start
      ORDER BY b.slot_start, v.name
      LIMIT 50
    `);
    return rows.map((r) => ({
      venueId: String(r.venue_id),
      venueName: String(r.name),
      slotStart: asDate(r.slot_start),
      bookings: num(r.n),
    }));
  }

  async disputesDue({ start, end }: HomeTodaySpan): Promise<HomeTodayDisputeRow[]> {
    const rows = await this.run(sql`
      SELECT id, due_by FROM dispute_case
      WHERE closed_at IS NULL AND evidence_submitted = false
        AND due_by >= ${start} AND due_by < ${end}
      ORDER BY due_by, id
      LIMIT 50
    `);
    return rows.map((r) => ({ id: String(r.id), dueBy: asDate(r.due_by) }));
  }
}
