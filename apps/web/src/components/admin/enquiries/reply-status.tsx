"use client";

import {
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
 * alone), a second line where there is something to do, and Try again only when the API says it
 * would be accepted. A reply that did not reach the client is announced as it appears.
 */
export function ReplyDeliveryStatus({
  reply,
  onRetry,
  retrying = false,
}: {
  reply: EnquiryStaffReply;
  onRetry: (replyId: string) => void;
  retrying?: boolean;
}) {
  const view = replyStatusPresentation(reply.status, reply.addressBlocked);
  const Icon = ICONS[view.icon];
  return (
    <div
      data-reply-status={reply.status}
      {...(view.announce ? { role: "alert" } : {})}
      className="flex flex-col items-end gap-1"
    >
      <p
        className={`inline-flex items-center gap-1.5 text-staff-sm font-medium ${TONE[view.tone]}`}
      >
        <Icon aria-hidden className="size-4" />
        <span className="sr-only">Email status: </span>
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
          Try again
        </StaffButton>
      ) : null}
    </div>
  );
}
