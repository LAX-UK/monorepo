import { Counter, Histogram } from "prom-client";

/** `trigger` says what gave the number (see `PaddleAssignmentTrigger`); older call sites leave it out. */
export const paddleAssignmentTotal = new Counter({
  name: "paddle_assignment_total",
  help: "Paddle assignment attempts",
  labelNames: ["outcome", "trigger"] as const,
});

export const paddleAssignmentConflictTotal = new Counter({
  name: "paddle_assignment_conflict_total",
  help: "Paddle number conflicts (409)",
});

export const paddleAllocationDurationMs = new Histogram({
  name: "paddle_allocation_duration_ms",
  help: "Time to give a bidder a paddle automatically, including waiting for the sale's lock",
  labelNames: ["trigger"] as const,
  buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500],
});
