/** The bidder a paddle is for, and the sale to give it in (named directly, or by one of its lots). */
export type EnsureSalePaddleInput = {
  userId: string;
  buyerLegalEntityId: string;
  saleId?: string | null;
  lotId?: string | null;
};

/**
 * Gives a bidder their paddle for a sale when they commit to bidding: placing a bid or a maximum,
 * booking an absentee bid, requesting a telephone line.
 *
 * `ensure` never throws and never holds the caller for long: a paddle is a label on the bid
 * history, so failing to give one must never refuse or delay a bid.
 */
export interface ISalePaddleEnsurer {
  ensure(input: EnsureSalePaddleInput): Promise<void>;
}

/** The source that may fail or take long. Wrapped by {@link BestEffortSalePaddleEnsurer}. */
export interface ISalePaddleAssigner {
  assign(input: EnsureSalePaddleInput): Promise<void>;
}

export type EnsureSalePaddleFailure = {
  input: EnsureSalePaddleInput;
  reason: "error" | "timeout";
  error: unknown;
};

/** Where a failed attempt is recorded (metric, log, error tracker). Must not throw. */
export interface ISalePaddleFailureReporter {
  failed(failure: EnsureSalePaddleFailure): void;
}

/** Leaves a paddle un-given when an attempt takes longer than this; the bid goes ahead without it. */
export const SALE_PADDLE_ENSURE_DEADLINE_MS = 2_500;

export const NO_SALE_PADDLE_ENSURER: ISalePaddleEnsurer = { ensure: async () => {} };

/**
 * Runs the assigner within a deadline and records, instead of raising, anything that goes wrong.
 * An attempt that outlives the deadline is left to finish or fail on its own; its late outcome
 * is recorded too, so it never becomes an unhandled rejection.
 */
export class BestEffortSalePaddleEnsurer implements ISalePaddleEnsurer {
  constructor(
    private readonly assigner: ISalePaddleAssigner,
    private readonly reporter: ISalePaddleFailureReporter,
    private readonly deadlineMs: number = SALE_PADDLE_ENSURE_DEADLINE_MS,
  ) {}

  async ensure(input: EnsureSalePaddleInput): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const attempt = this.attempt(input, () => timedOut);
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        this.report({ input, reason: "timeout", error: new Error("sale paddle ensure timed out") });
        resolve();
      }, this.deadlineMs);
    });
    try {
      await Promise.race([attempt, deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async attempt(input: EnsureSalePaddleInput, timedOut: () => boolean): Promise<void> {
    try {
      await this.assigner.assign(input);
    } catch (error) {
      // After the deadline the timeout has been recorded: one failure, one record.
      if (!timedOut()) this.report({ input, reason: "error", error });
    }
  }

  private report(failure: EnsureSalePaddleFailure): void {
    try {
      this.reporter.failed(failure);
    } catch {
      // Recording a failure must not become one.
    }
  }
}
