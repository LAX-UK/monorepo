import type { Database } from "@auction/db";
import {
  bidIdentityDirectory,
  bidUserProfile,
  legalEntity,
  legalEntityMember,
  saleRegistration,
} from "@auction/db/schema";
import { moneyEq } from "@auction/validators";
import { and, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { writeBidUserProfile } from "../bid-user-profile-sync.js";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import {
  type ISalePaddleAllocator,
  SalePaddleTakenError,
} from "../interfaces/sale-paddle-allocator.js";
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
import { createSalePaddleAllocator } from "./drizzle-sale-paddle.ledger.js";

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
  constructor(
    private readonly db: Database,
    private readonly paddles: ISalePaddleAllocator<DbTransaction> = createSalePaddleAllocator(),
  ) {}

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
        // Allocation locks the sale and then writes registration rows. Taking the sale lock
        // before this transaction's row lock keeps one lock order for every paddle writer.
        if (input.assignPaddle) await this.paddles.lockSale(tx, input.saleId);
        const [existing] = await tx
          .select({
            status: saleRegistration.status,
            paddleNumber: saleRegistration.paddleNumber,
            bidLimit: saleRegistration.bidLimit,
            origin: saleRegistration.origin,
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

        // A registration made for a bidder who never asked for one has no limit to protect: the
        // desk sets it on arrival. Every other existing registration keeps the limit it has.
        const setsLimitAtDesk =
          existing?.origin === "automatic" && existing.bidLimit == null && input.bidLimit != null;
        if (existing) {
          if (!isCheckInEligible(existing.status)) {
            throw new RegistrationNotCheckInEligibleError(existing.status);
          }
          if (
            input.bidLimit !== undefined &&
            !setsLimitAtDesk &&
            !sameBidLimit(input.bidLimit ?? null, existing.bidLimit)
          ) {
            throw new CheckInBidLimitLockedError();
          }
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
            origin: "desk",
            paddleNumber: existing?.paddleNumber ?? null,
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
              checkedInAt: now,
              ...(setsLimitAtDesk ? { bidLimit: input.bidLimit ?? null } : {}),
            },
          })
          .returning({ id: saleRegistration.id, bidLimit: saleRegistration.bidLimit });
        if (!row) {
          // The conflict row was decided (rejected or withdrawn) after the read above.
          throw new RegistrationNotCheckInEligibleError("declined");
        }

        // The allocator keeps a number the registration holds, takes the requested one, or picks
        // the bidder's last number or the lowest free one. It never sets `checked_in_at`: this
        // method did, in the upsert above.
        let paddleNumber = existing?.paddleNumber ?? null;
        if (input.assignPaddle) {
          const allocation = await this.paddles.allocate(tx, {
            saleId: input.saleId,
            registrationId: row.id,
            requested: input.requestedPaddleNumber,
          });
          paddleNumber = allocation.paddleNumber;
        } else if (paddleNumber != null) {
          await writeBidUserProfile(tx, input.userId, { preferredPaddleNumber: paddleNumber });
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
          previousPaddleNumber: existing?.paddleNumber ?? null,
          limitSetAtDesk:
            setsLimitAtDesk && row.bidLimit != null
              ? { previousLimit: existing?.bidLimit ?? null, limit: row.bidLimit }
              : null,
        };
        // Recorded in this transaction: if it fails, the registration is not approved either.
        if (onWritten) await onWritten(tx, result);
        return result;
      });
    } catch (e) {
      if (e instanceof SalePaddleTakenError) throw new PaddleTakenError();
      throw e;
    }
  }
}
