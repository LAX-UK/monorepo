import { Counter, Histogram } from "prom-client";
import type { PaddleAssignmentTrigger } from "./paddle-events.js";

export const paddleAssignmentTotal = new Counter({
  name: "paddle_assignment_total",
  help: "Paddle assignment attempts",
  labelNames: ["trigger", "outcome"] as const,
});

export const paddleAssignmentConflictTotal = new Counter({
  name: "paddle_assignment_conflict_total",
  help: "Paddle number conflicts (409)",
});

export const paddleAllocationDurationMs = new Histogram({
  name: "paddle_allocation_duration_ms",
  help: "Time to give a paddle, including the transaction it runs in",
  labelNames: ["trigger"] as const,
  buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500],
});

/**
 * `skipped_busy`: the sale's paddle lock was held, so an automatic paddle waited for a later bid.
 * `dropped_busy`: the process was already giving paddles to its limit, so the request was dropped.
 */
export type PaddleAllocationOutcome =
  | "assigned"
  | "kept"
  | "changed"
  | "failed"
  | "skipped_busy"
  | "dropped_busy";

/** Counts one assignment attempt and how long it took. A change of number counts as assigned. */
export function recordPaddleAllocation(
  trigger: PaddleAssignmentTrigger,
  outcome: PaddleAllocationOutcome,
  durationMs: number,
): void {
  paddleAssignmentTotal.inc({ trigger, outcome: outcome === "changed" ? "assigned" : outcome });
  paddleAllocationDurationMs.observe({ trigger }, durationMs);
}
