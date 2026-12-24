import type { Database } from "@auction/db";
import { closingSoonEmailLot } from "@auction/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import type { IClosingSoonEmailLotRepository } from "../interfaces/closing-soon-email-lot.repository.js";

export class DrizzleClosingSoonEmailLotRepository implements IClosingSoonEmailLotRepository {
  constructor(private readonly db: Database) {}

  async coveredLotIds(userId: string, lotIds: readonly string[]): Promise<Set<string>> {
    if (lotIds.length === 0) return new Set();
    const rows = await this.db
      .select({ lotId: closingSoonEmailLot.lotId })
      .from(closingSoonEmailLot)
      .where(
        and(
          eq(closingSoonEmailLot.userId, userId),
          inArray(closingSoonEmailLot.lotId, [...lotIds]),
        ),
      );
    return new Set(rows.map((r) => r.lotId));
  }

  async markCovered(userId: string, lotIds: readonly string[], emailKey: string): Promise<void> {
    if (lotIds.length === 0) return;
    await this.db
      .insert(closingSoonEmailLot)
      .values(lotIds.map((lotId) => ({ userId, lotId, emailKey })))
      .onConflictDoNothing();
  }
}
