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

/** The work that may fail, wait or take long. Run by {@link PostCommitSalePaddleEnsurer}. */
export interface ISalePaddleAssigner {
  assign(input: EnsureSalePaddleInput): Promise<void>;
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
  ) {}

  ensure(input: EnsureSalePaddleInput): void {
    try {
      const key = keyOf(input);
      if (this.inFlight.has(key)) return;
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
      await this.assigner.assign(input);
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
