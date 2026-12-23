import type { Database } from "@auction/db";
import {
  bidUserProfile,
  itemSubmission,
  kycVerification,
  legalEntity,
  payment,
} from "@auction/db/schema";
import { identityHeldSinceAfter } from "@auction/domain";
import type { KycVerification } from "@auction/types";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { incrementBidProfileKycRetryCount, writeBidUserProfile } from "../bid-user-profile-sync.js";
import type {
  CreateKycVerificationInput,
  IKycSessionRepository,
  UpdateKycVerificationPatch,
} from "../interfaces/kyc-session.repository.js";
import type { IKycRepository } from "../interfaces/kyc.repository.js";

function rowToKyc(row: typeof kycVerification.$inferSelect): KycVerification {
  return {
    id: row.id,
    userId: row.userId,
    provider: row.provider,
    providerSessionId: row.providerSessionId,
    providerAttemptId: row.providerAttemptId ?? null,
    status: row.status,
    verifiedFirstName: row.verifiedFirstName ?? null,
    verifiedLastName: row.verifiedLastName ?? null,
    verifiedDateOfBirth: row.verifiedDateOfBirth ? new Date(row.verifiedDateOfBirth) : null,
    verifiedIdNumberLast4: row.verifiedIdNumberLast4 ?? null,
    verifiedIdCountry: row.verifiedIdCountry ?? null,
    verifiedIdType: row.verifiedIdType ?? null,
    verifiedIdExpiry: row.verifiedIdExpiry ? new Date(row.verifiedIdExpiry) : null,
    verifiedGender: row.verifiedGender ?? null,
    verifiedNationality: row.verifiedNationality ?? null,
    verifiedCitizenship: row.verifiedCitizenship ?? null,
    verifiedPlaceOfBirth: row.verifiedPlaceOfBirth ?? null,
    verifiedYearOfBirth: row.verifiedYearOfBirth ?? null,
    verifiedIdNumber: row.verifiedIdNumber ?? null,
    verifiedDocState: row.verifiedDocState ?? null,
    verifiedIdValidFrom: row.verifiedIdValidFrom ? new Date(row.verifiedIdValidFrom) : null,
    decisionRiskScore: row.decisionRiskScore ?? null,
    decisionIpCountry: row.decisionIpCountry ?? null,
    createdAt: row.createdAt,
    decisionAt: row.decisionAt ?? null,
  };
}

export class DrizzleKycRepository implements IKycRepository, IKycSessionRepository {
  constructor(private readonly db: Database) {}

  private resolveConn(conn?: Database): Database {
    return conn ?? this.db;
  }

  async create(input: CreateKycVerificationInput): Promise<KycVerification> {
    const [row] = await this.db
      .insert(kycVerification)
      .values({
        userId: input.userId,
        provider: input.provider,
        providerSessionId: input.providerSessionId,
        status: input.status,
      })
      .returning();
    if (!row) throw new Error("kyc_create_failed");
    return rowToKyc(row);
  }

