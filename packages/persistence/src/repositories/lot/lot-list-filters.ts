import { lotNotDeleted, saleNotDeleted } from "@auction/db";
import { lot, lotCategories, sale } from "@auction/db/schema";
import { PUBLIC_SALE_STATUSES } from "@auction/validators";
import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, lte, or, sql } from "drizzle-orm";
import type {
  ListCatalogLotsBySalePageInput,
  ListLotsFilter,
  ListLotsSort,
  SaleCatalogLotsSort,
} from "../../interfaces/index.js";
import { containsPattern } from "../../lib/like-pattern.js";
import { lotResultPendingSql } from "../../lib/lot-result-pending.sql.js";
import {
  atgOwnedDraftLotForStatusesSql,
  publicCatalogueLotCondition,
  publicSaleCondition,
  saleIsAtgOwnedSql,
} from "../atg-public-catalog.sql.js";
import { lotStaffStatusCondition } from "../lot-staff-state.sql.js";

export type ListWhereInput = Omit<ListLotsFilter, "limit" | "offset" | "sort">;

export function endYearBoundsUtc(year: number): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(year, 0, 1)),
    end: new Date(Date.UTC(year + 1, 0, 1)),
  };
}

export function publicParentSaleExists() {
  return sql`(
    ${lot.saleId} IS NULL
    OR EXISTS (
      SELECT 1 FROM ${sale} AS parent_sale
      WHERE parent_sale.id = ${lot.saleId}
        AND parent_sale.deleted_at IS NULL
        AND parent_sale.is_test = false
        AND (
          parent_sale.status IN (${sql.join(
            PUBLIC_SALE_STATUSES.map((status) => sql`${status}`),
            sql`, `,
          )})
          OR (parent_sale.status = 'draft' AND ${saleIsAtgOwnedSql(sql`parent_sale.id`)})
        )
    )
  )`;
}

export function listWhere(input: ListWhereInput) {
  const conditions = [lotNotDeleted()];
  const statuses = input.statuses ?? (input.status ? [input.status] : undefined);
  if (statuses !== undefined) {
    if (statuses.length === 0) {
      conditions.push(sql`false`);
    } else {
      const byStatus =
        (input.staffNow ? lotStaffStatusCondition(statuses, input.staffNow) : undefined) ??
        inArray(lot.status, statuses);
      const atgDrafts = input.requirePublicParentSale
        ? atgOwnedDraftLotForStatusesSql(statuses)
        : undefined;
      conditions.push(atgDrafts ? (or(byStatus, atgDrafts) ?? byStatus) : byStatus);
    }
  }
  const categoryIds = input.categoryIds?.length
    ? input.categoryIds
    : input.categoryId
      ? [input.categoryId]
      : [];
  if (categoryIds.length > 0) {
    conditions.push(sql`exists (
      select 1 from ${lotCategories}
      where ${lotCategories.lotId} = ${lot.id}
        and ${lotCategories.categoryId} in (${sql.join(
          categoryIds.map((categoryId) => sql`${categoryId}`),
          sql`, `,
        )})
    )`);
  }
  if (input.ids) conditions.push(input.ids.length > 0 ? inArray(lot.id, input.ids) : sql`false`);
  if (input.sellerLegalEntityId)
    conditions.push(eq(lot.sellerLegalEntityId, input.sellerLegalEntityId));
  if (input.winnerId) conditions.push(eq(lot.winnerId, input.winnerId));
  if (input.buyerLegalEntityId) {
    conditions.push(eq(lot.buyerLegalEntityId, input.buyerLegalEntityId));
  }
  if (input.saleId) conditions.push(eq(lot.saleId, input.saleId));
  if (input.artistId) conditions.push(eq(lot.artistId, input.artistId));
  if (input.endYear !== undefined) {
    const { start, end } = endYearBoundsUtc(input.endYear);
    conditions.push(gte(lot.endTime, start));
    conditions.push(lt(lot.endTime, end));
  }
  if (input.endingWithinHours !== undefined && input.endingWithinHours > 0) {
    const now = new Date();
    const endBefore = new Date(now.getTime() + input.endingWithinHours * 60 * 60 * 1000);
    conditions.push(eq(lot.status, "active"));
    conditions.push(gt(lot.endTime, now));
    conditions.push(lte(lot.endTime, endBefore));
  }
  if (input.search?.trim()) {
    const text = input.search.trim().slice(0, 200);
    if (text.length >= 3) {
      conditions.push(ilike(lot.title, containsPattern(text)));
    } else if (text.length > 0) {
      conditions.push(sql`false`);
    }
  }
  if (input.needsPhotos) {
    conditions.push(sql`cardinality(${lot.images}) = 0`);
  }
  if (input.requirePublicParentSale) {
    conditions.push(publicParentSaleExists());
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

const lotNumberOrder = sql`coalesce(${lot.lotNumber}, 999999)`;

/**
 * The price a lot is ordered by: the price the public reads. An ended lot whose result is still
 * open, and an open sealed lot, show their starting price, so they sort there too; ordering by the
 * real price would place them where the price no one may see puts them.
 */
export const shownPriceOrder = sql`case when ${lot.status} = 'active' and ${lot.auctionType} = 'sealed' then ${lot.startingPrice} when ${lot.status} = 'ended' and ${lotResultPendingSql()} then ${lot.startingPrice} else ${lot.currentPrice} end`;

/**
 * The order of a sale's catalogue page. On every sort but lot order a withdrawn (cancelled) lot is
 * pinned last, since it has no price or close to place it by; lot order keeps it at its number.
 * Ties fall back to lot number then id so pages never repeat or skip a row.
 */
export function catalogSalePageOrderBy(sort: SaleCatalogLotsSort) {
  const withdrawnLast = asc(sql`(${lot.status} = 'cancelled')`);
  switch (sort) {
    case "priceAsc":
      return [withdrawnLast, asc(shownPriceOrder), asc(lotNumberOrder), asc(lot.id)];
    case "priceDesc":
      return [withdrawnLast, desc(shownPriceOrder), asc(lotNumberOrder), asc(lot.id)];
    case "endingAsc":
      return [withdrawnLast, asc(lot.endTime), asc(lotNumberOrder), asc(lot.id)];
    default:
      return [asc(lotNumberOrder), asc(lot.id)];
  }
}

export function catalogLotsBySaleWhere(
  input: Omit<ListCatalogLotsBySalePageInput, "sort" | "limit" | "offset">,
) {
  const conditions = [eq(lot.saleId, input.saleId), lotNotDeleted()];
  if (input.lotStatuses !== undefined) {
    if (input.lotStatuses.length === 0) {
      conditions.push(sql`false`);
    } else {
      conditions.push(inArray(lot.status, input.lotStatuses));
    }
  }
  if (input.requirePublicSale) {
    conditions.push(eq(sale.id, lot.saleId), saleNotDeleted());
    conditions.push(publicSaleCondition());
    conditions.push(publicCatalogueLotCondition());
  }
  return and(...conditions);
}

export function listOrderBy(sort: ListLotsSort | undefined) {
  switch (sort) {
    case "endingAsc":
      return asc(lot.endTime);
    case "hammerDesc":
      return desc(shownPriceOrder);
    case "endedDesc":
      return desc(lot.endTime);
    default:
      return desc(lot.createdAt);
  }
}
