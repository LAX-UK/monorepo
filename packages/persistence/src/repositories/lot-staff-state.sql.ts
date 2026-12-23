import { lot } from "@auction/db/schema";
import type { LotStatus } from "@auction/types";
import { type SQL, eq, inArray, or, sql } from "drizzle-orm";
import { atgLotEndedSql } from "./atg-lot-link.sql.js";
import {
  saleIsClosedOnAtgForStaffSql,
  saleIsPublishedOnAtgForStaffSql,
} from "./atg-public-catalog.sql.js";

/** The lot statuses an ATG lot can read as; every other status is read as LAX stores it. */
const ATG_READ_STATUSES = ["draft", "scheduled", "active", "ended"] as const;
type AtgReadStatus = (typeof ATG_READ_STATUSES)[number];

/** The lot's sale, as a draft sale with the given extra condition on its row `lot_sale`. */
function draftSaleOfLot(condition: SQL): SQL {
  return sql`exists (
    select 1 from sale lot_sale
    where lot_sale.id = ${lot.saleId}
      and lot_sale.status = 'draft'
      and ${condition}
  )`;
}

const lotSaleId = sql`lot_sale.id`;

/** The lot has been sent to ATG for the sale it is in now: a lot moved out of an ATG sale is not. */
const lotSentToAtg = sql`exists (
  select 1 from atg_lot_link ll
  where ll.lot_id = ${lot.id} and ll.sale_id = ${lot.saleId}
)`;

/** ATG has ended the lot, whatever its result. */
const lotEndedOnAtg = sql`exists (
  select 1 from atg_lot_link ll
  where ll.lot_id = ${lot.id} and ll.sale_id = ${lot.saleId}
    and ${atgLotEndedSql(sql`ll.sold`, sql`ll.status`)}
)`;

/**
 * SQL twin of `atgLotStaffState(...).status`, plus the stored statuses. A lot LAX stores as a
 * draft, that has been sent to ATG, in a sale ATG owns, takes its status from that sale's state:
 * Scheduled before the sale starts, Active while it is open and the lot has not ended on ATG, and
 * Ended once ATG has ended the lot or the auction is closed. Any other lot keeps its stored
 * status. `now` is when the sale's start is read, as the rule reads it.
 */
export function lotStaffStatusSql(now: Date): Record<AtgReadStatus, SQL> {
  const published = saleIsPublishedOnAtgForStaffSql(lotSaleId);
  const closed = saleIsClosedOnAtgForStaffSql(lotSaleId);
  const notStarted = sql`lot_sale.start_time > ${now}`;
  const atgDraftLot = (saleCondition: SQL) =>
    sql`(${eq(lot.status, "draft")} and ${lotSentToAtg} and ${draftSaleOfLot(saleCondition)})`;
  const ownedByAtg = sql`(${published} or ${closed})`;
  return {
    draft: sql`(${eq(lot.status, "draft")} and not (${lotSentToAtg} and ${draftSaleOfLot(ownedByAtg)}))`,
    scheduled: sql`(${eq(lot.status, "scheduled")} or ${atgDraftLot(sql`${published} and ${notStarted}`)})`,
    active: sql`(${eq(lot.status, "active")} or (${atgDraftLot(sql`${published} and not ${notStarted}`)} and not ${lotEndedOnAtg}))`,
    ended: sql`(${eq(lot.status, "ended")} or ${atgDraftLot(closed)} or (${atgDraftLot(sql`${published} and not ${notStarted}`)} and ${lotEndedOnAtg}))`,
  };
}

/** A lot status filter read as staff see it; statuses ATG never changes match as stored. */
export function lotStaffStatusCondition(
  statuses: readonly LotStatus[],
  now: Date,
): SQL | undefined {
  const twin = lotStaffStatusSql(now);
  const read = statuses.filter((s): s is AtgReadStatus =>
    (ATG_READ_STATUSES as readonly string[]).includes(s),
  );
  const stored = statuses.filter((s) => !read.includes(s as AtgReadStatus));
  return or(
    ...read.map((status) => twin[status]),
    stored.length > 0 ? inArray(lot.status, [...stored]) : undefined,
  );
}
