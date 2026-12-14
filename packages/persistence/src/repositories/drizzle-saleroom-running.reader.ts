import type { Database } from "@auction/db";
import { saleroomSession } from "@auction/db/schema";
import { and, inArray } from "drizzle-orm";
import type { ISaleroomRunningReader } from "../interfaces/saleroom-running-reader.js";

export class DrizzleSaleroomRunningReader implements ISaleroomRunningReader {
  constructor(private readonly db: Database) {}

  async findRunningSaleIds(saleIds: readonly string[]): Promise<Set<string>> {
    if (saleIds.length === 0) return new Set();
    const rows = await this.db
      .select({ saleId: saleroomSession.saleId })
      .from(saleroomSession)
      .where(
        and(
          inArray(saleroomSession.saleId, [...saleIds]),
          inArray(saleroomSession.status, ["live", "paused"]),
        ),
      );
    return new Set(rows.map((row) => row.saleId));
  }
}
