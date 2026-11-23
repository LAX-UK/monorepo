/** How far ahead of the API's clock a notice's modified time may be (clock skew, not a future). */
export const ZOHO_NOTICE_MODIFIED_TIME_SKEW_MS = 5 * 60_000;

export type NoticeModifiedTime =
  | { ok: true; iso: string }
  | { ok: false; problem: "missing" | "invalid" | "future" };

/**
 * Reads the `modifiedTime` a Zoho workflow notice must carry. It is required so two saves of a
 * record in the same minute are two notices, and refused when it is in the future (beyond clock
 * skew), since such a notice would be retried until it gives up. Stored as one spelling, so the
 * same change keyed twice is recognised however Zoho wrote it.
 */
export function readNoticeModifiedTime(value: unknown, now: Date): NoticeModifiedTime {
  if (value === undefined || value === null) return { ok: false, problem: "missing" };
  // A blank field is how a Zoho merge field with no value arrives.
  if (typeof value === "string" && value.trim() === "") return { ok: false, problem: "missing" };
  if (typeof value !== "string") return { ok: false, problem: "invalid" };
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return { ok: false, problem: "invalid" };
  if (when.getTime() > now.getTime() + ZOHO_NOTICE_MODIFIED_TIME_SKEW_MS) {
    return { ok: false, problem: "future" };
  }
  return { ok: true, iso: when.toISOString() };
}
