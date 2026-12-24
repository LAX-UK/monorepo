"use client";

import { REPLY_COPY } from "@/lib/admin/enquiries/enquiry-reply-copy";
import type { ReplyDraftStatus } from "@/lib/admin/enquiries/reply-draft-machine";
import { Check, Hourglass, PenLine, TriangleAlert } from "@auction/staff-ui/icons";
import { useEffect, useRef, useState } from "react";

const { draft } = REPLY_COPY;

/**
 * Whether the reply is kept, in words and an icon (never colour alone). Saving every second is
 * not read aloud; only a draft that stops saving, and the moment it saves again, are. Typing goes
 * on whatever this says.
 */
export function ReplyDraftSaveStatus({ status }: { status: ReplyDraftStatus }) {
  const [spoken, setSpoken] = useState("");
  const previous = useRef<ReplyDraftStatus>(status);
  useEffect(() => {
    if (status === "not_saved") setSpoken(draft.notSaved);
    else if (previous.current === "not_saved" && status === "saved") setSpoken(draft.saved);
    else if (status !== "saving") setSpoken("");
    previous.current = status;
  }, [status]);

  return (
    <>
      {status === "idle" ? null : (
        <p
          data-reply-draft-status={status}
          className={`inline-flex items-center gap-1.5 text-staff-sm ${
            status === "not_saved" ? "font-medium text-staff-warning-fg" : "text-staff-muted"
          }`}
        >
          {status === "saving" ? <Hourglass aria-hidden className="size-4" /> : null}
          {status === "saved" ? <Check aria-hidden className="size-4" /> : null}
          {status === "not_saved" ? <TriangleAlert aria-hidden className="size-4" /> : null}
          <span>
            {status === "saving" ? draft.saving : status === "saved" ? draft.saved : draft.notSaved}
          </span>
        </p>
      )}
      {status === "not_saved" ? (
        <p data-reply-draft-note className="basis-full text-staff-sm text-staff-muted">
          {draft.notSavedNote}
        </p>
      ) : null}
      <output aria-live="polite" className="sr-only" data-reply-draft-live>
        {spoken}
      </output>
    </>
  );
}

/**
 * Who else has a reply started on this enquiry. Information, not a lock: the composer stays open
 * and the send checks the thread (SR12).
 */
export function ReplyPresenceLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p
      data-reply-presence
      className="inline-flex items-center gap-1.5 text-staff-sm text-staff-muted"
    >
      <PenLine aria-hidden className="size-4 shrink-0" />
      <span>{text}</span>
    </p>
  );
}
