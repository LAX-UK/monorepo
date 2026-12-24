import { atgAuctionLink, lot, sale } from "@auction/db/schema";
import type { StaffSaleBucket } from "@auction/domain";
import { type SQL, eq, gt, lte, sql } from "drizzle-orm";
import type { SaleSetupReason } from "../interfaces/filters.js";
import {
  saleIsClosedOnAtgForStaffSql,
  saleIsPublishedOnAtgForStaffSql,
} from "./atg-public-catalog.sql.js";

/**
 * A draft sale ATG owns, for staff (`sellingPlatform === "atg"`): its auction is published on ATG,
 * or closed there with a lot sold. Unlike the public catalogue, a test sale or a private-test
 * auction is owned too, so staff see its real state.
 */
export function saleIsAtgOwnedForStaffSql(): SQL {
  return sql`(${eq(sale.status, "draft")} and (${saleIsPublishedOnAtgForStaffSql(sale.id)} or ${saleIsClosedOnAtgForStaffSql(sale.id)}))`;
}

/**
 * SQL twin of `saleStaffState(...).bucket`. A sale ATG owns is Upcoming before its start, Live
 * while its auction is published, and Ended once the auction is closed; any other sale takes its
 * bucket from its stored status. Freshness never decides a bucket, so the twin needs no
 * freshness input; the phase is read at `now`, as the rule reads it.
 */
export function saleStaffStateSql(now: Date): Record<StaffSaleBucket, SQL> {
  const openOnAtg = sql`(${eq(sale.status, "draft")} and ${saleIsPublishedOnAtgForStaffSql(sale.id)})`;
  const closedOnAtg = sql`(${eq(sale.status, "draft")} and ${saleIsClosedOnAtgForStaffSql(sale.id)})`;
  return {
    draft: sql`(${eq(sale.status, "draft")} and not ${saleIsAtgOwnedForStaffSql()})`,
    upcoming: sql`(${eq(sale.status, "scheduled")} or (${openOnAtg} and ${gt(sale.startTime, now)}))`,
    live: sql`(${eq(sale.status, "active")} or (${openOnAtg} and ${lte(sale.startTime, now)}))`,
    ended: sql`(${eq(sale.status, "ended")} or ${closedOnAtg})`,
    cancelled: sql`(${eq(sale.status, "cancelled")})`,
  };
}

/** A sale ATG owns whose auction is not listed on the public marketplace: a private test. */
export function saleIsAtgPrivateTestSql(): SQL {
  return sql`(${saleIsAtgOwnedForStaffSql()} and exists (
    select 1 from ${atgAuctionLink} al
    where al.sale_id = ${sale.id}
      and al.distribution is distinct from 'public_marketplace'
  ))`;
}

/**
 * The ATG auction still holds the sale: linked and not closed, or closed with the sale not given a
 * start time after the close (`sale.start_time > atg_auction_link.closed_at`). Mirrors the part of
 * `saleNeedsSetup` that reads ATG; "linked" is a link row, whether or not ATG has answered yet.
 */
function atgHoldsSaleSql(): SQL {
  return sql`exists (
    select 1 from ${atgAuctionLink} al
    where al.sale_id = ${sale.id}
      and (
        al.remote_status is distinct from 'closed'
        or al.closed_at is null
        or ${sale.startTime} <= al.closed_at
      )
  )`;
}

/** The sale has no lot that is still in it. */
function saleHasNoLotsSql(): SQL {
  return sql`not exists (
    select 1 from ${lot} l
    where l.sale_id = ${sale.id}
      and l.deleted_at is null
  )`;
}

/** The sale is onsite and names no venue: no location name and no venue record. */
function saleOnsiteWithoutVenueSql(): SQL {
  return sql`(
    ${eq(sale.deliveryMode, "onsite")}
    and nullif(trim(${sale.locationName}), '') is null
    and ${sale.venueId} is null
  )`;
}

/**
 * SQL twin of `saleNeedsSetup`: a draft ATG does not own or hold that has no lots, or is onsite
 * with no venue (a location name or a venue record). A sale's dates are never null. With a
 * `reason`, only the drafts that need setting up for that reason.
 */
export function saleNeedsSetupSql(reason?: SaleSetupReason): SQL {
  const missing =
    reason === "no_lots"
      ? saleHasNoLotsSql()
      : reason === "no_venue"
        ? saleOnsiteWithoutVenueSql()
        : sql`(${saleHasNoLotsSql()} or ${saleOnsiteWithoutVenueSql()})`;
  return sql`(
    ${eq(sale.status, "draft")}
    and not ${saleIsAtgOwnedForStaffSql()}
    and not ${atgHoldsSaleSql()}
    and ${missing}
  )`;
}
