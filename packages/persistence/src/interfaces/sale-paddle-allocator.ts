/** How a paddle number was given up. The ledger keeps the number either way. */
export type PaddleReleaseReason = "changed" | "cleared";

export type SalePaddleAllocationOutcome = "kept" | "assigned" | "changed";

export type SalePaddleAllocation = {
  paddleNumber: number;
  /** kept: the registration already held it; assigned: it held none; changed: it swapped numbers. */
  outcome: SalePaddleAllocationOutcome;
};

export type SalePaddleAllocationInput = {
  saleId: string;
  registrationId: string;
  /** A number chosen by staff. Without one the registration keeps its number, or gets a new one. */
  requested?: number | null;
};

/** What the allocator needs to know about the registration, read under the sale lock. */
export type PaddleRegistrationState = {
  saleId: string;
  userId: string;
  paddleNumber: number | null;
  /** The bidder's last number, from their profile. */
  preferredPaddleNumber: number | null;
};

/** The chosen number is held by someone else in this sale, now or at any earlier time. */
export class SalePaddleTakenError extends Error {
  readonly code = "paddle_taken" as const;
  constructor() {
    super("Paddle number is already assigned in this sale");
    this.name = "SalePaddleTakenError";
  }
}

/** A write lost a race: the number was taken between the pick and the write. Retried by the allocator. */
export class SalePaddleConflictError extends Error {
  constructor() {
    super("Paddle number was taken while it was being assigned");
    this.name = "SalePaddleConflictError";
  }
}

/**
 * The storage the allocator works through, bound to one transaction. Narrow on purpose: the
 * allocator holds the rules, the ledger only reads and writes.
 */
export interface ISalePaddleLedger {
  /** Serialises allocation within one sale until the transaction ends. */
  lockSale(saleId: string): Promise<void>;
  /** Runs `work` so that a failure undoes only what `work` wrote (a savepoint). */
  attempt<T>(work: (ledger: ISalePaddleLedger) => Promise<T>): Promise<T>;
  readRegistration(registrationId: string): Promise<PaddleRegistrationState | null>;
  /** True when no other registration holds the number now or has ever held it in this sale. */
  isAvailable(saleId: string, paddleNumber: number, registrationId: string): Promise<boolean>;
  /** The lowest number at or above `minimum` that no other registration holds or has ever held. */
  lowestAvailable(saleId: string, minimum: number, registrationId: string): Promise<number>;
  /** Records the number as held by the registration, or takes back its own released one. */
  hold(saleId: string, paddleNumber: number, registrationId: string): Promise<void>;
  release(saleId: string, paddleNumber: number, reason: PaddleReleaseReason): Promise<void>;
  setRegistrationPaddle(registrationId: string, paddleNumber: number | null): Promise<void>;
  rememberPreferred(userId: string, paddleNumber: number): Promise<void>;
  /** True for a unique violation or a lost race that a fresh pick can get past. */
  isConflict(error: unknown): boolean;
}

/** The one place paddle numbers are chosen. Callers pass their own transaction. */
export interface ISalePaddleAllocator<Tx> {
  /** Gives the registration a paddle, or confirms the one it holds. Never touches `checked_in_at`. */
  allocate(tx: Tx, input: SalePaddleAllocationInput): Promise<SalePaddleAllocation>;
  /** Takes the number off the registration. The ledger keeps it, so it is never given out again. */
  clear(tx: Tx, registrationId: string): Promise<void>;
  /** Takes the sale lock early, so a caller that locks rows first can keep one lock order. */
  lockSale(tx: Tx, saleId: string): Promise<void>;
}
