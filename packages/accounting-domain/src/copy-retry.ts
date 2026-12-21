/**
 * How often LAX asks the provider again for the PDF of an issued document it could not fetch.
 * Each failure waits twice as long as the one before (from `baseMs`, never past `maxMs`); after
 * `maxAttempts` failures it stops asking and a person is told. A document that never yields a PDF
 * therefore costs a bounded number of provider calls, not one on every tick.
 */
export interface CopyRetrySchedule {
  readonly baseMs: number;
  readonly maxMs: number;
  readonly maxAttempts: number;
}

export const DEFAULT_COPY_RETRY_SCHEDULE: CopyRetrySchedule = {
  baseMs: 30_000,
  maxMs: 6 * 60 * 60 * 1000,
  maxAttempts: 12,
};

/** The wait after the `attempts`-th failure (1 for the first): `baseMs`, doubled each time, capped. */
export function copyRetryDelayMs(
  attempts: number,
  schedule: CopyRetrySchedule = DEFAULT_COPY_RETRY_SCHEDULE,
): number {
  const doublings = Math.max(0, Math.min(attempts - 1, 40));
  return Math.min(schedule.baseMs * 2 ** doublings, schedule.maxMs);
}

/** True once `attempts` failures have used up the schedule: no further fetch is made. */
export function copyRetryExhausted(
  attempts: number,
  schedule: CopyRetrySchedule = DEFAULT_COPY_RETRY_SCHEDULE,
): boolean {
  return attempts >= schedule.maxAttempts;
}
