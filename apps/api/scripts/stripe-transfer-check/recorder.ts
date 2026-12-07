import type { MoneyPosition, TransferCheckPort } from "./port.js";
import {
  type BalanceChange,
  type Redactor,
  type ShapedError,
  type StepKind,
  type StepOutcome,
  type StepValue,
  redactKeys,
  shapeError,
} from "./summary.js";

type Fields = Readonly<Record<string, StepValue>>;

interface Positions {
  readonly platform: MoneyPosition;
  readonly connected: MoneyPosition;
}

export interface StepMeta {
  readonly id: string;
  readonly scenario: string;
  readonly kind: StepKind;
  /** A probe that must succeed for the other answers to mean anything. */
  readonly control?: boolean;
  readonly description: string;
  readonly request: Fields;
}

/** A step the run cannot go on without failed: not an answer from Stripe, a broken run. */
export class RequiredStepFailedError extends Error {
  constructor(id: string, error: ShapedError) {
    super(`step ${id} failed: ${error.type} ${error.code ?? "-"}: ${error.message}`);
    this.name = "RequiredStepFailedError";
  }
}

/**
 * Runs one Stripe call per step and records what happened: the request, the response or the
 * error, and how the platform and connected balances moved. A refused probe is a result. A
 * failed setup step stops the run; a failed control probe is reported after the run (see
 * runCheck), so the other answers are still recorded.
 */
export class StepRecorder {
  readonly steps: StepOutcome[] = [];

  constructor(
    private readonly port: TransferCheckPort,
    readonly runId: string,
    readonly accountId: string,
    private readonly redact: Redactor = redactKeys,
  ) {}

  idempotencyKey(stepId: string): string {
    return `${this.runId}:${stepId}`;
  }

  async run<T>(
    meta: StepMeta,
    call: () => Promise<T>,
    describe: (result: T) => Fields,
  ): Promise<T | undefined> {
    const control = meta.control ?? false;
    const before = await this.positions();
    let outcome: Omit<StepOutcome, "balanceChange">;
    let result: T | undefined;
    try {
      result = await call();
      outcome = { ...meta, control, ok: true, response: describe(result) };
    } catch (error) {
      outcome = { ...meta, control, ok: false, error: shapeError(error, this.redact) };
    }
    const after = await this.positions();
    const balanceChange = before && after ? change(before, after) : undefined;
    this.steps.push(balanceChange ? { ...outcome, balanceChange } : outcome);
    if (!outcome.ok && meta.kind === "setup" && outcome.error) {
      throw new RequiredStepFailedError(meta.id, outcome.error);
    }
    return result;
  }

  /** A balance that cannot be read leaves that step without a balance change; it never stops it. */
  private async positions(): Promise<Positions | null> {
    try {
      return {
        platform: await this.port.balance(),
        connected: await this.port.balance(this.accountId),
      };
    } catch {
      return null;
    }
  }
}

function change(before: Positions, after: Positions): BalanceChange {
  return {
    platformAvailable: after.platform.available - before.platform.available,
    platformPending: after.platform.pending - before.platform.pending,
    connectedAvailable: after.connected.available - before.connected.available,
    connectedPending: after.connected.pending - before.connected.pending,
  };
}
