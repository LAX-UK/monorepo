import { atgAuctionLink, atgLotLink, lot, sale } from "@auction/db/schema";
import type { LotStatus, SaleStatus } from "@auction/types";
import { PUBLIC_LOT_STATUSES, PUBLIC_SALE_STATUSES } from "@auction/validators";
import { type SQL, and, eq, inArray, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { atgLotSoldSql } from "./atg-lot-link.sql.js";

type SaleIdRef = SQL | AnyPgColumn;

/** True unless the sale is flagged as a test sale (a test sale is never public or announced). */
export function saleIsNotTestSql(saleIdRef: SaleIdRef): SQL {
  return sql`not exists (
    select 1 from sale test_sale
    where test_sale.id = ${saleIdRef} and test_sale.is_test = true
  )`;
}

type AtgAuctionRemoteStatus = "published" | "closed";

/**
 * A sale whose ATG auction is in `remoteStatus`: it was created on ATG, and a closed one has at
 * least one lot sold. `publicOnly` adds what the public catalogue requires on top: not a test
 * sale, and listed on the public marketplace. Staff do not need either, so a private-test or test
 * ATG auction still reads as owned to them.
 */
function atgAuctionStateSql(
  saleIdRef: SaleIdRef,
  remoteStatus: AtgAuctionRemoteStatus,
  publicOnly: boolean,
): SQL {
  const closedWithSales =
    remoteStatus === "closed"
      ? sql`and exists (
        select 1 from ${atgLotLink} ll
        where ll.sale_id = al.sale_id and ${atgLotSoldSql(sql`ll.sold`, sql`ll.status`)}
      )`
      : sql``;
  const marketplace = publicOnly ? sql`and al.distribution = 'public_marketplace'` : sql``;
  const linked = sql`exists (
    select 1 from ${atgAuctionLink} al
    where al.sale_id = ${saleIdRef}
      and al.atg_auction_id is not null
      and al.remote_status = ${sql.raw(`'${remoteStatus}'`)}
      ${marketplace}
      ${closedWithSales}
  )`;
  return publicOnly ? sql`(${saleIsNotTestSql(saleIdRef)} and ${linked})` : linked;
}

/** Sale whose ATG auction is published (bidding open on the White Label). */
export function saleIsLiveOnAtgSql(saleIdRef: SaleIdRef): SQL {
  return atgAuctionStateSql(saleIdRef, "published", true);
}

/** Sale whose ATG auction closed with at least one lot sold. */
export function saleEndedOnAtgWithSalesSql(saleIdRef: SaleIdRef): SQL {
  return atgAuctionStateSql(saleIdRef, "closed", true);
}

/** Draft LAX sale owned by ATG (see `resolveSaleSellingPlatform`) — read-only on lax.bid. */
export function saleIsAtgOwnedSql(saleIdRef: SaleIdRef): SQL {
  return sql`(${saleIsLiveOnAtgSql(saleIdRef)} or ${saleEndedOnAtgWithSalesSql(saleIdRef)})`;
}

/** Published on ATG, for staff: no public-only conditions. */
export function saleIsPublishedOnAtgForStaffSql(saleIdRef: SaleIdRef): SQL {
  return atgAuctionStateSql(saleIdRef, "published", false);
}

/** Closed on ATG with lots sold, for staff: no public-only conditions. */
export function saleIsClosedOnAtgForStaffSql(saleIdRef: SaleIdRef): SQL {
  return atgAuctionStateSql(saleIdRef, "closed", false);
}

/**
 * ATG ownership check matching a public status filter: a live ATG auction counts as
 * scheduled/active, a closed one with sales counts as ended. Undefined when nothing matches.
 */
function saleOnAtgForStatusesSql(
  saleIdRef: SaleIdRef,
  statuses: readonly string[],
): SQL | undefined {
  const live = statuses.includes("scheduled") || statuses.includes("active");
  const ended = statuses.includes("ended");
  if (live && ended) return saleIsAtgOwnedSql(saleIdRef);
  if (live) return saleIsLiveOnAtgSql(saleIdRef);
  if (ended) return saleEndedOnAtgWithSalesSql(saleIdRef);
  return undefined;
}

/** Draft sales owned by ATG that belong in a public sale list filtered by `statuses`. */
export function atgOwnedDraftSaleForStatusesSql(statuses: readonly SaleStatus[]): SQL | undefined {
  const onAtg = saleOnAtgForStatusesSql(sale.id, statuses);
  return onAtg ? and(eq(sale.status, "draft"), onAtg) : undefined;
}

/** Draft lots in ATG-owned sales that belong in a public lot list filtered by `statuses`. */
export function atgOwnedDraftLotForStatusesSql(statuses: readonly LotStatus[]): SQL | undefined {
  const onAtg = saleOnAtgForStatusesSql(lot.saleId, statuses);
  return onAtg ? and(eq(lot.status, "draft"), sql`${lot.saleId} is not null`, onAtg) : undefined;
}

function requireSql(condition: SQL | undefined, name: string): SQL {
  if (!condition) throw new Error(`${name}: empty condition`);
  return condition;
}

/** Public marketing visibility for sales (includes ATG-owned drafts). */
export function publicSaleCondition(): SQL {
  return requireSql(
    and(
      eq(sale.isTest, false),
      or(
        inArray(sale.status, [...PUBLIC_SALE_STATUSES] as SaleStatus[]),
        and(eq(sale.status, "draft"), saleIsAtgOwnedSql(sale.id)),
      ),
    ),
    "publicSaleCondition",
  );
}

/**
 * A sale's catalogue: the public lots plus its withdrawn ones, so numbering has no gaps.
 * Browse, search, counts and previews keep using {@link publicLotCondition}.
 */
export function publicCatalogueLotCondition(): SQL {
  return requireSql(
    or(
      publicLotCondition(),
      and(
        eq(lot.status, "cancelled"),
        sql`${lot.saleId} is not null`,
        saleIsNotTestSql(lot.saleId),
      ),
    ),
    "publicCatalogueLotCondition",
  );
}

/** Public marketing visibility for lots joined to their sale. */
export function publicLotCondition(): SQL {
  return requireSql(
    and(
      sql`(${lot.saleId} is null or ${saleIsNotTestSql(lot.saleId)})`,
      or(
        inArray(lot.status, [...PUBLIC_LOT_STATUSES] as LotStatus[]),
        and(eq(lot.status, "draft"), sql`${lot.saleId} is not null`, saleIsAtgOwnedSql(lot.saleId)),
      ),
    ),
    "publicLotCondition",
  );
}