  async createWithCurrentSession(input: CreateKycVerificationInput): Promise<KycVerification> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(kycVerification)
        .values({
          userId: input.userId,
          provider: input.provider,
          providerSessionId: input.providerSessionId,
          status: input.status,
        })
        .returning();
      if (!row) throw new Error("kyc_create_failed");
      await writeBidUserProfile(tx, input.userId, {
        currentKycSessionId: input.providerSessionId,
      });
      return rowToKyc(row);
    });
  }

  async getUserKycWebhookState(
    userId: string,
    conn?: Database,
  ): Promise<{
    currentKycSessionId: string | null;
    kycRetryCount: number;
  } | null> {
    const db = this.resolveConn(conn);
    const rows = await db
      .select({
        currentKycSessionId: bidUserProfile.currentKycSessionId,
        kycRetryCount: bidUserProfile.kycRetryCount,
      })
      .from(bidUserProfile)
      .where(eq(bidUserProfile.userId, userId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      currentKycSessionId: row.currentKycSessionId ?? null,
      kycRetryCount: row.kycRetryCount ?? 0,
    };
  }

  async incrementUserKycRetryCount(userId: string, conn?: Database): Promise<void> {
    const db = this.resolveConn(conn);
    await incrementBidProfileKycRetryCount(db, userId);
  }

  async getUserKycState(
    userId: string,
    conn?: Database,
  ): Promise<{
    kycStatus: "unverified" | "pending" | "approved" | "rejected";
    kycVerifiedAt: Date | null;
    identityHeldSince: Date | null;
  } | null> {
    const db = this.resolveConn(conn);
    const rows = await db
      .select({
        kycStatus: bidUserProfile.kycStatus,
        kycVerifiedAt: bidUserProfile.kycVerifiedAt,
        identityHeldSince: bidUserProfile.identityHeldSince,
      })
      .from(bidUserProfile)
      .where(eq(bidUserProfile.userId, userId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      kycStatus: row.kycStatus,
      kycVerifiedAt: row.kycVerifiedAt ?? null,
      identityHeldSince: row.identityHeldSince ?? null,
    };
  }

  async findById(id: string, conn?: Database): Promise<KycVerification | null> {
    const db = this.resolveConn(conn);
    const rows = await db.select().from(kycVerification).where(eq(kycVerification.id, id)).limit(1);
    return rows[0] ? rowToKyc(rows[0]) : null;
  }

  async findByProviderSessionId(
    sessionId: string,
    conn?: Database,
  ): Promise<KycVerification | null> {
    const db = this.resolveConn(conn);
    const rows = await db
      .select()
      .from(kycVerification)
      .where(eq(kycVerification.providerSessionId, sessionId))
      .limit(1);
    return rows[0] ? rowToKyc(rows[0]) : null;
  }

  async findLatestByUserId(userId: string, conn?: Database): Promise<KycVerification | null> {
    const latest = await this.findLatestByUserIdWithPayload(userId, conn);
    return latest?.verification ?? null;
  }

  async findLatestByUserIdWithPayload(
    userId: string,
    conn?: Database,
  ): Promise<{
    verification: KycVerification;
    decisionPayload: Record<string, unknown> | null;
  } | null> {
    const db = this.resolveConn(conn);
    const rows = await db
      .select()
      .from(kycVerification)
      .where(eq(kycVerification.userId, userId))
      .orderBy(desc(kycVerification.createdAt))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      verification: rowToKyc(row),
      decisionPayload: row.decisionPayload ?? null,
    };
  }

  async getDecisionPayload(id: string, conn?: Database): Promise<Record<string, unknown> | null> {
    const db = this.resolveConn(conn);
    const rows = await db
      .select({ decisionPayload: kycVerification.decisionPayload })
      .from(kycVerification)
      .where(eq(kycVerification.id, id))
      .limit(1);
    return rows[0]?.decisionPayload ?? null;
  }

  async update(
    id: string,
    patch: UpdateKycVerificationPatch,
    conn?: Database,
  ): Promise<KycVerification> {
    const db = this.resolveConn(conn);
    const values: Record<string, unknown> = {};
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.providerAttemptId !== undefined) values.providerAttemptId = patch.providerAttemptId;
    if (patch.verifiedFirstName !== undefined) values.verifiedFirstName = patch.verifiedFirstName;
    if (patch.verifiedLastName !== undefined) values.verifiedLastName = patch.verifiedLastName;
    if (patch.verifiedDateOfBirth !== undefined) {
      values.verifiedDateOfBirth = patch.verifiedDateOfBirth
        ? patch.verifiedDateOfBirth.toISOString().slice(0, 10)
        : null;
    }
    if (patch.verifiedIdNumberLast4 !== undefined)
      values.verifiedIdNumberLast4 = patch.verifiedIdNumberLast4;
    if (patch.verifiedIdCountry !== undefined) values.verifiedIdCountry = patch.verifiedIdCountry;
    if (patch.verifiedIdType !== undefined) values.verifiedIdType = patch.verifiedIdType;
    if (patch.verifiedIdExpiry !== undefined) {
      values.verifiedIdExpiry = patch.verifiedIdExpiry
        ? patch.verifiedIdExpiry.toISOString().slice(0, 10)
        : null;
    }
    if (patch.verifiedGender !== undefined) values.verifiedGender = patch.verifiedGender;
    if (patch.verifiedNationality !== undefined)
      values.verifiedNationality = patch.verifiedNationality;
    if (patch.verifiedCitizenship !== undefined)
      values.verifiedCitizenship = patch.verifiedCitizenship;
    if (patch.verifiedPlaceOfBirth !== undefined)
      values.verifiedPlaceOfBirth = patch.verifiedPlaceOfBirth;
    if (patch.verifiedYearOfBirth !== undefined)
      values.verifiedYearOfBirth = patch.verifiedYearOfBirth;
    if (patch.verifiedIdNumber !== undefined) values.verifiedIdNumber = patch.verifiedIdNumber;
    if (patch.verifiedDocState !== undefined) values.verifiedDocState = patch.verifiedDocState;
    if (patch.verifiedIdValidFrom !== undefined) {
      values.verifiedIdValidFrom = patch.verifiedIdValidFrom
        ? patch.verifiedIdValidFrom.toISOString().slice(0, 10)
        : null;
    }
    if (patch.decisionRiskScore !== undefined) values.decisionRiskScore = patch.decisionRiskScore;
    if (patch.decisionIpCountry !== undefined) values.decisionIpCountry = patch.decisionIpCountry;
    if (patch.decisionPayload !== undefined) values.decisionPayload = patch.decisionPayload;
    if (patch.decisionAt !== undefined) values.decisionAt = patch.decisionAt;

    const [row] = await db
      .update(kycVerification)
      .set(values)
      .where(eq(kycVerification.id, id))
      .returning();
    if (!row) throw new Error("kyc_update_failed");
    return rowToKyc(row);
  }

  async getPendingExposure(
    userId: string,
    opts?: { excludeLotId?: string },
  ): Promise<{ total: number; currency: string }> {
    // Standing commitments count, not just current prices: for each lot the larger of the user's
    // own winning amount, their open proxy maximum and their scheduled absentee maximum. Taking
    // the largest per lot (not the sum) keeps one lot from being counted twice. A maximum that
    // has been outbid (not leading, and no higher than the price) is no longer a commitment.
    const excludeLot = opts?.excludeLotId ? sql`AND l.id <> ${opts.excludeLotId}::uuid` : sql``;
    const exposureRes = await this.db.execute(sql`
      SELECT coalesce(sum(per_lot.committed), 0)::text AS total
      FROM (
        SELECT c.lot_id, max(c.amount) AS committed
        FROM (
          SELECT b.lot_id, b.amount::numeric AS amount
          FROM bid b
          INNER JOIN lot l ON l.id = b.lot_id
          WHERE b.bidder_id = ${userId}
            AND b.is_winning = true
            AND l.status IN ('active', 'ended')
            ${excludeLot}
          UNION ALL
          SELECT b.lot_id, b.max_auto_bid_amount::numeric
          FROM bid b
          INNER JOIN lot l ON l.id = b.lot_id
          WHERE b.bidder_id = ${userId}
            AND b.max_auto_bid_amount IS NOT NULL
            AND l.status = 'active'
            AND (b.is_winning = true OR b.max_auto_bid_amount > l.current_price)
            ${excludeLot}
          UNION ALL
          SELECT ab.lot_id, ab.max_amount::numeric
          FROM absentee_bid ab
          INNER JOIN lot l ON l.id = ab.lot_id
          WHERE ab.user_id = ${userId}
            AND ab.status = 'scheduled'
            AND l.status IN ('scheduled', 'active')
            ${excludeLot}
        ) c
        GROUP BY c.lot_id
      ) per_lot
    `);
    const exposureRows = (
      Array.isArray(exposureRes) ? exposureRes : ((exposureRes as { rows?: unknown[] }).rows ?? [])
    ) as Array<{ total: string | null }>;
    const bidsRow = exposureRows[0];

    const [paymentsRow] = await this.db
      .select({
        total: sql<string | null>`coalesce(sum(${payment.amount}), 0)`,
      })
      .from(payment)
      .where(and(eq(payment.buyerId, userId), inArray(payment.status, ["pending", "authorized"])));

    const [submissionsRow] = await this.db
      .select({
        total: sql<string | null>`coalesce(sum(coalesce(${itemSubmission.askingPrice}, 0)), 0)`,
      })
      .from(itemSubmission)
      .innerJoin(legalEntity, eq(legalEntity.id, itemSubmission.legalEntityId))
      .where(
        and(
          eq(legalEntity.createdByUserId, userId),
          inArray(itemSubmission.status, ["submitted", "under_review"]),
        ),
      );

    const total =
      Number(bidsRow?.total ?? 0) +
      Number(paymentsRow?.total ?? 0) +
      Number(submissionsRow?.total ?? 0);
    return { total, currency: "GBP" }; // Platform is GBP-only; exposure sums are not filtered by currency.
  }

  async setUserKycStatus(
    userId: string,
    status: "unverified" | "pending" | "approved" | "rejected",
    verifiedAt: Date | null,
    conn?: Database,
  ): Promise<void> {
    const db = this.resolveConn(conn);
    const before = await this.getUserKycState(userId, conn);
    await writeBidUserProfile(db, userId, {
      kycStatus: status,
      kycVerifiedAt: verifiedAt,
      // When an approved identity stops being approved the hold starts; approval clears it.
      identityHeldSince: identityHeldSinceAfter({
        from: before?.kycStatus ?? "unverified",
        to: status,
        heldSince: before?.identityHeldSince ?? null,
        at: new Date(),
      }),
      ...(status === "approved" ? { kycRetryCount: 0 } : {}),
    });
  }
}
