export type RecordingFromCheck = {
  /** The value cannot be used: the worker refuses to start. */
  problem?: string;
};

/**
 * Checks `LAX_AUCTIONS_RECORDING_FROM` when the worker starts. It must be the moment recording was
 * switched on: a joined event only counts for an account created at or after it, so a value in
 * the future would silently drop every sign-up until then.
 */
export function checkLaxAuctionsRecordingFrom(
  value: string | undefined,
  now: Date,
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
  return {};
}
