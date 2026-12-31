import type { Database } from "@auction/db";
import { saleNotDeleted } from "@auction/db";
import { lot, payment, sale, saleCategories } from "@auction/db/schema";
import type { CreateSaleInput, Sale, SaleStatus } from "@auction/types";
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { ISaleRepository, ListSalesFilter } from "../interfaces/index.js";
import { mapSaleRow } from "../lib/entity-row-mappers.js";
import { containsPattern } from "../lib/like-pattern.js";
import { staleEditError } from "../lib/lot.error.js";
import { lockSaleRow } from "../lib/sale-row-lock.js";
import { sameInstantMs } from "../lib/same-instant.js";
import {
  atgOwnedDraftSaleForStatusesSql,
  saleIsClosedOnAtgForStaffSql,
} from "./atg-public-catalog.sql.js";
import { queryCreatedAtDailyCounts } from "./created-at-daily-count.query.js";
import { saleInDepartmentsSql, saleStaffSearchSql } from "./sale-search.sql.js";
import {
  saleIsAtgOwnedForStaffSql,
  saleIsAtgPrivateTestSql,
  saleNeedsSetupSql,
  saleStaffStateSql,
} from "./sale-staff-state.sql.js";
import { queryAvgLotsPerSale } from "./sale/sale-analytics-queries.js";

/**
 * A closed ATG auction is settled by hand outside LAX, so it never counts as settled here: it
 * has no LAX winners, and the payment test below would call it settled at once.
 */
function closedOnAtgSettledByHand() {
  return sql`(${eq(sale.status, "draft")} and ${saleIsClosedOnAtgForStaffSql(sale.id)})`;
}

/** Sold lot without captured/refunded buyer payment. */
function soldLotMissingSettledPayment() {
  return sql`exists (
    select 1 from ${lot} l
    where l.sale_id = ${sale.id}
      and l.deleted_at is null
      and l.status = 'ended'
      and l.winner_id is not null
      and not exists (
        select 1 from ${payment} p
        where p.lot_id = l.id
          and p.status in ('captured', 'refunded')
      )
  )`;
}

/**
 * `publicSaleStatus` (domain) reading a sale as cancelled, as a list condition: it is over, it has
 * lots, and every one of them is withdrawn. Lists filter in SQL so their pages stay full.
 */
function saleCancelledByWithdrawal() {
  const lotOfSale = sql`select 1 from ${lot} l where l.sale_id = ${sale.id} and l.deleted_at is null`;
  return sql`((
      ${sale.status} = 'ended'
      or (${sale.status} in ('scheduled', 'active') and ${sale.endTime} <= now())
    )
    and exists (${lotOfSale})
    and not exists (${lotOfSale} and l.status <> 'cancelled'))`;
}

function listWhere(input: Omit<ListSalesFilter, "limit" | "offset" | "sort">) {
  const conditions = [saleNotDeleted()];
  if (input.excludeTestSales) conditions.push(eq(sale.isTest, false));
  if (input.excludeCancelledByWithdrawal) conditions.push(sql`not ${saleCancelledByWithdrawal()}`);
  // An empty status list matches nothing (like an empty saleIds), never "any status".
  const statuses = input.statuses ? input.statuses : input.status ? [input.status] : undefined;
  if (statuses && statuses.length === 0) {
    conditions.push(sql`false`);
  } else if (statuses) {
    const byStatus = inArray(sale.status, statuses);
    const atgDrafts = input.includeAtgOwnedDrafts
      ? atgOwnedDraftSaleForStatusesSql(statuses)
      : undefined;
    conditions.push(atgDrafts ? (or(byStatus, atgDrafts) ?? byStatus) : byStatus);
  }
  const categoryIds = input.categoryIds?.length
    ? input.categoryIds
    : input.categoryId
      ? [input.categoryId]
      : [];
  if (categoryIds.length > 0) {
    conditions.push(sql`exists (
      select 1 from ${saleCategories}
      where ${saleCategories.saleId} = ${sale.id}
        and ${saleCategories.categoryId} in (${sql.join(
          categoryIds.map((categoryId) => sql`${categoryId}`),
          sql`, `,
        )})
    )`);
  }
  const q = input.q?.trim();
  if (q) {
    // Staff also find a sale by its ATG ids and department; the public search is the title only.
    conditions.push(
      input.searchStaffFields ? saleStaffSearchSql(q) : ilike(sale.title, containsPattern(q)),
    );
  }
  if (input.departmentIds && input.departmentIds.length > 0) {
    conditions.push(saleInDepartmentsSql(input.departmentIds));
  }
  if (input.deliveryMode) conditions.push(eq(sale.deliveryMode, input.deliveryMode));
  if (input.settlementStatus === "settled") {
    conditions.push(sql`not ${soldLotMissingSettledPayment()}`);
    conditions.push(sql`not ${closedOnAtgSettledByHand()}`);
  } else if (input.settlementStatus === "unsettled") {
    conditions.push(sql`(${soldLotMissingSettledPayment()} or ${closedOnAtgSettledByHand()})`);
  } else if (input.settlementStatus === "to_settle") {
    conditions.push(soldLotMissingSettledPayment());
    conditions.push(sql`not ${closedOnAtgSettledByHand()}`);
  } else if (input.settlementStatus === "by_hand") {
    conditions.push(closedOnAtgSettledByHand());
  }
  if (input.staffState) {
    conditions.push(saleStaffStateSql(input.staffState.now)[input.staffState.bucket]);
  }
  if (input.saleIds) {
    conditions.push(input.saleIds.length > 0 ? inArray(sale.id, input.saleIds) : sql`false`);
  }
  if (input.atgOwned) conditions.push(saleIsAtgOwnedForStaffSql());
  if (input.excludeAtgPrivateTest) conditions.push(sql`not ${saleIsAtgPrivateTestSql()}`);
  if (input.needsSetup) conditions.push(saleNeedsSetupSql(input.needsSetupReason));
  if (input.pinnedOnly) conditions.push(isNotNull(sale.homePinOrder));
  return conditions.length > 0 ? and(...conditions) : undefined;
}

