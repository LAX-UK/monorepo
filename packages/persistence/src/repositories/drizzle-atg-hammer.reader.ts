import type { Database } from "@auction/db";
import { saleNotDeleted } from "@auction/db";
import { atgAuctionLink, atgLotLink, sale } from "@auction/db/schema";
import { and, eq, gte, sql } from "drizzle-orm";
import type { IAtgHammerReader } from "../interfaces/atg-hammer.reader.js";
import { atgLotSoldSql } from "./atg-lot-link.sql.js";

export class DrizzleAtgHammerReader implements IAtgHammerReader {
  constructor(private readonly db: Database) {}

  async sumClosedHammer(since: Date): Promise<string> {
    const [row] = await this.db
      .select({ total: sql<string>`coalesce(sum(${atgLotLink.hammerPrice}), 0)::text` })
      .from(atgLotLink)
      .innerJoin(atgAuctionLink, eq(atgAuctionLink.saleId, atgLotLink.saleId))
      .innerJoin(sale, eq(sale.id, atgLotLink.saleId))
      .where(
        and(
          saleNotDeleted(),
          eq(sale.isTest, false),
          eq(atgAuctionLink.remoteStatus, "closed"),
          eq(atgAuctionLink.distribution, "public_marketplace"),
          gte(atgAuctionLink.closedAt, since),
          atgLotSoldSql(atgLotLink.sold, atgLotLink.status),
        ),
      );
    return row?.total ?? "0";
  }
}
