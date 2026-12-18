/**
 * How a staff reply to an enquiry is doing (SR8), worked out from its queued email and the
 * provider's delivery reports. Nothing is stored: the same inputs always give the same words.
 */

/** What staff see against a reply. */
export const ENQUIRY_REPLY_DELIVERY_STATUSES = [
  "sending",
  "sent",
  "delivered",
  "delayed",
  "bounced",
  "blocked",
  "not_sent",
] as const;
export type EnquiryReplyDeliveryStatus = (typeof ENQUIRY_REPLY_DELIVERY_STATUSES)[number];

/** The state of the queued email, as the outbox keeps it. */
export type ReplyOutboxStatus = "pending" | "sending" | "sent" | "failed" | "suppressed";

/** The kind of a delivery report, as the provider's events are stored. */
export type ReplyDeliveryEventType =
  | "delivered"
  | "bounce"
  | "soft_bounce"
  | "complaint"
  | "open"
  | "click"
  | "unsubscribe";

/**
 * The reports that show the email reached the inbox: a delivery report, and an open, a click or
 * a spam complaint, which only happen to delivered mail. An unsubscribe is not one of them: it
 * can follow a send that was never confirmed delivered.
 */
export const DELIVERY_EVIDENCE_EVENTS = [
  "delivered",
  "open",
  "click",
  "complaint",
] as const satisfies readonly ReplyDeliveryEventType[];

/**
 * Sending: queued or being sent (retries included). Blocked: the address was suppressed, so no
 * email was made. Not sent: every attempt failed and the provider accepted none. Otherwise the
 * email was accepted, and the reports say more: a bounce wins over everything (even a delivery
 * report that came before it), then any {@link DELIVERY_EVIDENCE_EVENTS}, then a soft bounce (the
 * provider is still trying); with no report yet it is Sent. A failed row that carries the
 * provider's id (`acceptedByProvider`) was accepted, so it is read from the reports like a sent
 * one and is never shown as Not sent.
 */
export function enquiryReplyDeliveryStatus(
  outboxStatus: ReplyOutboxStatus,
  events: readonly ReplyDeliveryEventType[],
  acceptedByProvider = false,
): EnquiryReplyDeliveryStatus {
  switch (outboxStatus) {
    case "pending":
    case "sending":
      return "sending";
    case "suppressed":
      return "blocked";
    case "failed":
      // The provider accepted it before the row failed: what it reported is the truth.
      return acceptedByProvider ? statusFromReports(events) : "not_sent";
    case "sent":
      return statusFromReports(events);
  }
}

/** The status of an email the provider accepted, from what it reported. */
function statusFromReports(events: readonly ReplyDeliveryEventType[]): EnquiryReplyDeliveryStatus {
  if (events.includes("bounce")) return "bounced";
  if (events.some((type) => (DELIVERY_EVIDENCE_EVENTS as readonly string[]).includes(type))) {
    return "delivered";
  }
  if (events.includes("soft_bounce")) return "delayed";
  return "sent";
}

/** What decides whether a failed reply may be sent again. Mirrors the send's and the outbox's rules. */
export type ReplyRetryFacts = {
  /** The viewer may reply to this enquiry (the send's access rule). */
  viewerMayReply: boolean;
  /** The enquiry is not closed and not erased. */
  enquiryOpen: boolean;
  /** The thread's own reply address still checks out (SR17). */
  threadAddressValid: boolean;
  outboxStatus: ReplyOutboxStatus;
  /** The provider already accepted this email (it has its id): a retry would send it twice. */
  acceptedByProvider: boolean;
  /** The address and text the email was queued with are still held (not purged or erased). */
  contentRetained: boolean;
  /** The row was queued for the address the enquiry holds now. */
  addressUnchanged: boolean;
  /** The address is on the suppression list for this template. */
  addressSuppressed: boolean;
};

/** Whether Try again is offered: the same rules the retry applies, so the button never lies. */
export function canRetryEnquiryReply(facts: ReplyRetryFacts): boolean {
  return (
    facts.viewerMayReply &&
    facts.enquiryOpen &&
    facts.threadAddressValid &&
    facts.outboxStatus === "failed" &&
    !facts.acceptedByProvider &&
    facts.contentRetained &&
    facts.addressUnchanged &&
    !facts.addressSuppressed
  );
}
