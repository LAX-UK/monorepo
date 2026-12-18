import type { EmailSuppressionReason } from "@auction/db/schema";
import type { ReplyDeliveryEventType, ReplyOutboxStatus } from "@auction/domain";

/**
 * One staff reply with what its status is worked out from: the queued email's state and the
 * provider's reports. No address, text or report payload leaves the reader: the address is
 * compared by hash, and only the kind of each report is kept.
 */
export type OutboundReplyDelivery = {
  messageId: string;
  /** Null when the reply has no queued email (never the case for a sent reply). */
  outboxId: string | null;
  sentByUserId: string | null;
  createdAt: Date;
  /** What staff wrote, as stored; scrubbed once the enquiry is erased. */
  body: string;
  outboxStatus: ReplyOutboxStatus | null;
  template: string | null;
  /** The provider's id for the accepted email; null until it was accepted. */
  providerMessageId: string | null;
  /** Hash of the address the email was queued for. */
  toEmailHash: string | null;
  /** Whether the address and variables are still held (not purged or erased). */
  contentRetained: boolean;
  eventTypes: ReplyDeliveryEventType[];
  /** Why the address is suppressed, if it is; the hash of the address is the key. */
  suppressionReason: EmailSuppressionReason | null;
};

/** The delivery state of the replies staff sent on one enquiry. */
export interface IEnquiryReplyDeliveryReader {
  /** Outbound replies, oldest first, at most `limit` (the newest ones when there are more). */
  listOutbound(enquiryId: string, limit: number): Promise<OutboundReplyDelivery[]>;
  /** Why an address is suppressed, by the hash of the address; null when it is not. */
  suppressionReasonFor(emailHash: string): Promise<EmailSuppressionReason | null>;
}
