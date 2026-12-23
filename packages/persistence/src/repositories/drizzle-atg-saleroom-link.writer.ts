import type { Database } from "@auction/db";
import { atgAuctionLink } from "@auction/db/schema";
import type { IAtgSaleroomLinkWriter } from "../interfaces/index.js";

export class DrizzleAtgSaleroomLinkWriter implements IAtgSaleroomLinkWriter {
  constructor(private readonly db: Database) {}

  async saveSaleroomUrl(saleId: string, url: string | null, at: Date): Promise<void> {
    await this.db
      .insert(atgAuctionLink)
      .values({ saleId, saleroomUrl: url })
      .onConflictDoUpdate({
        target: atgAuctionLink.saleId,
        set: { saleroomUrl: url, updatedAt: at },
      });
  }
}
