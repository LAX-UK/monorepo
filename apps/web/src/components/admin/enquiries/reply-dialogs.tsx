"use client";

import { threadTime } from "@/lib/admin/consignment-inbox/thread-view";
import { REPLY_COPY } from "@/lib/admin/enquiries/enquiry-reply-copy";
import type { EnquiryView } from "@/lib/data/http/admin-enquiries.schema";
import { StaffButton, StaffDialog } from "@auction/staff-ui";
import { Send } from "@auction/staff-ui/icons";
import { useRef } from "react";

const QUOTE_LIMIT = 280;

function excerpt(text: string): string {
  const characters = Array.from(text.trim());
  return characters.length > QUOTE_LIMIT
    ? `${characters.slice(0, QUOTE_LIMIT).join("").trimEnd()}…`
    : text.trim();
}

/** Where the enquiry goes when the reply is queued: Waiting on client, except a converted one. */
export function statusAfterReply(status: EnquiryView["status"]): string {
  return status === "converted"
    ? REPLY_COPY.confirm.statusStays("Converted")
    : REPLY_COPY.confirm.statusMove;
}

/**
 * Nothing is sent until this is answered. It says who gets it, under which subject, and what
 * happens to the enquiry. Focus starts on Keep editing, so Enter never sends by accident.
 */
export function ReplyConfirmDialog({
  open,
  sending,
  recipient,
  address,
  subject,
  status,
  onKeepEditing,
  onSend,
}: {
  open: boolean;
  sending: boolean;
  recipient: string;
  address: string;
  subject: string;
  status: EnquiryView["status"];
  onKeepEditing: () => void;
  onSend: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  return (
    <StaffDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !sending) onKeepEditing();
      }}
      title={REPLY_COPY.confirm.title}
      initialFocusRef={keepRef}
      footer={
        <>
          <StaffButton
            ref={keepRef}
            variant="secondary"
            disabled={sending}
            className="max-sm:min-h-11"
            onClick={onKeepEditing}
          >
            {REPLY_COPY.confirm.keepEditing}
          </StaffButton>
          <StaffButton
            variant="primary"
            icon={<Send aria-hidden />}
            loading={sending}
            className="max-sm:min-h-11"
            onClick={onSend}
          >
            {REPLY_COPY.confirm.send}
          </StaffButton>
        </>
      }
    >
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-staff-md">
        <dt className="font-medium text-staff-fg">{REPLY_COPY.confirm.to}</dt>
        <dd className="min-w-0 break-words text-staff-fg">
          {recipient}, {address}
        </dd>
        <dt className="font-medium text-staff-fg">{REPLY_COPY.confirm.subject}</dt>
        <dd className="min-w-0 break-words text-staff-fg">{subject}</dd>
      </dl>
      <p className="mt-3 text-staff-md text-staff-fg">{statusAfterReply(status)}</p>
    </StaffDialog>
  );
}

/** The newest message on the thread, found among both sides, for the conflict dialog to quote. */
export function newestMessageDetails(
  enquiry: EnquiryView,
  newestMessageId: string | null,
  now: Date,
): { fromClient: boolean; text: string; time: string } | null {
  if (!newestMessageId) return null;
  const client = enquiry.replies.find((reply) => reply.id === newestMessageId);
  if (client) {
    return {
      fromClient: true,
      text: client.body,
      time: threadTime(client.receivedAt, now).label,
    };
  }
  const staff = enquiry.staffReplies.find((reply) => reply.id === newestMessageId);
  return staff
    ? { fromClient: false, text: staff.body, time: threadTime(staff.sentAt, now).label }
    : null;
}

/**
 * Someone wrote after the person began: the new message is quoted so they read it, then choose to
 * keep editing or to send anyway. Their text is untouched either way.
 */
export function ReplyConflictDialog({
  open,
  sending,
  clientFirstName,
  newest,
  onKeepEditing,
  onSendAnyway,
}: {
  open: boolean;
  sending: boolean;
  clientFirstName: string | null;
  newest: { fromClient: boolean; text: string; time: string } | null;
  onKeepEditing: () => void;
  onSendAnyway: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  const copy = REPLY_COPY.conflict;
  return (
    <StaffDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !sending) onKeepEditing();
      }}
      title={copy.title}
      initialFocusRef={keepRef}
      footer={
        <>
          <StaffButton
            ref={keepRef}
            variant="secondary"
            disabled={sending}
            className="max-sm:min-h-11"
            onClick={onKeepEditing}
          >
            {copy.keepEditing}
          </StaffButton>
          <StaffButton
            variant="primary"
            loading={sending}
            className="max-sm:min-h-11"
            onClick={onSendAnyway}
          >
            {copy.sendAnyway}
          </StaffButton>
        </>
      }
    >
      {newest ? (
        <>
          <p className="text-staff-md text-staff-fg">
            {copy.intro(
              newest.fromClient ? copy.clientWho(clientFirstName) : copy.colleagueWho,
              newest.time,
            )}
          </p>
          <blockquote
            data-conflict-quote
            className="mt-2 break-words whitespace-pre-line border-l-[3px] border-staff-line-strong pl-3 text-staff-md text-staff-muted"
          >
            “{excerpt(newest.text)}”
          </blockquote>
        </>
      ) : (
        <p className="text-staff-md text-staff-fg">{copy.introUnknown}</p>
      )}
    </StaffDialog>
  );
}
