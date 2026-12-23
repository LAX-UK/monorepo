import type { Database } from "@auction/db";
import { lot, sale } from "@auction/db/schema";
import { and, asc, count, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type {
  ConsignmentReadScope,
  IUpcomingSaleWorksReader,
  UpcomingSaleWorksRow,
} from "../interfaces/index.js";
import {
  consignedLotsWhere,
  lotCurrencySql,
  lotEstimateSql,
} from "./organisation-dashboard.sql.js";

const OPEN_LOT_STATUSES = ["scheduled", "active"] as const;
/** Works shown on a sale's card. */
const COVER_IMAGES = 3;
const UPCOMING_SALE_STATUSES = ["scheduled", "active"] as const;

/** The organisation's works in sales that are live or have not ended, grouped by sale and currency. */
export class DrizzleUpcomingSaleWorksReader implements IUpcomingSaleWorksReader {
  constructor(private readonly db: Database) {}

  async list(
    scope: ConsignmentReadScope,
    now: Date,
    limit: number,
  ): Promise<UpcomingSaleWorksRow[]> {
    const low = lotEstimateSql("low");
    const high = lotEstimateSql("high");
    const rows = await this.db
      .select({
        saleId: sale.id,
        title: sale.title,
        startsAt: sale.startTime,
        endsAt: sale.endTime,
        timeZone: sale.timeZone,
        deliveryMode: sale.deliveryMode,
        saleStatus: sale.status,
        images: sql<
          string[]
        >`coalesce((array_agg(${lot.images}[1] order by ${lot.lotNumber} nulls last, ${lot.id}) filter (where cardinality(${lot.images}) > 0))[1:${sql.raw(String(COVER_IMAGES))}], '{}')`,
        currency: lotCurrencySql,
        works: count(),
        estimatedWorks: sql<number>`count(*) filter (where ${low} is not null and ${high} is not null)`,
        estimateLow: sql<string>`coalesce(sum(${low}) filter (where ${high} is not null), 0)`,
        estimateHigh: sql<string>`coalesce(sum(${high}) filter (where ${low} is not null), 0)`,
      })
      .from(lot)
      .innerJoin(sale, eq(sale.id, lot.saleId))
      .where(
        and(
          consignedLotsWhere(scope),
          inArray(lot.status, [...OPEN_LOT_STATUSES]),
          inArray(sale.status, [...UPCOMING_SALE_STATUSES]),
          isNull(sale.deletedAt),
          // A live sale stays on the dashboard past its first close: its lots close in turn and
          // the room may overrun. Only a scheduled sale that never started drops by the clock.
          or(eq(sale.status, "active"), gt(sale.endTime, now)),
        ),
      )
      .groupBy(
        sale.id,
        sale.title,
        sale.startTime,
        sale.endTime,
        sale.timeZone,
        sale.deliveryMode,
        sale.status,
        lotCurrencySql,
      )
      .orderBy(asc(sale.startTime), asc(sale.id))
      .limit(limit);
    return rows.map((row) => ({
      saleId: row.saleId,
      title: row.title,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timeZone: row.timeZone,
      deliveryMode: row.deliveryMode,
      live: row.saleStatus === "active",
      images: row.images,
      currency: row.currency,
      works: Number(row.works),
      estimatedWorks: Number(row.estimatedWorks),
      estimateLow: String(row.estimateLow),
      estimateHigh: String(row.estimateHigh),
    }));
  }
}
