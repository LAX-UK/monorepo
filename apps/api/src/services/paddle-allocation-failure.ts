import { SalePaddleExhaustedError, SalePaddleTakenError } from "@auction/persistence/interfaces";
import { paddleAssignmentConflictTotal } from "./paddle-metrics.js";

export type PaddleAllocationFailure = { message: string; status: 409; code: string };

/**
 * What staff see when an approval could not take a paddle. The approval was rolled back, so the
 * request is still pending and they can try again. Returns null for any other error.
 */
export function paddleFailure(error: unknown): PaddleAllocationFailure | null {
  if (error instanceof SalePaddleTakenError) {
    paddleAssignmentConflictTotal.inc();
    return {
      message: "Couldn't assign a paddle, so the request was not approved. Try again.",
      status: 409,
      code: "paddle_taken",
    };
  }
  if (error instanceof SalePaddleExhaustedError) {
    return {
      message: "Every paddle number in this sale is used, so the request was not approved.",
      status: 409,
      code: "paddle_numbers_exhausted",
    };
  }
  return null;
}
