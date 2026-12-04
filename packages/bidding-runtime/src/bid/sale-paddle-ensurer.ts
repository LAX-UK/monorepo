/** The bidder a paddle is for, and the sale to give it in (named directly, or by one of its lots). */
export type EnsureSalePaddleInput = {
  userId: string;
  buyerLegalEntityId: string;
  saleId?: string | null;
  lotId?: string | null;
};

/**
 * Gives a bidder their paddle for a sale once they have committed to bidding: a bid or a maximum
 * that has been saved, an absentee booking, a telephone request.
 *
 * `ensure` only schedules the work and returns at once. It adds no awaited time to the bid, never
 * throws, and drops the request when the process is already busy with paddles: a paddle is a label
 * on the bid history, so it must never delay, refuse or queue up behind a bid. The bidder's next
 * commitment, or the backfill, gives the paddle a dropped or skipped attempt did not.
 */
export interface ISalePaddleEnsurer {
  ensure(input: EnsureSalePaddleInput): void;
}

/** What an attempt learned: the bidder holds a paddle in this sale, so no later bid needs to ask. */
export type SalePaddleHeld = { saleId: string };

/** The work that may fail, wait or take long. Run by {@link PostCommitSalePaddleEnsurer}. */
export interface ISalePaddleAssigner {
  assign(input: EnsureSalePaddleInput): Promise<SalePaddleHeld | undefined>;
}

export type EnsureSalePaddleFailure = {
  input: EnsureSalePaddleInput;
  error: unknown;
};

/** Where an attempt that failed, or was dropped for being one too many, is recorded. Must not throw. */
export interface ISalePaddleFailureReporter {
  failed(failure: EnsureSalePaddleFailure): void;
  dropped(input: EnsureSalePaddleInput): void;
}

/** At most this many paddle attempts run at once in one process, so they cannot crowd out the bids. */
export const SALE_PADDLE_MAX_CONCURRENT = 2;

export const NO_SALE_PADDLE_ENSURER: ISalePaddleEnsurer = { ensure: () => {} };

const keyOf = (input: EnsureSalePaddleInput): string =>
  `${input.userId}:${input.buyerLegalEntityId}:${input.saleId ?? `lot:${input.lotId ?? ""}`}`;

const saleKey = (input: EnsureSalePaddleInput, saleId: string): string =>
  `${input.userId}:${input.buyerLegalEntityId}:${saleId}`;

/** How long a bidder is remembered as holding a paddle. A paddle never moves to someone else, so long is safe. */
export const HELD_PADDLE_TTL_MS = 10 * 60_000;
export const HELD_PADDLE_CACHE_SIZE = 2_000;

/**
 * The bidders this process knows hold a paddle, so their later bids cost no read and no slot.
 * Bounded in size and age; forgetting one only means one more read.
 */
export class HeldPaddleCache {
  private readonly until = new Map<string, number>();

  constructor(
    private readonly ttlMs: number = HELD_PADDLE_TTL_MS,
    private readonly maxEntries: number = HELD_PADDLE_CACHE_SIZE,
    private readonly now: () => number = Date.now,
  ) {}

  has(key: string): boolean {
    const expiry = this.until.get(key);
    if (expiry === undefined) return false;
    if (expiry > this.now()) return true;
    this.until.delete(key);
    return false;
  }

  add(key: string): void {
    this.until.delete(key);
    this.until.set(key, this.now() + this.ttlMs);
    // Oldest first: a Map iterates in insertion order.
    while (this.until.size > this.maxEntries) {
      const oldest = this.until.keys().next().value;
      if (oldest === undefined) break;
      this.until.delete(oldest);
    }
  }
}

/**
 * Runs the assigner after the caller has moved on, a few at a time. A bidder already being given a
 * paddle is not given a second attempt; past the cap a request is dropped and counted. Nothing the
 * assigner or the reporter does can reach the caller or become an unhandled rejection.
 */
export class PostCommitSalePaddleEnsurer implements ISalePaddleEnsurer {
  private readonly inFlight = new Map<string, Promise<void>>();

  constructor(
    private readonly assigner: ISalePaddleAssigner,
    private readonly reporter: ISalePaddleFailureReporter,
    private readonly maxConcurrent: number = SALE_PADDLE_MAX_CONCURRENT,
    private readonly held: HeldPaddleCache = new HeldPaddleCache(),
  ) {}

  ensure(input: EnsureSalePaddleInput): void {
    try {
      const key = keyOf(input);
      if (this.held.has(key) || this.inFlight.has(key)) return;
      if (this.inFlight.size >= this.maxConcurrent) {
        this.report(() => this.reporter.dropped(input));
        return;
      }
      const attempt = this.run(input).finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, attempt);
    } catch (error) {
      this.report(() => this.reporter.failed({ input, error }));
    }
  }

  /** Waits for the attempts in flight, so a shutdown does not cut one off mid-write. */
  async drain(): Promise<void> {
    await Promise.allSettled([...this.inFlight.values()]);
  }

  private async run(input: EnsureSalePaddleInput): Promise<void> {
    try {
      // Let the caller finish its turn first: the assigner's synchronous part is not the bid's.
      await Promise.resolve();
      const held = await this.assigner.assign(input);
      if (held) {
        // Under the key the next bid will ask with, and under the sale, however the bid names it.
        this.held.add(keyOf(input));
        this.held.add(saleKey(input, held.saleId));
      }
    } catch (error) {
      this.report(() => this.reporter.failed({ input, error }));
    }
  }

  private report(record: () => void): void {
    try {
      record();
    } catch {
      // Recording a failure must not become one.
    }
  }
}
