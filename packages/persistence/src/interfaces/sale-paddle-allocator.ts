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
  /**
   * With no `requested` number, give a registration that already holds a number a different one:
   * the lowest never held in the sale. The number it gives up, and any it gave up before, are not
   * picked again.
   */
  replaceCurrent?: boolean;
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

/** The registration to give a paddle to does not exist, or belongs to another sale. */
export class SalePaddleRegistrationNotFoundError extends Error {
  readonly code = "registration_not_found" as const;
  constructor() {
    super("Registration not found");
    this.name = "SalePaddleRegistrationNotFoundError";
  }
}

/** Every number in the paddle range has been used in this sale. */
export class SalePaddleExhaustedError extends Error {
  readonly code = "paddle_numbers_exhausted" as const;
  constructor() {
    super("Every paddle number in the range has been used in this sale");
    this.name = "SalePaddleExhaustedError";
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
  /** Takes the same lock only if it is free right now, and says whether it did. Never waits. */
  tryLockSale(saleId: string): Promise<boolean>;
  /** Runs `work` so that a failure undoes only what `work` wrote (a savepoint). */
  attempt<T>(work: (ledger: ISalePaddleLedger) => Promise<T>): Promise<T>;
  readRegistration(registrationId: string): Promise<PaddleRegistrationState | null>;
  /**
   * True when no other registration holds the number now or has ever held it in this sale.
   * `countOwnAsHeld` also refuses a number the registration itself held and gave up.
   */
  isAvailable(
    saleId: string,
    paddleNumber: number,
    registrationId: string,
    countOwnAsHeld?: boolean,
  ): Promise<boolean>;
  /**
   * The lowest number from `minimum` to `maximum` that no other registration holds or has ever
   * held, or null when every number in the range is used. Work grows with the numbers the sale
   * holds, not with how large they are. `countOwnAsHeld` also treats the registration's own
   * numbers, current and released, as held, so a replacement is always a number it never had.
   */
  lowestAvailable(
    saleId: string,
    minimum: number,
    maximum: number,
    registrationId: string,
    countOwnAsHeld?: boolean,
  ): Promise<number | null>;
  /** Records the number as held by the registration, or takes back its own released one. */
  hold(saleId: string, paddleNumber: number, registrationId: string): Promise<void>;
  /** Releases every number the registration still holds in the ledger, whatever it is. */
  releaseRegistration(registrationId: string, reason: PaddleReleaseReason): Promise<void>;
  /**
   * Brings the ledger in line with the registrations of the sale. The previous release changes
   * registration paddles without writing the ledger, so a registration may hold a number the
   * ledger lacks, or the ledger may hold one the registration has moved on from. Numbers a
   * registration holds are recorded as held, and ledger rows it no longer holds are released.
   */
  reconcile(saleId: string): Promise<void>;
  setRegistrationPaddle(registrationId: string, paddleNumber: number | null): Promise<void>;
  rememberPreferred(userId: string, paddleNumber: number): Promise<void>;
  /** True for a unique violation or a lost race that a fresh pick can get past. */
  isConflict(error: unknown): boolean;
}

/** The one place paddle numbers are chosen. Callers pass their own transaction. */
export interface ISalePaddleAllocator<Tx> {
  /** Gives the registration a paddle, or confirms the one it holds. Never touches `checked_in_at`. */
  allocate(tx: Tx, input: SalePaddleAllocationInput): Promise<SalePaddleAllocation>;
  /**
   * Takes the number off the registration. The ledger keeps it, so it is never given out again.
   * No production code calls it. It stays because the allocator's unit and integration tests use
   * it to set up a registration whose number was released, which is how they pin the rule the
   * backfill also relies on: a number held earlier is never given to anyone else in the sale.
   */
  clear(tx: Tx, registrationId: string): Promise<void>;
  /** Takes the sale lock early, so a caller that locks rows first can keep one lock order. */
  lockSale(tx: Tx, saleId: string): Promise<void>;
  /** Takes the sale lock only if it is free right now (for work that must not wait). */
  tryLockSale(tx: Tx, saleId: string): Promise<boolean>;
}