/** Order for each list sort. The id is a unique tiebreaker so pages never repeat or skip rows. */
const SALE_LIST_ORDER = {
  createdDesc: [desc(sale.createdAt), desc(sale.id)],
  createdAsc: [asc(sale.createdAt), asc(sale.id)],
  startAsc: [asc(sale.startTime), asc(sale.id)],
  startDesc: [desc(sale.startTime), desc(sale.id)],
  endAsc: [asc(sale.endTime), asc(sale.id)],
  endDesc: [desc(sale.endTime), desc(sale.id)],
} as const;

export class DrizzleSaleRepository implements ISaleRepository {
  constructor(private readonly db: Database) {}

  private async categoryIdsBySaleIds(ids: string[]): Promise<Map<string, string[]>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .select({ saleId: saleCategories.saleId, categoryId: saleCategories.categoryId })
      .from(saleCategories)
      .where(inArray(saleCategories.saleId, ids))
      .orderBy(asc(saleCategories.sortOrder));
    const map = new Map<string, string[]>();
    for (const row of rows) {
      const arr = map.get(row.saleId) ?? [];
      arr.push(row.categoryId);
      map.set(row.saleId, arr);
    }
    return map;
  }

  private async withCategoryIds(rows: (typeof sale.$inferSelect)[]): Promise<Sale[]> {
    const categoriesBySale = await this.categoryIdsBySaleIds(rows.map((row) => row.id));
    return rows.map((row) => mapSaleRow(row, categoriesBySale.get(row.id) ?? []));
  }

  async findById(id: string): Promise<Sale | null> {
    const rows = await this.db
      .select()
      .from(sale)
      .where(and(eq(sale.id, id), saleNotDeleted()))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const categories = await this.categoryIdsBySaleIds([row.id]);
    return mapSaleRow(row, categories.get(row.id) ?? []);
  }

  async findByIdForUpdate(id: string): Promise<Sale | null> {
    const row = await lockSaleRow(this.db, id);
    if (!row) return null;
    const categories = await this.categoryIdsBySaleIds([row.id]);
    return mapSaleRow(row, categories.get(row.id) ?? []);
  }

  async findByIds(ids: string[]): Promise<Sale[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(sale)
      .where(and(inArray(sale.id, ids), saleNotDeleted()));
    const categories = await this.categoryIdsBySaleIds(rows.map((r) => r.id));
    return rows.map((r) => mapSaleRow(r, categories.get(r.id) ?? []));
  }

  async create(input: CreateSaleInput): Promise<Sale> {
    const coverImages = input.coverImages ?? [];
    const categoryIds = input.categoryIds ?? (input.categoryId ? [input.categoryId] : []);
    if (!input.createdByLegalEntityId) {
      throw new Error("created_by_legal_entity_id_required");
    }
    const createdByLegalEntityId = input.createdByLegalEntityId;

    const row = await this.db.transaction(async (tx) => {
      const values: typeof sale.$inferInsert = {
        title: input.title,
        description: input.description ?? null,
        coverImages,
        // Same default as DEFAULT_SALE_DELIVERY_MODE in @auction/validators.
        deliveryMode: input.deliveryMode ?? "onsite",
        allowOnlineBidsBeforeGoLive: input.allowOnlineBidsBeforeGoLive ?? false,
        isTest: input.isTest ?? false,
        streamUrl: input.streamUrl ?? null,
        heroPresentation: input.heroPresentation ?? "cover",
        heroVideoUrl: input.heroVideoUrl ?? null,
        locationName: input.locationName ?? null,
        locationAddress: input.locationAddress ?? null,
        locationMapUrl: input.locationMapUrl ?? null,
        locationAddressLine1: input.locationAddressLine1 ?? null,
        locationAddressLine2: input.locationAddressLine2 ?? null,
        locationCity: input.locationCity ?? null,
        locationCounty: input.locationCounty ?? null,
        locationPostcode: input.locationPostcode ?? null,
        locationCountry: input.locationCountry ?? null,
        venueId: input.venueId ?? null,
        ...(input.timeZone !== undefined ? { timeZone: input.timeZone } : {}),
        startTime: input.startTime,
        endTime: input.endTime,
        previewStartTime: input.previewStartTime ?? null,
        terms: input.terms ?? null,
        createdByLegalEntityId,
        status: "draft",
      };
      if (input.buyerPremiumRate !== undefined) {
        values.buyerPremiumRate = input.buyerPremiumRate;
      }
      if (input.buyerPremiumTiers !== undefined) {
        values.buyerPremiumTiers = input.buyerPremiumTiers ?? null;
      }
      const [created] = await tx.insert(sale).values(values).returning();
      if (!created) throw new Error("Failed to create sale");
      if (categoryIds.length > 0) {
        await tx.insert(saleCategories).values(
          categoryIds.map((categoryId, index) => ({
            saleId: created.id,
            categoryId,
            sortOrder: index,
          })),
        );
      }
      return created;
    });
    return mapSaleRow(row, categoryIds);
  }

  async list(filter: ListSalesFilter): Promise<Sale[]> {
    const whereClause = listWhere(filter);
    const order = filter.pinnedOnly
      ? [asc(sale.homePinOrder), asc(sale.id)]
      : SALE_LIST_ORDER[filter.sort ?? "createdDesc"];
    const rows = await this.db
      .select()
      .from(sale)
      .where(whereClause)
      .orderBy(...order)
      .limit(filter.limit)
      .offset(filter.offset);
    return this.withCategoryIds(rows);
  }

  async countMatching(filter: Omit<ListSalesFilter, "limit" | "offset" | "sort">): Promise<number> {
    const whereClause = listWhere(filter);
    const [row] = await (whereClause
      ? this.db.select({ n: sql<number>`count(*)::int` }).from(sale).where(whereClause)
      : this.db.select({ n: sql<number>`count(*)::int` }).from(sale));
    return row?.n ?? 0;
  }

  async findWithStatuses(statuses: SaleStatus[]): Promise<Sale[]> {
    if (statuses.length === 0) return [];
    const rows = await this.db
      .select()
      .from(sale)
      .where(and(inArray(sale.status, statuses), saleNotDeleted()));
    return this.withCategoryIds(rows);
  }

  async update(
    id: string,
    patch: Partial<CreateSaleInput>,
    options?: { expectedUpdatedAt?: Date },
  ): Promise<Sale> {
    const rowPatch: Partial<typeof sale.$inferInsert> = { updatedAt: new Date() };
    if (patch.title !== undefined) rowPatch.title = patch.title;
    if (patch.description !== undefined) rowPatch.description = patch.description ?? null;
    if (patch.coverImages !== undefined) rowPatch.coverImages = patch.coverImages;
    if (patch.dayImages !== undefined)
      (rowPatch as Record<string, unknown>).auctionDayImages = patch.dayImages ?? [];
    if (patch.pressCoverage !== undefined)
      (rowPatch as Record<string, unknown>).pressCoverage = patch.pressCoverage ?? [];
    const categoryIds =
      patch.categoryIds !== undefined
        ? patch.categoryIds
        : patch.categoryId
          ? [patch.categoryId]
          : undefined;
    if (patch.startTime !== undefined) rowPatch.startTime = patch.startTime;
    if (patch.endTime !== undefined) rowPatch.endTime = patch.endTime;
    if (patch.previewStartTime !== undefined)
      rowPatch.previewStartTime = patch.previewStartTime ?? null;
    if (patch.buyerPremiumRate !== undefined) rowPatch.buyerPremiumRate = patch.buyerPremiumRate;
    if (patch.buyerPremiumTiers !== undefined)
      rowPatch.buyerPremiumTiers = patch.buyerPremiumTiers ?? null;
    if (patch.terms !== undefined) rowPatch.terms = patch.terms ?? null;
    if (patch.deliveryMode !== undefined) rowPatch.deliveryMode = patch.deliveryMode;
    if (patch.allowOnlineBidsBeforeGoLive !== undefined) {
      rowPatch.allowOnlineBidsBeforeGoLive = patch.allowOnlineBidsBeforeGoLive;
    }
    if (patch.isTest !== undefined) rowPatch.isTest = patch.isTest;
    if (patch.streamUrl !== undefined) rowPatch.streamUrl = patch.streamUrl;
    if (patch.heroPresentation !== undefined) rowPatch.heroPresentation = patch.heroPresentation;
    if (patch.heroVideoUrl !== undefined) rowPatch.heroVideoUrl = patch.heroVideoUrl;
    if (patch.locationName !== undefined) rowPatch.locationName = patch.locationName ?? null;
    if (patch.locationAddress !== undefined)
      rowPatch.locationAddress = patch.locationAddress ?? null;
    if (patch.locationMapUrl !== undefined) rowPatch.locationMapUrl = patch.locationMapUrl ?? null;
    if (patch.locationAddressLine1 !== undefined)
      rowPatch.locationAddressLine1 = patch.locationAddressLine1 ?? null;
    if (patch.locationAddressLine2 !== undefined)
      rowPatch.locationAddressLine2 = patch.locationAddressLine2 ?? null;
    if (patch.locationCity !== undefined) rowPatch.locationCity = patch.locationCity ?? null;
    if (patch.locationCounty !== undefined) rowPatch.locationCounty = patch.locationCounty ?? null;
    if (patch.locationPostcode !== undefined)
      rowPatch.locationPostcode = patch.locationPostcode ?? null;
    if (patch.locationCountry !== undefined)
      rowPatch.locationCountry = patch.locationCountry ?? null;
    if (patch.venueId !== undefined) rowPatch.venueId = patch.venueId ?? null;
    if (patch.timeZone !== undefined) rowPatch.timeZone = patch.timeZone;

    const row = await this.db.transaction(async (tx) => {
      // A zone change only lands on a sale that is a draft and has never been published, so a
      // publish that races this save cannot have its zone moved underneath it.
      const zoneGuard =
        patch.timeZone !== undefined
          ? [eq(sale.status, "draft"), isNull(sale.firstPublishedAt)]
          : [];
      const [updated] = await tx
        .update(sale)
        .set(rowPatch)
        .where(
          and(
            eq(sale.id, id),
            saleNotDeleted(),
            ...zoneGuard,
            // Compare and set: the write lands only on the version the editor loaded.
            options?.expectedUpdatedAt
              ? sameInstantMs(sale.updatedAt, options.expectedUpdatedAt)
              : undefined,
          ),
        )
        .returning();
      if (!updated) {
        if (options?.expectedUpdatedAt) {
          const [current] = await tx
            .select({ updatedAt: sale.updatedAt })
            .from(sale)
            .where(and(eq(sale.id, id), saleNotDeleted()))
            .limit(1);
          if (current && current.updatedAt.getTime() !== options.expectedUpdatedAt.getTime()) {
            throw staleEditError("sale", current.updatedAt);
          }
        }
        throw new Error("Sale update failed");
      }
      if (categoryIds !== undefined) {
        await tx.delete(saleCategories).where(eq(saleCategories.saleId, id));
        if (categoryIds.length > 0) {
          await tx.insert(saleCategories).values(
            categoryIds.map((categoryId, index) => ({
              saleId: id,
              categoryId,
              sortOrder: index,
            })),
          );
        }
      }
      return updated;
    });
    const categories = await this.categoryIdsBySaleIds([row.id]);
    return mapSaleRow(row, categories.get(row.id) ?? []);
  }

  async transitionStatus(
    id: string,
    from: readonly Sale["status"][],
    to: Sale["status"],
  ): Promise<boolean> {
    const rows = await this.db
      .update(sale)
      .set({
        status: to,
        updatedAt: new Date(),
        ...(to === "draft"
          ? {}
          : { firstPublishedAt: sql`coalesce(${sale.firstPublishedAt}, now())` }),
      })
      .where(and(eq(sale.id, id), inArray(sale.status, [...from])))
      .returning({ id: sale.id });
    return rows.length > 0;
  }

  async updateStatus(id: string, status: Sale["status"]): Promise<void> {
    await this.db
      .update(sale)
      .set({
        status,
        updatedAt: new Date(),
        // Stamped once, the first time the sale leaves draft; never cleared.
        ...(status === "draft"
          ? {}
          : { firstPublishedAt: sql`coalesce(${sale.firstPublishedAt}, now())` }),
      })
      .where(eq(sale.id, id));
  }

  async countCreatedAtByDay(rangeStart: Date): Promise<Map<string, number>> {
    return queryCreatedAtDailyCounts(this.db, sale, sale.createdAt, rangeStart, saleNotDeleted());
  }

  async avgLotsPerSale(): Promise<number> {
    return queryAvgLotsPerSale(this.db);
  }
}
