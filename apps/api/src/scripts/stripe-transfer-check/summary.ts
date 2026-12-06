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

export type StepValue = string | number | boolean;

export interface StepOutcome {
  readonly id: string;
  readonly scenario: string;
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

export interface CheckSummary {
  readonly runId: string;
  readonly mode: "test";
  readonly stripeApiVersion: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly totals: {
    readonly steps: number;
    readonly succeeded: number;
    readonly rejected: number;
  };
  readonly steps: readonly StepOutcome[];
  readonly cleanup: readonly CleanupOutcome[];
  readonly fatal?: ShapedError;
}

const KEY_PATTERN = /\b(?:sk|rk|pk)_(?:test|live)_[A-Za-z0-9*_]+/g;

/** Stripe messages can quote part of a key ("Invalid API Key provided: sk_test_****abcd"). */
export function redactKeys(text: string): string {
  return text.replace(KEY_PATTERN, "[redacted-key]");
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function shapeError(error: unknown): ShapedError {
  if (typeof error === "object" && error !== null) {
    const e = error as Record<string, unknown>;
    return {
      type: stringOrNull(e.type) ?? stringOrNull(e.name) ?? "Error",
      code: stringOrNull(e.code),
      message: redactKeys(stringOrNull(e.message) ?? "Unknown error"),
      param: stringOrNull(e.param),
    };
  }
  return { type: "Error", code: null, message: redactKeys(String(error)), param: null };
}

export interface SummaryInput {
  readonly runId: string;
  readonly stripeApiVersion: string;
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly steps: readonly StepOutcome[];
  readonly cleanup: readonly CleanupOutcome[];
  readonly fatal?: unknown;
}

export function buildSummary(input: SummaryInput): CheckSummary {
  const succeeded = input.steps.filter((s) => s.ok).length;
  return {
    runId: input.runId,
    mode: "test",
    stripeApiVersion: input.stripeApiVersion,
    startedAt: input.startedAt.toISOString(),
    finishedAt: input.finishedAt.toISOString(),
    totals: {
      steps: input.steps.length,
      succeeded,
      rejected: input.steps.length - succeeded,
    },
    steps: input.steps,
    cleanup: input.cleanup,
    ...(input.fatal === undefined ? {} : { fatal: shapeError(input.fatal) }),
  };
}
