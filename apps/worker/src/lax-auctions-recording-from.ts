const DAY_MS = 24 * 60 * 60_000;

export type RecordingFromCheck = {
  /** The value cannot be used: the worker refuses to start. */
  problem?: string;
  /** The value is allowed but worth a second look. */
  warning?: string;
};

/**
 * Checks `LAX_AUCTIONS_RECORDING_FROM` when the worker starts. It must be the moment recording was
 * switched on: a joined event only counts for an account created at or after it, so a value in
 * the future would silently drop every sign-up until then, and one long in the past would count
 * accounts that were created before anyone could have been told.
 */
export function checkLaxAuctionsRecordingFrom(
  value: string | undefined,
  now: Date,
  processStartedAt: Date,
): RecordingFromCheck {
  if (!value) return {};
  const from = new Date(value);
  if (Number.isNaN(from.getTime())) {
    return { problem: "LAX_AUCTIONS_RECORDING_FROM is not a date-time" };
  }
  if (from.getTime() > now.getTime()) {
    return {
      problem:
        "LAX_AUCTIONS_RECORDING_FROM is in the future; set it to the moment recording is switched on, not to a later date",
    };
  }
  if (processStartedAt.getTime() - from.getTime() > DAY_MS) {
    return {
      warning:
        "LAX_AUCTIONS_RECORDING_FROM is more than a day before this start; check it is the moment recording was switched on",
    };
  }
  return {};
}
