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
import { MessageThread, Notice, StaffButton, type ThreadItem, initialsOf } from "@auction/staff-ui";
import { RotateCcw } from "@auction/staff-ui/icons";
import { ReplyDeliveryStatus, TOUCH_TARGET } from "./reply-status";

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
export function replyThreadItems(
  enquiry: EnquiryView,
  props: Pick<ReplyThreadProps, "now" | "viewerId" | "nameOf" | "onRetry" | "retryingId">,
): ThreadItem[] {
  const clientReplies = new Map(enquiry.replies.map((reply) => [reply.id, reply]));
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
 */
export function ReplyThreadBanner({
  enquiry,
  onRetry,
  retryingId,
}: Pick<ReplyThreadProps, "enquiry" | "onRetry" | "retryingId">) {
  const banner = threadBanner(enquiry.staffReplies);
  if (!banner) return null;
  const first = clientFirstName(enquiry);
  const copy = REPLY_COPY.banner;
  return banner.kind === "not_sent" ? (
    <Notice
      tone="danger"
      title={copy.notSentTitle(first)}
      data-reply-banner="not_sent"
      actions={
        banner.canRetry ? (
          <StaffButton
            size="sm"
            variant="secondary"
            icon={<RotateCcw aria-hidden />}
            loading={retryingId === banner.replyId}
            className={TOUCH_TARGET}
            onClick={() => onRetry(banner.replyId)}
          >
            Try again
          </StaffButton>
        ) : undefined
      }
    >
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
      <ReplyThreadBanner
        enquiry={props.enquiry}
        onRetry={props.onRetry}
        retryingId={props.retryingId}
      />
      <MessageThread
        items={replyThreadItems(props.enquiry, props)}
        label={REPLY_COPY.logLabel(props.enquiry.name)}
        jumpToLatest={false}
        className="px-0 py-0"
        empty={<p className="m-0 text-left text-staff-sm text-staff-muted">{REPLY_COPY.empty}</p>}
      />
    </div>
  );
}
