import type { Database } from "@auction/db";
import { atgAuctionLink } from "@auction/db/schema";
import type { IAtgSaleLinkWriter } from "../interfaces/index.js";

export class DrizzleAtgSaleLinkWriter implements IAtgSaleLinkWriter {
  constructor(private readonly db: Database) {}

  async saveSaleLink(
    saleId: string,
    url: string | null,
    actorUserId: string,
    at: Date,
  ): Promise<void> {
    const values = { publicSaleUrl: url, settingsUpdatedAt: at, settingsUpdatedBy: actorUserId };
    await this.db
      .insert(atgAuctionLink)
      .values({ saleId, ...values })
      .onConflictDoUpdate({ target: atgAuctionLink.saleId, set: { ...values, updatedAt: at } });
  }
}
