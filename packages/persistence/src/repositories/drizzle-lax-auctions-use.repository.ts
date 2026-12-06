import type { Database } from "@auction/db";
import { laxAuctionsUse } from "@auction/db/schema";
import { type LaxAuctionsUse, mergeLaxAuctionsUse } from "@auction/domain";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import type {
  ILaxAuctionsUseRepository,
  LaxAuctionsMerge,
} from "../interfaces/lax-auctions-use.repository.js";

/**
 * Each write is one statement, so concurrent calls for one person are serialised by the row lock
 * and the result does not depend on their order. The SQL mirrors `recordLaxAuctionsSignIn` and
 * `recordLaxAuctionsJoined` in `@auction/domain`; a parity test keeps the two in step. `least` and
 * `greatest` ignore NULL, which is what lets a joined-only row take its first sign-in.
 */
export class DrizzleLaxAuctionsUseRepository implements ILaxAuctionsUseRepository {
  /** Works on a connection or inside the caller's transaction (a nested call becomes a savepoint). */
  constructor(private readonly db: Database | DbTransaction) {}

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

  async foldMerged(merge: LaxAuctionsMerge): Promise<void> {
    const { survivingSubjectId, retiredSubjectId } = merge;
    await this.db.transaction(async (tx) => {
      // Both rows are locked in subject order, so two merges touching the same people cannot
      // deadlock, and a sign-in for the surviving account waits for the fold instead of racing it.
      const rows = await tx
        .select()
        .from(laxAuctionsUse)
        .where(inArray(laxAuctionsUse.subjectId, [survivingSubjectId, retiredSubjectId]))
        .orderBy(asc(laxAuctionsUse.subjectId))
        .for("update");
      const retiredRow = rows.find((row) => row.subjectId === retiredSubjectId);
      if (!retiredRow) return;
      const createdAt = await merge.resolveCreatedAt();
      if (createdAt) {
        const survivingRow = rows.find((row) => row.subjectId === survivingSubjectId);
        const merged = mergeLaxAuctionsUse(
          { use: survivingRow ?? null, accountCreatedAt: createdAt.surviving },
          { use: retiredRow, accountCreatedAt: createdAt.retired },
        );
        if (merged) {
          await tx
            .insert(laxAuctionsUse)
            .values({ subjectId: survivingSubjectId, ...merged })
            .onConflictDoUpdate({
              target: laxAuctionsUse.subjectId,
              set: {
                joinedAt: sql`excluded.joined_at`,
                firstSignedInAt: sql`least(${laxAuctionsUse.firstSignedInAt}, excluded.first_signed_in_at)`,
                lastSignedInAt: sql`greatest(${laxAuctionsUse.lastSignedInAt}, excluded.last_signed_in_at)`,
                updatedAt: sql`now()`,
              },
            });
        }
      }
      await tx.delete(laxAuctionsUse).where(eq(laxAuctionsUse.subjectId, retiredSubjectId));
    });
  }

  async deleteForSubject(subjectId: string): Promise<void> {
    await this.db.delete(laxAuctionsUse).where(eq(laxAuctionsUse.subjectId, subjectId));
  }
}
