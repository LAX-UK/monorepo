"use client";

import { REPLY_COPY } from "@/lib/admin/enquiries/enquiry-reply-copy";
import type { ReplyDraftStatus } from "@/lib/admin/enquiries/reply-draft-machine";
import { Check, Hourglass, PenLine, TriangleAlert } from "@auction/staff-ui/icons";
import { useEffect, useRef, useState } from "react";

const { draft } = REPLY_COPY;

/** A save that is quicker than this never shows "Saving draft…": the last "Draft saved" stays up. */
export const SAVING_SHOWN_AFTER_MS = 1000;

/**
 * The status to show: what the draft is, except that a save on its way keeps showing what was
 * there before until it has taken longer than a second, so the words do not flicker as the person types.
 */
export function useShownStatus(status: ReplyDraftStatus): ReplyDraftStatus {
  const [shown, setShown] = useState<ReplyDraftStatus>(status === "saving" ? "idle" : status);
  useEffect(() => {
    if (status !== "saving") {
      setShown(status);
      return;
    }
    const id = window.setTimeout(() => setShown("saving"), SAVING_SHOWN_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [status]);
  return status === "saving" ? shown : status;
}

/**
 * Whether the reply is kept, in words and an icon (never colour alone). Saving every second is
 * not read aloud; only a draft that stops saving, and the moment it saves again, are. Typing goes
 * on whatever this says. The "we will try again" note appears only when it is true: a refusal
 * that will not change (`refused`) has its own words elsewhere.
 */
export function ReplyDraftSaveStatus({
  status: current,
  refused = false,
}: {
  status: ReplyDraftStatus;
  refused?: boolean;
}) {
  const status = useShownStatus(current);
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
          className={`inline-flex min-h-5 items-center gap-1.5 text-staff-sm leading-5 ${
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
      {status === "not_saved" && !refused ? (
        <p data-reply-draft-note className="basis-full text-staff-sm leading-5 text-staff-muted">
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
    <span
      data-reply-presence
      className="flex min-w-0 items-center justify-end gap-1.5 text-staff-sm leading-5 text-staff-muted"
    >
      <PenLine aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 truncate" title={text}>
        {text}
      </span>
    </span>
  );
}

/**
 * The composer's label row: the label on the left, the presence line right-aligned on the same
 * row (cut short with an ellipsis when the row is narrow). The text box is named by the `Field` it sits in,
 * whose own label is for assistive technology only; the words here are for the eye, hidden from
 * assistive technology so the box is named once, and a click on them still focuses the box. The
 * presence line is a polite status outside the box's name. The status region is always on the
 * page, so a colleague arriving is announced. The row is always one 20px line (`h-5`): the label keeps its
 * width and the presence line takes the rest, cut with an ellipsis (the whole text is its title),
 * so the text box below never moves when a presence line appears or goes, at any width.
 */
export function ReplyLabelRow({
  label,
  presence,
  controlId,
}: {
  label: string;
  presence: string | null;
  /** The id of the text box, so a click on the words focuses it. */
  controlId: string;
}) {
  return (
    <div className="flex h-5 items-center justify-between gap-x-4">
      <label
        aria-hidden
        htmlFor={controlId}
        className="shrink-0 text-lax-ui leading-5 font-medium text-lax-fg"
      >
        {label}
      </label>
      <output aria-live="polite" className="ml-auto block min-w-0 text-staff-sm leading-5">
        <ReplyPresenceLine text={presence} />
      </output>
    </div>
  );
}
