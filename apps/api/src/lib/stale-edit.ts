import { staleEditError } from "@auction/persistence/lib";

export { staleEditError };

/**
 * True when an edit carries the `updatedAt` the form loaded and the record has moved on from it.
 * Compared to the millisecond, as the token travels as an ISO instant. No token, no check.
 */
export function isStaleEdit(current: Date, expected: Date | undefined): boolean {
  return expected !== undefined && current.getTime() !== expected.getTime();
}
