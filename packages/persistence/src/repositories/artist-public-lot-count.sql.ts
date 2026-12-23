import {
  PUBLIC_BROWSE_LOT_STATUSES,
  PUBLIC_BROWSE_SALE_STATUSES,
  PUBLIC_LOT_STATUSES,
  PUBLIC_SALE_STATUSES,
} from "@auction/validators";
import { type SQL, sql } from "drizzle-orm";
import { lotResultPendingSql } from "../lib/lot-result-pending.sql.js";
import { atgLotSoldSql } from "./atg-lot-link.sql.js";
import { saleIsAtgOwnedSql, saleIsLiveOnAtgSql } from "./atg-public-catalog.sql.js";

const publicBrowseLotStatusesSql = sql.join(
  PUBLIC_BROWSE_LOT_STATUSES.map((status) => sql`${status}`),
  sql`, `,
);

const publicBrowseSaleStatusesSql = sql.join(
  PUBLIC_BROWSE_SALE_STATUSES.map((status) => sql`${status}`),
  sql`, `,
);

const publicCatalogLotStatusesSql = sql.join(
  PUBLIC_LOT_STATUSES.map((status) => sql`${status}`),
  sql`, `,
);

const publicCatalogSaleStatusesSql = sql.join(
  PUBLIC_SALE_STATUSES.map((status) => sql`${status}`),
  sql`, `,
);

type AtgSaleSql = (saleIdRef: SQL) => SQL;

function parentSaleIsPublicSql(saleStatusesSql: SQL, atgDraftSql: AtgSaleSql) {
  return sql`
    lot.sale_id is null
    or exists (
      select 1
      from sale parent_sale
      where parent_sale.id = lot.sale_id
        and parent_sale.deleted_at is null
        and parent_sale.is_test = false
        and (
          parent_sale.status in (${saleStatusesSql})
          or (parent_sale.status = 'draft' and ${atgDraftSql(sql`parent_sale.id`)})
        )
    )
  `;
}

function artistPublicLotPredicatesSql(input: {
  lotStatusesSql: SQL;
  saleStatusesSql: SQL;
  atgDraftSql: AtgSaleSql;
}): SQL {
  return sql`
    lot.artist_id = artist_profile.id
    and lot.deleted_at is null
    and (
      lot.status in (${input.lotStatusesSql})
      or (
        lot.status = 'draft'
        and lot.sale_id is not null
        and ${input.atgDraftSql(sql`lot.sale_id`)}
      )
    )
    and (${parentSaleIsPublicSql(input.saleStatusesSql, input.atgDraftSql)})
  `;
}

/**
 * Correlates lot rows to the outer `artist_profile` row — browse surfaces (active + scheduled).
 * Draft lots of an ATG auction that is live count as upcoming.
 */
function artistPublicBrowseLotPredicatesSql(): SQL {
  return artistPublicLotPredicatesSql({
    lotStatusesSql: publicBrowseLotStatusesSql,
    saleStatusesSql: publicBrowseSaleStatusesSql,
    atgDraftSql: saleIsLiveOnAtgSql,
  });
}

/** Correlates lot rows to the outer `artist_profile` row — public catalogue (incl. ended). */
function artistPublicCatalogLotPredicatesSql(): SQL {
  return artistPublicLotPredicatesSql({
    lotStatusesSql: publicCatalogLotStatusesSql,
    saleStatusesSql: publicCatalogSaleStatusesSql,
    atgDraftSql: saleIsAtgOwnedSql,
  });
}

/** Count of public catalogue lots for directory cards (matches profile #works "All"). */
export function artistPublicCatalogLotCountSubquery() {
  return sql<number>`(
    select count(*)::int
    from lot
    where ${artistPublicCatalogLotPredicatesSql()}
  )`;
}

/** Count of public ended lots: the artist's results, for cards of artists with nothing on sale. */
export function artistPublicResultCountSubquery() {
  return sql<number>`(
    select count(*)::int
    from lot
    where ${artistPublicCatalogLotPredicatesSql()}
      and lot.status = 'ended'
  )`;
}

/**
 * First image of a representative public lot, for directory cards of artists without a portrait:
 * what is on sale first, then the most recent result. Lots without an image are skipped.
 */
export function artistRepresentativeWorkImageSubquery() {
  return sql<string | null>`(
    select lot.images[1]
    from lot
    where ${artistPublicCatalogLotPredicatesSql()}
      and cardinality(lot.images) > 0
      and coalesce(lot.images[1], '') <> ''
    order by (lot.status in ('active', 'scheduled')) desc, lot.created_at desc
    limit 1
  )`;
}

/**
 * First image of the work the home page shows for an artist: the lot on sale that closes next,
 * else the most recent sold lot. `null` when there is neither, so the card falls back to the
 * portrait; an unsold or result-pending (re-offered) lot is never the artist's work here. Lots
 * without an image are skipped.
 *
 * ATG-run sales keep the buyer on ATG, so their lots never get a `winner_id`. Those count by ATG's
 * own result (`atgLotSoldSql`: the sold flag or ATG's sold status on the lot link, the rule the
 * sale pages use); a draft lot of a sale live on ATG counts as on sale.
 */
export function artistFeaturedWorkImageSubquery() {
  const atgSold = sql`exists (
    select 1 from atg_lot_link ll
    where ll.lot_id = lot.id and ${atgLotSoldSql(sql`ll.sold`, sql`ll.status`)}
  )`;
  const onSale = sql`(
    lot.status in ('active', 'scheduled')
    or (lot.status = 'draft' and lot.sale_id is not null and ${saleIsLiveOnAtgSql(sql`lot.sale_id`)})
  )`;
  return sql<string | null>`(
    select lot.images[1]
    from lot
    where ${artistPublicCatalogLotPredicatesSql()}
      and cardinality(lot.images) > 0
      and coalesce(lot.images[1], '') <> ''
      and (
        ${onSale}
        or (lot.status = 'ended' and lot.winner_id is not null and not ${lotResultPendingSql()})
        or (lot.status in ('ended', 'draft') and ${atgSold})
      )
    order by (${onSale}) desc,
      (case when ${onSale} then lot.end_time end) asc,
      lot.end_time desc,
      lot.created_at desc
    limit 1
  )`;
}

/** EXISTS filter for artists with upcoming (`active` | `scheduled`) browse lots. */
export function artistHasPublicBrowseLotsExists() {
  return sql`exists (
    select 1
    from lot
    where ${artistPublicBrowseLotPredicatesSql()}
  )`;
}
