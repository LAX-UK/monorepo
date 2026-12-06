import type { MoneyPosition } from "./port.js";

export interface ShapedError {
  readonly type: string;
  readonly code: string | null;
  readonly message: string;
  readonly param: string | null;
}

export interface BalanceChange {
  readonly platformAvailable: number;
  readonly platformPending: number;
  readonly connectedAvailable: number;
  readonly connectedPending: number;
}

export type StepValue = string | number | boolean | null;

/**
 * "setup" steps build what the probes need (charge, refund); one that fails stops the run.
 * "probe" steps ask Stripe a question, so a refusal is an answer, not a failure.
 */
export type StepKind = "setup" | "probe";

export interface StepOutcome {
  readonly id: string;
  readonly scenario: string;
  readonly kind: StepKind;
  /** A probe that must succeed for the other answers to mean anything. */
  readonly control: boolean;
  readonly description: string;
  readonly request: Readonly<Record<string, StepValue>>;
  readonly ok: boolean;
  readonly response?: Readonly<Record<string, StepValue>>;
  readonly error?: ShapedError;
  readonly balanceChange?: BalanceChange;
}

export interface CleanupOutcome {
  readonly action: string;
  readonly ok: boolean;
  readonly error?: ShapedError;
}

export interface StartingBalances {
  readonly platform: MoneyPosition;
  readonly connected: MoneyPosition;
}

export interface CheckSummary {
  readonly runId: string;
  /** "test" only after Stripe confirmed the key is in test mode. */
  readonly mode: "test" | "unverified";
  readonly stripeApiVersion: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly startingBalances?: StartingBalances;
  readonly totals: {
    readonly steps: number;
    readonly succeeded: number;
    readonly rejected: number;
  };
  readonly steps: readonly StepOutcome[];
  readonly cleanup: readonly CleanupOutcome[];
  readonly fatal?: ShapedError;
}

export type Redactor = (text: string) => string;

const PATTERNS = [
  /\b(?:sk|rk|pk)_(?:test|live)_[A-Za-z0-9*_]+/g,
  /\bwhsec_[A-Za-z0-9*_]+/g,
  /Bearer\s+\S+/gi,
];

/** Hides key-shaped text, and any exact secret value the run was given. */
export function createRedactor(secrets: readonly string[] = []): Redactor {
  const literals = secrets.filter((s) => s.length > 0);
  return (text) => {
    let result = text;
    for (const secret of literals) result = result.split(secret).join("[redacted]");
    for (const pattern of PATTERNS) result = result.replace(pattern, "[redacted]");
    return result;
  };
}

export const redactKeys: Redactor = createRedactor();

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function shapeError(error: unknown, redact: Redactor = redactKeys): ShapedError {
  if (typeof error === "object" && error !== null) {
    const e = error as Record<string, unknown>;
    return {
      type: stringOrNull(e.type) ?? stringOrNull(e.name) ?? "Error",
      code: stringOrNull(e.code),
      message: redact(stringOrNull(e.message) ?? "Unknown error"),
      param: stringOrNull(e.param),
    };
  }
  return { type: "Error", code: null, message: redact(String(error)), param: null };
}

export interface SummaryInput {
  readonly runId: string;
  readonly mode: "test" | "unverified";
  readonly stripeApiVersion: string;
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly startingBalances?: StartingBalances | undefined;
  readonly steps: readonly StepOutcome[];
  readonly cleanup: readonly CleanupOutcome[];
  readonly fatal?: unknown;
  readonly redact?: Redactor | undefined;
}

export function buildSummary(input: SummaryInput): CheckSummary {
  const succeeded = input.steps.filter((s) => s.ok).length;
  return {
    runId: input.runId,
    mode: input.mode,
    stripeApiVersion: input.stripeApiVersion,
    startedAt: input.startedAt.toISOString(),
    finishedAt: input.finishedAt.toISOString(),
    ...(input.startingBalances ? { startingBalances: input.startingBalances } : {}),
    totals: {
      steps: input.steps.length,
      succeeded,
      rejected: input.steps.length - succeeded,
    },
    steps: input.steps,
    cleanup: input.cleanup,
    ...(input.fatal === undefined ? {} : { fatal: shapeError(input.fatal, input.redact) }),
  };
}

/** The run fails on a fatal error or when any cleanup step failed. */
export function summaryFailed(summary: CheckSummary): boolean {
  return summary.fatal !== undefined || summary.cleanup.some((c) => !c.ok);
}
