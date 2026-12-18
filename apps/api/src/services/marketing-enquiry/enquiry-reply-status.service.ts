import {
  canReplyToEnquiry,
  enquiryReplyDeliveryStatus,
  enquiryReplySignatureOf,
} from "@auction/domain";
import { emailHash, failedRowRetryable, suppressionBlocksTemplate } from "@auction/email";
import type {
  IEnquiryReplyDeliveryReader,
  IUserRepository,
  MarketingEnquiryRecord,
  OutboundReplyDelivery,
} from "@auction/persistence/interfaces";
import type {
  EnquiryReplySignatureView,
  EnquiryReplyThreadView,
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
  /** Staff accounts, for the first name in the signature. */
  users: Pick<IUserRepository, "findById">;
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
  ): Promise<EnquiryReplyThreadView> {
    const viewerMayReply = canReplyToEnquiry(enquiry, viewer);
    const [rows, replyAddressBlocked, replySignature] = await Promise.all([
      this.deps.deliveries.listOutbound(enquiry.id, ENQUIRY_STAFF_REPLIES_LIMIT),
      this.addressBlocked(enquiry),
      viewerMayReply ? this.signatureOf(viewer) : null,
    ]);
    // The same for every reply on the thread: worked out once.
    const thread = {
      viewerMayReply,
      enquiryOpen: enquiryStateRefusal(enquiry) === null,
      threadAddressValid: validThreadAddress(this.deps.addresses, enquiry.id) !== null,
    };
    return {
      staffReplies: rows.map((row) => this.viewOf(row, thread, enquiry.email)),
      replyAddressBlocked,
      replySignature,
    };
  }

  /**
   * Whether the next reply to the enquiry's address would be refused: the suppression for the hash
   * of that address, judged by the rule the send path applies. True before any reply was sent too.
   */
  private async addressBlocked(enquiry: MarketingEnquiryRecord): Promise<boolean> {
    const reason = await this.deps.deliveries.suppressionReasonFor(emailHash(enquiry.email));
    return reason !== null && suppressionBlocksTemplate(reason, REPLY_TEMPLATE);
  }

  /** The signature this person's replies carry: the words the send itself uses. */
  private async signatureOf(viewer: EnquiryStaffViewer): Promise<EnquiryReplySignatureView> {
    const account = await this.deps.users.findById(viewer.userId);
    return enquiryReplySignatureOf(account?.name, viewer.signatureTeam);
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
      status: enquiryReplyDeliveryStatus(
        outboxStatus,
        row.eventTypes,
        row.providerMessageId !== null,
      ),
      // A complaint on this reply's own email: the client marked it as spam.
      reportedAsSpam: row.eventTypes.includes("complaint"),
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
