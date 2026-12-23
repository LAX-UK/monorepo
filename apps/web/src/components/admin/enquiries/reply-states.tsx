"use client";

import { REPLY_COPY } from "@/lib/admin/enquiries/enquiry-reply-copy";
import { Notice, StaffButton, StaffDialog, TextArea } from "@auction/staff-ui";
import { Undo2 } from "@auction/staff-ui/icons";
import { useId, useRef, useState } from "react";
import { TOUCH_TARGET } from "./reply-status";

/**
 * The text a person typed before the composer closed on them (they lost access, or the enquiry
 * was closed or erased meanwhile). Shown read only so they can copy it: it is never dropped.
 */
export function UnsentReplyText({ text }: { text: string }) {
  const titleId = useId();
  if (!text.trim()) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p id={titleId} className="text-staff-sm font-medium text-staff-fg">
        {REPLY_COPY.unsentTitle}
      </p>
      <TextArea readOnly value={text} rows={4} aria-labelledby={titleId} data-unsent-reply />
      <p className="text-staff-sm text-staff-muted">{REPLY_COPY.unsentNote}</p>
    </div>
  );
}

/** They may read the thread but not answer it, or they just lost the right to. */
export function ViewOnlyReply({ lostAccess, unsent }: { lostAccess: boolean; unsent: string }) {
  return (
    <div className="flex flex-col gap-3" data-reply-state="view_only">
      <Notice tone="info" title={lostAccess ? REPLY_COPY.noLongerReply : REPLY_COPY.viewOnly} />
      <UnsentReplyText text={unsent} />
    </div>
  );
}

export function ErasedReply({ unsent }: { unsent: string }) {
  return (
    <div className="flex flex-col gap-3" data-reply-state="erased">
      <Notice tone="info" title={REPLY_COPY.erased}>
        {REPLY_COPY.erasedPlain}
      </Notice>
      <UnsentReplyText text={unsent} />
    </div>
  );
}

/**
 * A closed enquiry cannot be answered. Reopen to reply only when this person may reopen it; an
 * enquiry closed as spam asks first, because reopening it lets staff mail that address.
 */
export function ClosedReply({
  canReopen,
  spam,
  reopening,
  unsent,
  onReopen,
}: {
  canReopen: boolean;
  spam: boolean;
  reopening: boolean;
  unsent: string;
  onReopen: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex flex-col gap-3" data-reply-state="closed">
      <Notice
        tone="info"
        title={REPLY_COPY.closed}
        actions={
          canReopen ? (
            <StaffButton
              size="sm"
              variant="secondary"
              icon={<Undo2 aria-hidden />}
              loading={reopening}
              className={TOUCH_TARGET}
              onClick={() => (spam ? setAsking(true) : onReopen())}
            >
              {REPLY_COPY.closedReopen}
            </StaffButton>
          ) : undefined
        }
      />
      <UnsentReplyText text={unsent} />
      <StaffDialog
        open={asking}
        onOpenChange={setAsking}
        title={REPLY_COPY.reopenSpam.title}
        description={REPLY_COPY.reopenSpam.description}
        initialFocusRef={cancelRef}
        footer={
          <>
            <StaffButton
              ref={cancelRef}
              variant="secondary"
              className="max-sm:min-h-11"
              onClick={() => setAsking(false)}
            >
              {REPLY_COPY.cancel}
            </StaffButton>
            <StaffButton
              variant="primary"
              className="max-sm:min-h-11"
              onClick={() => {
                setAsking(false);
                onReopen();
              }}
            >
              {REPLY_COPY.reopenSpam.confirm}
            </StaffButton>
          </>
        }
      />
    </div>
  );
}
