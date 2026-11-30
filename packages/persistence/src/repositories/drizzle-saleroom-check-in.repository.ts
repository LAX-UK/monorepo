import type { Database } from "@auction/db";
import {
  bidIdentityDirectory,
  bidUserProfile,
  legalEntity,
  legalEntityMember,
  saleRegistration,
} from "@auction/db/schema";
import { PADDLE_NUMBER_MIN, moneyEq } from "@auction/validators";
import { and, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { writeBidUserProfile } from "../bid-user-profile-sync.js";
import type {
  CheckInCandidateRow,
  CheckInWithPaddleInput,
  CheckInWithPaddleResult,
  CheckInWrittenHook,
  ISaleroomCheckInRepository,
} from "../interfaces/saleroom-check-in.repository.js";
import {
  CheckInBidLimitLockedError,
  PaddleTakenError,
  RegistrationNotCheckInEligibleError,
} from "../interfaces/saleroom-check-in.repository.js";
import { containsPattern } from "../lib/like-pattern.js";
import { groupEligibleCheckInEntities } from "../lib/saleroom-check-in-entities.js";
import { isPaddleUniqueViolation } from "./drizzle-paddle.repository.js";

export {
  CheckInBidLimitLockedError,
  PaddleTakenError,
  RegistrationNotCheckInEligibleError,
} from "../interfaces/saleroom-check-in.repository.js";
export type {
  CheckInCandidateEntity,
  CheckInCandidateRow,
  CheckInWithPaddleInput,
  CheckInWithPaddleResult,
  ISaleroomCheckInRepository,
} from "../interfaces/saleroom-check-in.repository.js";

const CHECK_IN_ELIGIBLE_STATUSES = ["pending", "approved"] as const;

function isCheckInEligible(status: string): status is (typeof CHECK_IN_ELIGIBLE_STATUSES)[number] {
  return (CHECK_IN_ELIGIBLE_STATUSES as readonly string[]).includes(status);
}

/** Compares limits as money: "1000" and "1000.00" are the same limit; null means none. */
function sameBidLimit(requested: string | null, existing: string | null): boolean {
  if (requested == null || existing == null) return requested == null && existing == null;
  return moneyEq(requested, existing);
}

export class DrizzleSaleroomCheckInRepository implements ISaleroomCheckInRepository {
  constructor(private readonly db: Database) {}

  async searchCandidates(saleId: string, q: string, limit = 10): Promise<CheckInCandidateRow[]> {
    const needle = containsPattern(q.trim());
    const userRows = await this.db
      .select({
        id: bidIdentityDirectory.subjectId,
        name: bidIdentityDirectory.name,
        email: bidIdentityDirectory.email,
        emailVerified: bidIdentityDirectory.emailVerified,
        kycStatus: bidUserProfile.kycStatus,
        suspendedAt: bidUserProfile.suspendedAt,
      })
      .from(bidIdentityDirectory)
      .innerJoin(bidUserProfile, eq(bidUserProfile.userId, bidIdentityDirectory.subjectId))
      .where(
        or(ilike(bidIdentityDirectory.email, needle), ilike(bidIdentityDirectory.name, needle)),
      )
      .limit(limit);

    if (userRows.length === 0) return [];

    const userIds = userRows.map((u) => u.id);
    const membershipRows = await this.db
      .select({
        userId: legalEntityMember.userId,
        legalEntityId: legalEntityMember.legalEntityId,
        role: legalEntityMember.role,
        displayName: legalEntity.displayName,
        kind: legalEntity.kind,
        regStatus: saleRegistration.status,
        regPaddle: saleRegistration.paddleNumber,
        regBidLimit: saleRegistration.bidLimit,
        regCheckedInAt: saleRegistration.checkedInAt,
      })
      .from(legalEntityMember)
      .innerJoin(legalEntity, eq(legalEntity.id, legalEntityMember.legalEntityId))
      .leftJoin(
        saleRegistration,
        and(
          eq(saleRegistration.saleId, saleId),
          eq(saleRegistration.userId, legalEntityMember.userId),
          eq(saleRegistration.buyerLegalEntityId, legalEntityMember.legalEntityId),
        ),
      )
      .where(
        and(
          inArray(legalEntityMember.userId, userIds),
          isNull(legalEntityMember.removedAt),
          isNotNull(legalEntityMember.acceptedAt),
        ),
      );

    const entitiesByUser = groupEligibleCheckInEntities(membershipRows);

    const results: CheckInCandidateRow[] = [];
    for (const u of userRows) {
      const eligibleEntities = entitiesByUser.get(u.id);
      if (!eligibleEntities || eligibleEntities.length === 0) continue;
      results.push({
        userId: u.id,
        name: u.name,
        email: u.email,
        emailVerified: u.emailVerified,
        kycStatus: u.kycStatus,
        suspended: u.suspendedAt != null,
        eligibleEntities,
      });
    }

    return results;
  }

  async checkInWithPaddle(
    input: CheckInWithPaddleInput,
    onWritten?: CheckInWrittenHook,
  ): Promise<CheckInWithPaddleResult> {
    try {
      return await this.db.transaction(async (tx) => {
        const now = new Date();
        // Row locks cannot serialise two first check-ins (there is no row to lock yet), so take a
        // lock on the registration's key: the second one then reads the first's committed row, and
        // the audit trail records one creator and one repeat.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`sale_check_in:${input.saleId}:${input.userId}:${input.buyerLegalEntityId}`}))`,
        );
        const [existing] = await tx
          .select({
            status: saleRegistration.status,
            paddleNumber: saleRegistration.paddleNumber,
            bidLimit: saleRegistration.bidLimit,
          })
          .from(saleRegistration)
          .where(
            and(
              eq(saleRegistration.saleId, input.saleId),
              eq(saleRegistration.userId, input.userId),
              eq(saleRegistration.buyerLegalEntityId, input.buyerLegalEntityId),
            ),
          )
          .limit(1)
          .for("update");

        if (existing) {
          if (!isCheckInEligible(existing.status)) {
            throw new RegistrationNotCheckInEligibleError(existing.status);
          }
          if (
            input.bidLimit !== undefined &&
            !sameBidLimit(input.bidLimit ?? null, existing.bidLimit)
          ) {
            throw new CheckInBidLimitLockedError();
          }
        }

        // Prefer explicit paddle when assigning; otherwise keep existing on re-check-in.
        let paddleNumber: number | null;
        if (input.assignPaddle) {
          paddleNumber = input.requestedPaddleNumber ?? existing?.paddleNumber ?? null;
          if (paddleNumber == null) {
            paddleNumber = await this.nextPaddleNumber(tx, input.saleId);
          }
        } else {
          paddleNumber = existing?.paddleNumber ?? null;
        }

        // Upsert on the natural key so concurrent/double-submitted first check-ins
        // resolve to a single approved row instead of a raw unique-violation 500.
        const [row] = await tx
          .insert(saleRegistration)
          .values({
            saleId: input.saleId,
            userId: input.userId,
            buyerLegalEntityId: input.buyerLegalEntityId,
            status: "approved",
            bidLimit: input.bidLimit ?? null,
            laxNotes: input.laxNotes ?? "[staff_check_in]",
            decidedAt: now,
            decidedByUserId: input.decidedByUserId,
            requestedAt: now,
            paddleNumber,
            checkedInAt: now,
          })
          .onConflictDoUpdate({
            target: [
              saleRegistration.saleId,
              saleRegistration.userId,
              saleRegistration.buyerLegalEntityId,
            ],
            // Only a concurrently created pending or approved row is updated; a decision
            // (rejected, withdrawn) is never overwritten, and the bid limit is never in the set.
            setWhere: inArray(saleRegistration.status, [...CHECK_IN_ELIGIBLE_STATUSES]),
            set: {
              status: "approved",
              ...(input.laxNotes !== undefined ? { laxNotes: input.laxNotes } : {}),
              // Who approved a registration, and when, belongs to the decision. Only a pending
              // registration is decided by this check-in; an approved one keeps its decider.
              decidedAt: sql`case when ${saleRegistration.status} = 'pending' then excluded.decided_at else ${saleRegistration.decidedAt} end`,
              decidedByUserId: sql`case when ${saleRegistration.status} = 'pending' then excluded.decided_by_user_id else ${saleRegistration.decidedByUserId} end`,
              paddleNumber,
              checkedInAt: now,
            },
          })
          .returning({ id: saleRegistration.id, bidLimit: saleRegistration.bidLimit });
        if (!row) {
          // The conflict row was decided (rejected or withdrawn) after the read above.
          throw new RegistrationNotCheckInEligibleError("declined");
        }

        if (paddleNumber != null) {
          await writeBidUserProfile(tx, input.userId, {
            preferredPaddleNumber: paddleNumber,
          });
        }

        const result: CheckInWithPaddleResult = {
          registrationId: row.id,
          paddleNumber,
          checkedInAt: now,
          previousStatus:
            existing?.status === "pending" || existing?.status === "approved"
              ? existing.status
              : null,
          bidLimit: row.bidLimit,
        };
        // Recorded in this transaction: if it fails, the registration is not approved either.
        if (onWritten) await onWritten(tx, result);
        return result;
      });
    } catch (e) {
      if (isPaddleUniqueViolation(e)) throw new PaddleTakenError();
      throw e;
    }
  }

  private async nextPaddleNumber(tx: Pick<Database, "select">, saleId: string): Promise<number> {
    const rows = await tx
      .select({ paddleNumber: saleRegistration.paddleNumber })
      .from(saleRegistration)
      .where(and(eq(saleRegistration.saleId, saleId), isNotNull(saleRegistration.paddleNumber)));
    let max = PADDLE_NUMBER_MIN - 1;
    for (const r of rows) {
      if (r.paddleNumber != null && r.paddleNumber > max) max = r.paddleNumber;
    }
    return Math.max(max + 1, PADDLE_NUMBER_MIN);
  }
}
