import { cleanUp } from "./cleanup.js";
import type { TransferCheckPort } from "./port.js";
import { StepRecorder } from "./recorder.js";
import { type Scenario, runScenarios } from "./scenarios.js";
import {
  type CheckSummary,
  type CleanupOutcome,
  type StepOutcome,
  buildSummary,
} from "./summary.js";

export interface RunCheckOptions {
  readonly port: TransferCheckPort;
  readonly runId: string;
  readonly stripeApiVersion: string;
  readonly now?: () => Date;
  readonly scenarios?: readonly Scenario[];
}

/** Runs every scenario and returns the summary. A fatal error is recorded in it, not thrown. */
export async function runCheck(options: RunCheckOptions): Promise<CheckSummary> {
  const { port, runId, stripeApiVersion, scenarios } = options;
  const now = options.now ?? (() => new Date());
  const startedAt = now();
  let steps: readonly StepOutcome[] = [];
  let cleanup: readonly CleanupOutcome[] = [];
  let fatal: unknown;
  let accountId: string | undefined;
  const transfers: string[] = [];

  try {
    await port.assertTestMode();
    accountId = (await port.createConnectedAccount(`${runId}:account`)).id;
    const recorder = new StepRecorder(port, runId, accountId);
    try {
      await runScenarios({ port, recorder, transfers }, scenarios);
    } finally {
      steps = recorder.steps;
    }
  } catch (error) {
    fatal = error;
  }
  if (accountId) cleanup = await cleanUp(port, runId, accountId, transfers);

  return buildSummary({
    runId,
    stripeApiVersion,
    startedAt,
    finishedAt: now(),
    steps,
    cleanup,
    fatal,
  });
}
