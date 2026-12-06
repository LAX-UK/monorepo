import type { MoneyPosition, TransferCheckPort } from "./port.js";
import { type BalanceChange, type StepOutcome, type StepValue, shapeError } from "./summary.js";

type Fields = Readonly<Record<string, StepValue>>;

interface Positions {
  readonly platform: MoneyPosition;
  readonly connected: MoneyPosition;
}

/**
 * Runs one Stripe call per step and records what happened: the request, the response or the
 * error, and how the platform and connected balances moved. A rejected call is a result, not a
 * failure of the check.
 */
export class StepRecorder {
  readonly steps: StepOutcome[] = [];

  constructor(
    private readonly port: TransferCheckPort,
    readonly runId: string,
    readonly accountId: string,
  ) {}

  idempotencyKey(stepId: string): string {
    return `${this.runId}:${stepId}`;
  }

  async run<T>(
    meta: { id: string; scenario: string; description: string; request: Fields },
    call: () => Promise<T>,
    describe: (result: T) => Fields,
  ): Promise<T | undefined> {
    const before = await this.positions();
    let outcome: Omit<StepOutcome, "balanceChange">;
    let result: T | undefined;
    try {
      result = await call();
      outcome = { ...meta, ok: true, response: describe(result) };
    } catch (error) {
      outcome = { ...meta, ok: false, error: shapeError(error) };
    }
    const after = await this.positions();
    this.steps.push({ ...outcome, balanceChange: change(before, after) });
    return result;
  }

  private async positions(): Promise<Positions> {
    return {
      platform: await this.port.balance(),
      connected: await this.port.balance(this.accountId),
    };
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
