import { cleanUp } from "./cleanup.js";
import type { TransferCheckPort } from "./port.js";
import { RequiredStepFailedError, StepRecorder } from "./recorder.js";
import { type Scenario, runScenarios } from "./scenarios.js";
import {
  type CheckSummary,
  type CleanupOutcome,
  type StartingBalances,
  type StepOutcome,
  buildSummary,
  createRedactor,
} from "./summary.js";

export interface RunCheckOptions {
  readonly port: TransferCheckPort;
  readonly runId: string;
  readonly stripeApiVersion: string;
  readonly now?: () => Date;
  readonly scenarios?: readonly Scenario[];
  /** Exact secret values to keep out of the output. */
  readonly secrets?: readonly string[];
  readonly capabilityTimeoutMs?: number;
  readonly capabilityPollMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Transfers need the account's capability to be active; a test account gets it within seconds. */
async function waitForTransfersCapability(
  port: TransferCheckPort,
  accountId: string,
  timeoutMs: number,
  pollMs: number,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  let status = "unknown";
  for (let waited = 0; ; waited += pollMs) {
    status = await port.transfersCapability(accountId);
    if (status === "active") return;
    if (waited + pollMs > timeoutMs) break;
    await sleep(pollMs);
  }
  throw new Error(`The connected account's transfers capability is "${status}", not active.`);
}

async function readStartingBalances(
  port: TransferCheckPort,
  accountId: string,
): Promise<StartingBalances | undefined> {
  try {
    return { platform: await port.balance(), connected: await port.balance(accountId) };
  } catch {
    return undefined;
  }
}

/** Runs every scenario and returns the summary. A fatal error is recorded in it, not thrown. */
export async function runCheck(options: RunCheckOptions): Promise<CheckSummary> {
  const { port, runId, stripeApiVersion, scenarios } = options;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? defaultSleep;
  const redact = createRedactor(options.secrets);
  const startedAt = now();
  let mode: "test" | "unverified" = "unverified";
  let steps: readonly StepOutcome[] = [];
  let cleanup: readonly CleanupOutcome[] = [];
  let startingBalances: StartingBalances | undefined;
  let fatal: unknown;
  let accountId: string | undefined;
  const transfers: string[] = [];

  try {
    mode = await port.assertTestMode();
    accountId = (await port.createConnectedAccount(`${runId}:account`)).id;
    await waitForTransfersCapability(
      port,
      accountId,
      options.capabilityTimeoutMs ?? 60_000,
      options.capabilityPollMs ?? 2_000,
      sleep,
    );
    startingBalances = await readStartingBalances(port, accountId);
    const recorder = new StepRecorder(port, runId, accountId, redact);
    try {
      await runScenarios({ port, recorder, transfers }, scenarios);
    } finally {
      steps = recorder.steps;
    }
    const failedControl = steps.find((s) => s.control && !s.ok);
    if (failedControl?.error) {
      throw new RequiredStepFailedError(failedControl.id, failedControl.error);
    }
  } catch (error) {
    fatal = error;
  }
  if (accountId) cleanup = await cleanUp(port, runId, accountId, transfers, redact);

  return buildSummary({
    runId,
    mode,
    stripeApiVersion,
    startedAt,
    finishedAt: now(),
    startingBalances,
    steps,
    cleanup,
    fatal,
    redact,
  });
}
