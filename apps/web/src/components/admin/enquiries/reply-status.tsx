"use client";

import {
  REPLY_COPY,
  type ReplyStatusIcon,
  replyStatusPresentation,
} from "@/lib/admin/enquiries/enquiry-reply-copy";
import type { EnquiryStaffReply } from "@/lib/data/http/admin-enquiries.schema";
import { StaffButton } from "@auction/staff-ui";
import {
  Ban,
  CheckCheck,
  CircleX,
  Clock,
  Hourglass,
  RotateCcw,
  Send,
  TriangleAlert,
} from "@auction/staff-ui/icons";
import type { ComponentType } from "react";

const ICONS: Record<
  ReplyStatusIcon,
  ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  sending: Hourglass,
  sent: Send,
  delivered: CheckCheck,
  delayed: Clock,
  bounced: TriangleAlert,
  blocked: Ban,
  not_sent: CircleX,
};

const TONE = {
  neutral: "text-staff-muted",
  success: "text-staff-success-fg",
  warning: "text-staff-warning-fg",
  danger: "text-staff-danger",
} as const;

/** 44px at phone width, where a thumb has to hit it. */
export const TOUCH_TARGET = "max-sm:min-h-11";

/**
 * How one staff reply is doing, under it on the thread: an icon and the words (never colour
 * alone), a second line where there is something to say, and Try again, once, on a reply whose
 * email was not sent and only when the API says it would be accepted. This is plain text, not an
 * alert: a thread full of old Bounced or Not sent replies would shout. A reply that did not reach
 * the client is announced through the page's live region when it first appears that way.
 */
export function ReplyDeliveryStatus({
  reply,
  addressBlocked,
  newest,
  onRetry,
  retrying = false,
}: {
  reply: EnquiryStaffReply;
  /** Replies to the client's address are blocked now. */
  addressBlocked: boolean;
  /** This is the newest reply on the thread. */
  newest: boolean;
  onRetry: (replyId: string) => void;
  retrying?: boolean;
}) {
  const view = replyStatusPresentation(reply.status, {
    addressBlocked,
    newest,
    reportedAsSpam: reply.reportedAsSpam,
  });
  const Icon = ICONS[view.icon];
  return (
    <div data-reply-status={reply.status} className="flex flex-col items-end gap-1">
      <p
        className={`inline-flex items-center gap-1.5 text-staff-sm font-medium ${TONE[view.tone]}`}
      >
        <Icon aria-hidden className="size-4" />
        <span className="sr-only">{REPLY_COPY.emailStatus} </span>
        {view.label}
      </p>
      {view.detail ? <p className="text-staff-sm text-staff-muted">{view.detail}</p> : null}
      {reply.status === "not_sent" && reply.canRetry ? (
        <StaffButton
          size="sm"
          variant="secondary"
          icon={<RotateCcw aria-hidden />}
          loading={retrying}
          className={TOUCH_TARGET}
          onClick={() => onRetry(reply.id)}
        >
          {REPLY_COPY.tryAgain}
        </StaffButton>
      ) : null}
    </div>
  );
}
