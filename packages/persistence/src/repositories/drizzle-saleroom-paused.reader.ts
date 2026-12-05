import type { Database } from "@auction/db";
import { saleroomSession } from "@auction/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import type { ISaleroomPausedReader } from "../interfaces/saleroom-paused-reader.js";

export class DrizzleSaleroomPausedReader implements ISaleroomPausedReader {
  constructor(private readonly db: Database) {}

  async findPausedSaleIds(saleIds: string[]): Promise<Set<string>> {
    if (saleIds.length === 0) return new Set();
    const rows = await this.db
      .select({ saleId: saleroomSession.saleId })
      .from(saleroomSession)
      .where(and(inArray(saleroomSession.saleId, saleIds), eq(saleroomSession.status, "paused")));
    return new Set(rows.map((row) => row.saleId));
  }
}
