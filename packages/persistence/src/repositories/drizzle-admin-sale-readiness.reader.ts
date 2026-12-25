import type { Database } from "@auction/db";
import { lotNotDeleted, saleNotDeleted } from "@auction/db";
import {
  BID_CEILING_DEFAULT_SETTING_KEY,
  bidBiddingSetting,
  lot,
  sale,
  saleRegistration,
  saleroomSession,
  telephoneBidBooking,
} from "@auction/db/schema";
import {
  PLATFORM_DEFAULT_BID_CEILING,
  type StaffSaleBucket,
  TECHNICAL_MAXIMUM_BID_CEILING,
} from "@auction/domain";
import { and, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import type {
  AdminListedSaleCounts,
  AdminSaleReadinessSourceRow,
  IAdminSaleReadinessReader,
} from "../interfaces/admin-sale-readiness.reader.js";
import { departmentOf } from "./home-sql.js";
import { saleIsAtgOwnedForStaffSql, saleStaffStateSql } from "./sale-staff-state.sql.js";

/** The lot's high estimate as text; `estimate.high` today, `estimateHigh` on older rows. */
const estimateHighSql = sql`coalesce(${lot.marketingDetails}->'estimate'->>'high', ${lot.marketingDetails}->>'estimateHigh')`;

/** The stored platform default ceiling, or the built-in one when it is missing or unusable. */
const platformCeilingSql = sql`coalesce((select case when ${bidBiddingSetting.value} ~ '^[0-9]{1,15}(\\.[0-9]{1,2})?$' and ${bidBiddingSetting.value}::numeric > 0 then ${bidBiddingSetting.value}::numeric end from ${bidBiddingSetting} where ${bidBiddingSetting.key} = ${BID_CEILING_DEFAULT_SETTING_KEY}), ${PLATFORM_DEFAULT_BID_CEILING}::numeric)`;

export class DrizzleAdminSaleReadinessReader implements IAdminSaleReadinessReader {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date = () => new Date(),
    /** The department slugs from the one registry, passed in so this package stays below it. */
    private readonly departments: readonly string[] = [],
  ) {}

  /** The department slug of a sale, from the one registry. */
  private departmentSql() {
    return sql<
      string | null
    >`${departmentOf("sale_categories", "sale_id", sql`${sale.id}`, this.departments)}`;
  }

  /** Draft, upcoming and live as staff see them, without a test sale or one long gone. */
  private listedSalesWhere() {
    const buckets = saleStaffStateSql(this.now());
    return and(
      saleNotDeleted(),
      // A test sale is never the house's work, here as on the metrics.
      eq(sale.isTest, false),
      // Draft, upcoming and live as staff see them: a sale ATG owns is upcoming or live, never a
      // draft, and one ATG has closed is out.
      or(buckets.draft, buckets.upcoming, buckets.live),
      // The start-time window trims old drafts and upcoming sales; a live sale is always listed,
      // however long ago it started.
      or(buckets.live, isNull(sale.startTime), gte(sale.startTime, sql`now() - interval '7 days'`)),
    );
  }

  async countListedSales(): Promise<AdminListedSaleCounts> {
    const buckets = saleStaffStateSql(this.now());
    const department = this.departmentSql();
    // One grouped read in the database: a count per department, and how many of them are live.
    const rows = await this.db
      .select({
        department,
        count: sql<number>`count(*)::int`,
        live: sql<number>`(count(*) filter (where ${buckets.live}))::int`,
      })
      .from(sale)
      .where(this.listedSalesWhere())
      .groupBy(sql`1`);
    return {
      departments: rows.map((row) => ({ department: row.department ?? null, count: row.count })),
      live: rows.reduce((sum, row) => sum + row.live, 0),
    };
  }

  async listUpcomingAndLiveSales(
    limit: number,
    department?: string,
  ): Promise<AdminSaleReadinessSourceRow[]> {
    const buckets = saleStaffStateSql(this.now());
    const sales = await this.db
      .select({
        id: sale.id,
        title: sale.title,
        status: sale.status,
        // The same twin the Sales list counts with, so this rail and the list agree.
        staffBucket: sql<StaffSaleBucket>`(case when ${buckets.live} then 'live' when ${buckets.upcoming} then 'upcoming' else 'draft' end)`,
        atgOwned: sql<boolean>`${saleIsAtgOwnedForStaffSql()}`,
        deliveryMode: sale.deliveryMode,
        startTime: sale.startTime,
        endTime: sale.endTime,
        coverKey: sql<string | null>`${sale.coverImages}[1]`,
        department: this.departmentSql(),
      })
      .from(sale)
      .where(
        department === undefined
          ? this.listedSalesWhere()
          : and(this.listedSalesWhere(), sql`${this.departmentSql()} = ${department}`),
      )
      // Live first, so the cap on the rows can never drop a live sale for one that is not.
      .orderBy(
        sql`(case when ${buckets.live} then 0 else 1 end)`,
        sql`${sale.startTime} ASC NULLS LAST`,
      )
      .limit(limit);

    if (sales.length === 0) return [];

    const saleIds = sales.map((s) => s.id);

    const [lotStats, regCounts, telCounts, sessions] = await Promise.all([
      this.db
        .select({
          saleId: lot.saleId,
          total: sql<number>`count(*)::int`,
          published: sql<number>`count(*) filter (where ${lot.status} = 'active')::int`,
          draft: sql<number>`count(*) filter (where ${lot.status} = 'draft')::int`,
          missingPhotos: sql<number>`count(*) filter (where coalesce(array_length(${lot.images}, 1), 0) = 0)::int`,
          // A high estimate above a tenth of the lot's effective ceiling (bid limits design,
          // "Staff and clerk entry"): the larger of the platform default, the sale's and the lot's.
          estimateAboveCeiling: sql<number>`count(*) filter (where ${estimateHighSql} ~ '^[0-9]{1,15}(\\.[0-9]{1,2})?$' and (${estimateHighSql})::numeric * 10 > least(greatest(${platformCeilingSql}, coalesce(${sale.bidCeiling}, 0), coalesce(${lot.bidCeiling}, 0)), ${TECHNICAL_MAXIMUM_BID_CEILING}::numeric))::int`,
          missingEstimates: sql<number>`count(*) filter (where coalesce(${lot.marketingDetails}->>'estimateLow', '') = '' and coalesce(${lot.marketingDetails}->>'estimateHigh', '') = '')::int`,
        })
        .from(lot)
        .leftJoin(sale, eq(sale.id, lot.saleId))
        .where(and(inArray(lot.saleId, saleIds), lotNotDeleted()))
        .groupBy(lot.saleId),
      this.db
        .select({
          saleId: saleRegistration.saleId,
          count: sql<number>`count(*)::int`,
        })
        .from(saleRegistration)
        .where(
          and(inArray(saleRegistration.saleId, saleIds), eq(saleRegistration.status, "pending")),
        )
        .groupBy(saleRegistration.saleId),
      this.db
        .select({
          saleId: telephoneBidBooking.saleId,
          count: sql<number>`count(*)::int`,
        })
        .from(telephoneBidBooking)
        .where(
          and(
            inArray(telephoneBidBooking.saleId, saleIds),
            eq(telephoneBidBooking.status, "requested"),
          ),
        )
        .groupBy(telephoneBidBooking.saleId),
      this.db
        .select({
          saleId: saleroomSession.saleId,
          status: saleroomSession.status,
        })
        .from(saleroomSession)
        .where(inArray(saleroomSession.saleId, saleIds)),
    ]);

    const lotBySale = new Map(lotStats.map((r) => [r.saleId, r]));
    const regBySale = new Map(regCounts.map((r) => [r.saleId, r.count]));
    const telBySale = new Map(telCounts.map((r) => [r.saleId, r.count]));
    const sessionBySale = new Map(sessions.map((r) => [r.saleId, r.status]));

    return sales.map((s) => {
      const stats = lotBySale.get(s.id);
      return {
        saleId: s.id,
        title: s.title,
        status: s.status,
        staffBucket: s.staffBucket,
        atgOwned: s.atgOwned,
        deliveryMode: s.deliveryMode,
        startTime: s.startTime,
        endTime: s.endTime,
        department: s.department ?? null,
        coverKey: s.coverKey ?? null,
        lotsTotal: stats?.total ?? 0,
        lotsPublished: stats?.published ?? 0,
        lotsDraft: stats?.draft ?? 0,
        lotsMissingPhotos: stats?.missingPhotos ?? 0,
        lotsMissingEstimates: stats?.missingEstimates ?? 0,
        lotsEstimateAboveCeiling: stats?.estimateAboveCeiling ?? 0,
        pendingRegistrations: regBySale.get(s.id) ?? 0,
        pendingTelephoneBookings: telBySale.get(s.id) ?? 0,
        sessionStatus: sessionBySale.get(s.id) ?? null,
      };
    });
  }
}
