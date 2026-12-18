"use client";

import { threadTime } from "@/lib/admin/consignment-inbox/thread-view";
import { replyItem } from "@/lib/admin/enquiries/enquiry-replies";
import { REPLY_COPY } from "@/lib/admin/enquiries/enquiry-reply-copy";
import {
  clientFirstName,
  threadBanner,
  threadEntries,
} from "@/lib/admin/enquiries/enquiry-reply-thread";
import type { EnquiryStaffReply, EnquiryView } from "@/lib/data/http/admin-enquiries.schema";
import { MessageThread, Notice, type ThreadItem, initialsOf } from "@auction/staff-ui";
import { ReplyDeliveryStatus } from "./reply-status";

export type ReplyThreadProps = {
  enquiry: EnquiryView;
  now: Date;
  viewerId: string;
  nameOf: (userId: string | null) => string | undefined;
  onRetry: (replyId: string) => void;
  /** The reply whose Try again is on its way. */
  retryingId: string | null;
};

/** The id a staff reply has as a thread item; the page moves focus to it after a send. */
export const staffMessageItemId = (replyId: string) => `staff-${replyId}`;

function staffAuthor(
  reply: EnquiryStaffReply,
  viewerId: string,
  nameOf: ReplyThreadProps["nameOf"],
): string {
  const name =
    nameOf(reply.sentByUserId) ??
    (reply.sentByUserId ? REPLY_COPY.formerStaff : REPLY_COPY.someone);
  return reply.sentByUserId === viewerId ? `${name} ${REPLY_COPY.you}` : name;
}

/** Client and staff messages in the order they were written; staff sit on the right. */
export function conversationItems(
  enquiry: EnquiryView,
  props: Pick<ReplyThreadProps, "now" | "viewerId" | "nameOf" | "onRetry" | "retryingId">,
): ThreadItem[] {
  const clientReplies = new Map(enquiry.replies.map((reply) => [reply.id, reply]));
  // A block after a delivery is told once, under the newest reply, not under every old one; a
  // spam complaint is told under the reply it was made on.
  const newestStaffId = enquiry.staffReplies.at(-1)?.id;
  return threadEntries(enquiry).flatMap((entry): ThreadItem[] => {
    if (entry.side === "client") {
      const reply = clientReplies.get(entry.id);
      return reply ? [replyItem(reply, enquiry.name, props.now)] : [];
    }
    const author = staffAuthor(entry.reply, props.viewerId, props.nameOf);
    return [
      {
        type: "message",
        id: staffMessageItemId(entry.id),
        author: {
          name: author,
          initials: initialsOf(author.replace(` ${REPLY_COPY.you}`, "")),
          role: REPLY_COPY.staffRole,
          side: "staff",
        },
        channel: REPLY_COPY.channelStaff,
        time: threadTime(entry.reply.sentAt, props.now),
        body: entry.reply.body,
        attachments: [],
        align: "end",
        status: (
          <ReplyDeliveryStatus
            reply={entry.reply}
            addressBlocked={enquiry.replyAddressBlocked}
            newest={entry.id === newestStaffId}
            onRetry={props.onRetry}
            retrying={props.retryingId === entry.id}
          />
        ),
      },
    ];
  });
}

/**
 * A banner for the latest reply that did not reach the client. It stays until a later reply is
 * delivered, so a colleague opening the page tomorrow still sees that the client was not answered.
 * It says what to do; the Try again button is on the message itself, once.
 */
export function ReplyThreadBanner({ enquiry }: Pick<ReplyThreadProps, "enquiry">) {
  const banner = threadBanner(enquiry.staffReplies);
  if (!banner) return null;
  const first = clientFirstName(enquiry);
  const copy = REPLY_COPY.banner;
  return banner.kind === "not_sent" ? (
    <Notice tone="danger" title={copy.notSentTitle(first)} data-reply-banner="not_sent">
      {banner.canRetry ? copy.notSentBody : copy.notSentNoRetry}
    </Notice>
  ) : (
    <Notice tone="danger" title={copy.bouncedTitle(first)} data-reply-banner="bounced">
      {copy.bouncedBody}
    </Notice>
  );
}

/** The conversation: the banner when the last answer did not arrive, then the thread itself. */
export function ReplyThread(props: ReplyThreadProps) {
  return (
    <div className="flex flex-col gap-3">
      <ReplyThreadBanner enquiry={props.enquiry} />
      <MessageThread
        items={conversationItems(props.enquiry, props)}
        label={REPLY_COPY.logLabel(props.enquiry.name)}
        jumpToLatest={false}
        className="px-0 py-0"
        empty={<p className="m-0 text-left text-staff-sm text-staff-muted">{REPLY_COPY.empty}</p>}
      />
    </div>
  );
}
