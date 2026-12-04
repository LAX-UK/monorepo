import type { LegalEntityKind, LegalEntityMemberRole } from "@auction/types";
import type { DomainEventConnection } from "../lib/domain-event.types.js";

export type CheckInCandidateEntity = {
  id: string;
  displayName: string;
  role: LegalEntityMemberRole;
  kind: LegalEntityKind;
  existingRegistration: {
    status: string;
    paddleNumber: number | null;
    bidLimit: string | null;
    checkedInAt: Date | null;
  } | null;
};

export type CheckInCandidateRow = {
  userId: string;
  name: string | null;
  email: string;
  emailVerified: boolean;
  kycStatus: string;
  suspended: boolean;
  eligibleEntities: CheckInCandidateEntity[];
};

export type CheckInWithPaddleInput = {
  saleId: string;
  userId: string;
  buyerLegalEntityId: string;
  decidedByUserId: string;
  /** When false, mark present without assigning a paddle (hybrid website-first). */
  assignPaddle: boolean;
  /** Sets the limit of a registration created by this check-in, or of an automatic registration
   * that has none. Any other existing registration keeps its limit; a different value is refused
   * with {@link CheckInBidLimitLockedError}. */
  bidLimit?: string | null;
  /** Omit to preserve existing notes on re-check-in. */
  laxNotes?: string | null;
  /** Explicit paddle from staff; null = keep existing or auto-assign next free when assignPaddle. */
  requestedPaddleNumber: number | null;
};

export type CheckInWithPaddleResult = {
  registrationId: string;
  paddleNumber: number | null;
  checkedInAt: Date;
  /** Status before this check-in; null when check-in created the registration. */
  previousStatus: "pending" | "approved" | null;
  /** The limit now on the registration. */
  bidLimit: string | null;
  /** The paddle the registration held before this check-in; null when it held none. */
  previousPaddleNumber: number | null;
  /**
   * Set when this check-in put a limit on a registration the bidder never asked for (an automatic
   * one with no limit): the limit that was there, and the one the desk set. Null otherwise.
   */
  limitSetAtDesk: { previousLimit: string | null; limit: string } | null;
};

/** A previous decision a desk check-in must never undo: only a pending or approved registration can be checked in. */
export class RegistrationNotCheckInEligibleError extends Error {
  readonly code = "registration_not_check_in_eligible" as const;
  constructor(readonly status: string) {
    super(`A ${status} registration cannot be checked in`);
    this.name = "RegistrationNotCheckInEligibleError";
  }
}

/** A desk check-in tried to set a different bid limit on a registration that already exists. */
export class CheckInBidLimitLockedError extends Error {
  readonly code = "bid_limit_change_not_allowed" as const;
  constructor() {
    super("The bid limit of an existing registration is changed from the registrations screen");
    this.name = "CheckInBidLimitLockedError";
  }
}

/** Thrown by {@link DrizzleSaleroomCheckInRepository.checkInWithPaddle} when the requested
 * (or auto-assigned) paddle collides with another registration in the same sale. */
export class PaddleTakenError extends Error {
  readonly code = "paddle_taken" as const;
  constructor() {
    super("Paddle number is already assigned in this sale");
    this.name = "PaddleTakenError";
  }
}

/**
 * Runs inside the check-in transaction, after the registration is written. Whatever it records
 * (the decision event, the limit audit) commits or rolls back with the check-in, so a retry can
 * never find an approved registration whose decision was never recorded.
 */
export type CheckInWrittenHook = (
  tx: DomainEventConnection,
  result: CheckInWithPaddleResult,
) => Promise<void>;

export interface ISaleroomCheckInRepository {
  searchCandidates(saleId: string, q: string, limit?: number): Promise<CheckInCandidateRow[]>;
  /** Atomically check a bidder in: create an approved registration, or approve a pending one, and
   * assign a paddle in a single transaction. A rejected or withdrawn registration is refused with
   * {@link RegistrationNotCheckInEligibleError}; an existing registration's limit is never changed.
   * Rolls back entirely on paddle conflict, or when `onWritten` throws, so staff never get a
   * partial state. */
  checkInWithPaddle(
    input: CheckInWithPaddleInput,
    onWritten?: CheckInWrittenHook,
  ): Promise<CheckInWithPaddleResult>;
}
