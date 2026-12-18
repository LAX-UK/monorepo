import { canReplyToEnquiry, enquiryReplyDeliveryStatus } from "@auction/domain";
import { failedRowRetryable, suppressionBlocksTemplate } from "@auction/email";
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
import { REPLY_TEMPLATE, enquiryStateRefusal } from "./enquiry-reply.service.js";

/** The most replies one thread shows; staff answers are few, and a thread past this is unheard of. */
export const ENQUIRY_STAFF_REPLIES_LIMIT = 200;

export type EnquiryReplyStatusDeps = {
  deliveries: IEnquiryReplyDeliveryReader;
  addresses: Pick<EnquiryReplyAddresses, "addressFor" | "match">;
};

/**
 * Reads how each staff reply is doing for the thread view. The status is worked out by the domain
 * function from the queued email and the provider's reports. Whether Try again is offered is the
 * same code `EnquiryReplyService.retry` runs: its enquiry-state check, its address check, and
 * `failedRowRetryable`, the outbox's own rule for a failed row. They are not copies of each other.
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
      enquiryOpen: enquiryStateRefusal(enquiry) === null,
      threadAddressValid: validThreadAddress(this.deps.addresses, enquiry.id) !== null,
    };
    return rows.map((row) => this.viewOf(row, thread, enquiry.email));
  }

  private viewOf(
    row: OutboundReplyDelivery,
    thread: { viewerMayReply: boolean; enquiryOpen: boolean; threadAddressValid: boolean },
    enquiryEmail: string,
  ): EnquiryStaffReplyView {
    // A reply with no queued email has nothing in flight: it is as good as not sent.
    const outboxStatus = row.outboxStatus ?? "failed";
    return {
      id: row.messageId,
      outboxId: row.outboxId,
      sentByUserId: row.sentByUserId,
      sentAt: row.createdAt.toISOString(),
      body: row.body,
      addressBlocked:
        row.suppressionReason !== null &&
        suppressionBlocksTemplate(row.suppressionReason, REPLY_TEMPLATE),
      status: enquiryReplyDeliveryStatus(
        outboxStatus,
        row.eventTypes,
        row.providerMessageId !== null,
      ),
      canRetry:
        row.outboxId !== null &&
        thread.viewerMayReply &&
        thread.enquiryOpen &&
        thread.threadAddressValid &&
        failedRowRetryable(
          {
            status: row.outboxStatus,
            template: row.template,
            toEmailHash: row.toEmailHash,
            contentRetained: row.contentRetained,
            providerMessageId: row.providerMessageId,
          },
          { template: REPLY_TEMPLATE, to: enquiryEmail },
          row.suppressionReason,
        ),
    };
  }
}
