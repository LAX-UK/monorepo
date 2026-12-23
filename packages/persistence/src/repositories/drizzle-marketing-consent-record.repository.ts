import type { Database } from "@auction/db";
import { marketingConsentRecord } from "@auction/db/schema";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import type {
  IMarketingConsentRecordRepository,
  MarketingConsentAction,
  MarketingConsentActionKind,
  MarketingConsentRecord,
  MarketingConsentRevokedReason,
  NewMarketingConsentRecord,
} from "../interfaces/marketing-consent-record.repository.js";

type Row = typeof marketingConsentRecord.$inferSelect;

function toRecord(row: Row): MarketingConsentRecord {
  return {
    id: row.id,
    subjectId: row.subjectId,
    action: { kind: row.actionKind as MarketingConsentActionKind, id: row.actionId },
    consentVersion: row.consentVersion,
    consentChosenAt: row.consentChosenAt,
    marketingOffered: row.marketingOffered,
    fbp: row.fbp,
    fbc: row.fbc,
    capturedAt: row.capturedAt,
    revokedAt: row.revokedAt,
    revokedReason: row.revokedReason as MarketingConsentRevokedReason | null,
    usedAt: row.usedAt,
  };
}

const forAction = (action: MarketingConsentAction) =>
  and(
    eq(marketingConsentRecord.actionKind, action.kind),
    eq(marketingConsentRecord.actionId, action.id),
  );

/** Each write is one statement, so concurrent calls for one action serialise on the row lock. */
export class DrizzleMarketingConsentRecordRepository implements IMarketingConsentRecordRepository {
  /** Works on a connection or inside the caller's transaction. */
  constructor(private readonly db: Database | DbTransaction) {}

  async upsert(record: NewMarketingConsentRecord): Promise<MarketingConsentRecord> {
    const values = {
      subjectId: record.subjectId,
      consentVersion: record.consentVersion,
      consentChosenAt: record.consentChosenAt,
      marketingOffered: record.marketingOffered,
      fbp: record.fbp,
      fbc: record.fbc,
    };
    const [row] = await this.db
      .insert(marketingConsentRecord)
      .values({ ...values, actionKind: record.action.kind, actionId: record.action.id })
      .onConflictDoUpdate({
        target: [marketingConsentRecord.actionKind, marketingConsentRecord.actionId],
        set: {
          ...values,
          capturedAt: sql`now()`,
          revokedAt: null,
          revokedReason: null,
        },
        // A withdrawal stays in force unless the new choice was made after it.
        setWhere: sql`${marketingConsentRecord.revokedAt} is null
          or ${marketingConsentRecord.revokedReason} <> 'withdrawn'
          or excluded.consent_chosen_at > ${marketingConsentRecord.revokedAt}`,
      })
      .returning();
    if (row) return toRecord(row);
    // The conflict update did not apply: the action's record was withdrawn after this choice.
    const existing = await this.findByAction(record.action);
    if (!existing) throw new Error("marketing consent record upsert returned no row");
    return existing;
  }

  async findByAction(action: MarketingConsentAction): Promise<MarketingConsentRecord | null> {
    const [row] = await this.db
      .select()
      .from(marketingConsentRecord)
      .where(forAction(action))
      .limit(1);
    return row ? toRecord(row) : null;
  }

  async findByActionForUpdate(
    action: MarketingConsentAction,
  ): Promise<MarketingConsentRecord | null> {
    const [row] = await this.db
      .select()
      .from(marketingConsentRecord)
      .where(forAction(action))
      .limit(1)
      .for("update");
    return row ? toRecord(row) : null;
  }

  async revokeAllFor(
    subjectId: string,
    reason: MarketingConsentRevokedReason,
    chosenBefore: Date,
  ): Promise<number> {
    const open = and(
      eq(marketingConsentRecord.subjectId, subjectId),
      isNull(marketingConsentRecord.revokedAt),
      lt(marketingConsentRecord.consentChosenAt, chosenBefore),
    );
    return this.db.transaction(async (tx) => {
      // Lock the subject's records in id order before the UPDATE. The UPDATE takes row locks in
      // scan order, which could differ between two concurrent revokes (or a revoke and a capture)
      // and deadlock; a fixed order means they queue instead.
      await tx
        .select({ id: marketingConsentRecord.id })
        .from(marketingConsentRecord)
        .where(open)
        .orderBy(asc(marketingConsentRecord.id))
        .for("update");
      const revoked = await tx
        .update(marketingConsentRecord)
        .set({ revokedAt: chosenBefore, revokedReason: reason })
        .where(open)
        .returning({ id: marketingConsentRecord.id });
      return revoked.length;
    });
  }

  async revokeForAction(
    action: MarketingConsentAction,
    reason: MarketingConsentRevokedReason,
  ): Promise<boolean> {
    const revoked = await this.db
      .update(marketingConsentRecord)
      .set({ revokedAt: sql`now()`, revokedReason: reason })
      .where(and(forAction(action), isNull(marketingConsentRecord.revokedAt)))
      .returning({ id: marketingConsentRecord.id });
    return revoked.length > 0;
  }

  async markUsed(action: MarketingConsentAction): Promise<boolean> {
    const marked = await this.db
      .update(marketingConsentRecord)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          forAction(action),
          isNull(marketingConsentRecord.revokedAt),
          isNull(marketingConsentRecord.usedAt),
        ),
      )
      .returning({ id: marketingConsentRecord.id });
    return marked.length > 0;
  }
}
