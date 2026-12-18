import {
  ERASED_ENQUIRY,
  type ReplyRetryFacts,
  canReplyToEnquiry,
  canRetryEnquiryReply,
  enquiryReplyDeliveryStatus,
} from "@auction/domain";
import { emailHash, suppressionBlocksTemplate } from "@auction/email";
import type {
  IEnquiryReplyDeliveryReader,
  MarketingEnquiryRecord,
  OutboundReplyDelivery,
} from "@auction/persistence/interfaces";
import type {
  EnquiryStaffReplyView,
  EnquiryStaffViewer,
  IEnquiryReplyStatus,
} from "../interfaces/marketing-enquiry-service.js";
import { type EnquiryReplyAddresses, validThreadAddress } from "./enquiry-reply-address.js";

/** The most replies one thread shows; staff answers are few, and a thread past this is unheard of. */
export const ENQUIRY_STAFF_REPLIES_LIMIT = 200;

/** The template the replies are queued with (see `EnquiryReplyService`). */
const REPLY_TEMPLATE = "bid-enquiry-reply";

export type EnquiryReplyStatusDeps = {
  deliveries: IEnquiryReplyDeliveryReader;
  addresses: Pick<EnquiryReplyAddresses, "addressFor" | "match">;
};

/**
 * Reads how each staff reply is doing for the thread view. The status is worked out by the domain
 * function from the queued email and the provider's reports; whether Try again is offered applies
 * the rules `EnquiryReplyService.retry` and the outbox apply, so the two cannot disagree.
 */
export class EnquiryReplyStatusService implements IEnquiryReplyStatus {
  constructor(private readonly deps: EnquiryReplyStatusDeps) {}

  async forEnquiry(
    viewer: EnquiryStaffViewer,
    enquiry: MarketingEnquiryRecord,
  ): Promise<EnquiryStaffReplyView[]> {
    const rows = await this.deps.deliveries.listOutbound(enquiry.id, ENQUIRY_STAFF_REPLIES_LIMIT);
    if (rows.length === 0) return [];
    // The same for every reply on the thread: worked out once.
    const thread = {
      viewerMayReply: canReplyToEnquiry(enquiry, viewer),
      enquiryOpen: enquiry.status !== "closed" && enquiry.email !== ERASED_ENQUIRY.email,
      threadAddressValid: validThreadAddress(this.deps.addresses, enquiry.id) !== null,
    };
    const enquiryHash = emailHash(enquiry.email);
    return rows.map((row) => this.viewOf(row, thread, enquiryHash));
  }

  private viewOf(
    row: OutboundReplyDelivery,
    thread: Pick<ReplyRetryFacts, "viewerMayReply" | "enquiryOpen" | "threadAddressValid">,
    enquiryHash: string,
  ): EnquiryStaffReplyView {
    // A reply with no queued email has nothing in flight: it is as good as not sent.
    const outboxStatus = row.outboxStatus ?? "failed";
    return {
      id: row.messageId,
      outboxId: row.outboxId,
      sentByUserId: row.sentByUserId,
      sentAt: row.createdAt.toISOString(),
      status: enquiryReplyDeliveryStatus(outboxStatus, row.eventTypes),
      canRetry:
        row.outboxId !== null &&
        row.outboxStatus !== null &&
        canRetryEnquiryReply({
          ...thread,
          outboxStatus,
          acceptedByProvider: row.providerMessageId !== null,
          contentRetained: row.contentRetained,
          addressUnchanged: row.template === REPLY_TEMPLATE && row.toEmailHash === enquiryHash,
          addressSuppressed:
            row.suppressionReason !== null &&
            suppressionBlocksTemplate(row.suppressionReason, REPLY_TEMPLATE),
        }),
    };
  }
}
