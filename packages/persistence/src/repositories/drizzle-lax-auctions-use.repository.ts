import type { Database } from "@auction/db";
import { laxAuctionsUse } from "@auction/db/schema";
import type { LaxAuctionsUse } from "@auction/domain";
import { eq, sql } from "drizzle-orm";
import type { ILaxAuctionsUseRepository } from "../interfaces/lax-auctions-use.repository.js";

/**
 * Each write is one statement, so concurrent calls for one person are serialised by the row lock
 * and the result does not depend on their order. The SQL mirrors `recordLaxAuctionsSignIn` and
 * `recordLaxAuctionsJoined` in `@auction/domain`; a parity test keeps the two in step. `least` and
 * `greatest` ignore NULL, which is what lets a joined-only row take its first sign-in.
 */
export class DrizzleLaxAuctionsUseRepository implements ILaxAuctionsUseRepository {
  constructor(private readonly db: Database) {}

  async recordSignIn(subjectId: string, at: Date): Promise<void> {
    await this.db
      .insert(laxAuctionsUse)
      .values({ subjectId, firstSignedInAt: at, lastSignedInAt: at })
      .onConflictDoUpdate({
        target: laxAuctionsUse.subjectId,
        set: {
          firstSignedInAt: sql`least(${laxAuctionsUse.firstSignedInAt}, excluded.first_signed_in_at)`,
          lastSignedInAt: sql`greatest(${laxAuctionsUse.lastSignedInAt}, excluded.last_signed_in_at)`,
          updatedAt: sql`now()`,
        },
      });
  }

  async recordJoined(subjectId: string, joinedAt: Date): Promise<void> {
    await this.db
      .insert(laxAuctionsUse)
      .values({ subjectId, joinedAt })
      .onConflictDoUpdate({
        target: laxAuctionsUse.subjectId,
        set: {
          joinedAt: sql`coalesce(${laxAuctionsUse.joinedAt}, excluded.joined_at)`,
          updatedAt: sql`now()`,
        },
      });
  }

  async find(subjectId: string): Promise<LaxAuctionsUse | null> {
    const [row] = await this.db
      .select({
        joinedAt: laxAuctionsUse.joinedAt,
        firstSignedInAt: laxAuctionsUse.firstSignedInAt,
        lastSignedInAt: laxAuctionsUse.lastSignedInAt,
      })
      .from(laxAuctionsUse)
      .where(eq(laxAuctionsUse.subjectId, subjectId))
      .limit(1);
    return row ?? null;
  }
}
