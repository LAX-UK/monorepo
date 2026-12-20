import type { EnquiryStaffReply } from "@/lib/data/http/admin-enquiries.schema";

/** How often the page re-reads a reply's status while the first half minute is still running. */
export const REFRESH_FAST_INTERVAL_MS = 5_000;
/** How long the fast interval lasts, counted from when a reply started waiting. */
export const REFRESH_FAST_WINDOW_MS = 30_000;
/** How often it re-reads after the fast window. */
export const REFRESH_SLOW_INTERVAL_MS = 15_000;
/** The page stops asking after this long; a reload still shows the truth. */
export const REFRESH_GIVE_UP_MS = 5 * 60_000;

/**
 * Only Sending is transient on this page: the email outbox drain runs every minute, so a reply
 * leaves Sending within a minute or two (retries back off from 30s). Delayed is not polled for:
 * it comes from Postmark's soft bounce events, can last hours, and the page would ask in vain.
 */
export function isAwaitingOutbox(reply: Pick<EnquiryStaffReply, "status">): boolean {
  return reply.status === "sending";
}

/** A stable key for the replies that are waiting; it changes when one starts or stops waiting. */
export function awaitingOutboxKey(replies: readonly Pick<EnquiryStaffReply, "id" | "status">[]) {
  return replies
    .filter(isAwaitingOutbox)
    .map((reply) => reply.id)
    .sort()
    .join(",");
}

/**
 * How long to wait before the next refresh, given how long replies have been waiting; null when
 * the page should stop asking (it has waited the full five minutes).
 */
export function nextRefreshDelay(elapsedMs: number): number | null {
  if (elapsedMs >= REFRESH_GIVE_UP_MS) return null;
  return elapsedMs < REFRESH_FAST_WINDOW_MS ? REFRESH_FAST_INTERVAL_MS : REFRESH_SLOW_INTERVAL_MS;
}
