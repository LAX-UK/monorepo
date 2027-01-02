import type { Database } from "@auction/db";
import {
  atgAuctionLink,
  atgLotLink,
  closingSoonEmailLot,
  lot,
  sale,
  watchlist,
} from "@auction/db/schema";
import { and, eq, gt, isNull, lte, sql } from "drizzle-orm";
import type {
  IPartnerClosingTodayReader,
  PartnerClosingTodayWatch,
} from "../interfaces/partner-closing-today.js";
import { atgLotEndedSql } from "./atg-lot-link.sql.js";
import { saleIsLiveOnAtgSql } from "./atg-public-catalog.sql.js";

export class DrizzlePartnerClosingTodayReader implements IPartnerClosingTodayReader {
  constructor(private readonly db: Database) {}

  listWatches(now: Date, until: Date): Promise<PartnerClosingTodayWatch[]> {
    return (
      this.db
        .select({
          userId: watchlist.userId,
          saleId: sale.id,
          lotId: lot.id,
          partnerSaleUrl: atgAuctionLink.whiteLabelUrl,
        })
        .from(watchlist)
        .innerJoin(lot, eq(lot.id, watchlist.lotId))
        .innerJoin(sale, eq(sale.id, lot.saleId))
        .innerJoin(atgAuctionLink, eq(atgAuctionLink.saleId, sale.id))
        // Only a lot that was sent to the partner can close there.
        .innerJoin(atgLotLink, eq(atgLotLink.lotId, lot.id))
        .where(
          and(
            eq(sale.status, "draft"),
            eq(lot.status, "draft"),
            isNull(sale.deletedAt),
            isNull(lot.deletedAt),
            // A live (auctioneer-run) auction has no lots closing one by one.
            eq(atgAuctionLink.auctionType, "Timed"),
            gt(sale.endTime, now),
            lte(sale.endTime, until),
            saleIsLiveOnAtgSql(sale.id),
            sql`not coalesce(${atgLotEndedSql(atgLotLink.sold, atgLotLink.status)}, false)`,
            sql`not exists (
            select 1 from ${closingSoonEmailLot} told
            join ${lot} told_lot on told_lot.id = told.lot_id
            where told.user_id = ${watchlist.userId} and told_lot.sale_id = ${sale.id}
          )`,
          ),
        )
    );
  }
}
