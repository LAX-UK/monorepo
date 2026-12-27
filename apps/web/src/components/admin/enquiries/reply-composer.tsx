"use client";

import {
  REPLY_COPY,
  REPLY_COUNTER_FROM,
  REPLY_MAX_CHARS,
  replyFailureText,
} from "@/lib/admin/enquiries/enquiry-reply-copy";
import type { ReplyPreview } from "@/lib/admin/enquiries/enquiry-reply-preview";
import type { ReplyDraftStatus } from "@/lib/admin/enquiries/reply-draft-machine";
import type { ReplySendState } from "@/lib/admin/enquiries/reply-send-machine";
import { normaliseEnquiryReplyBody } from "@auction/domain";
import { Field, FieldError, Notice, ShortcutKeys, StaffButton, TextArea } from "@auction/staff-ui";
import { Eye, EyeOff, RotateCcw, Send } from "@auction/staff-ui/icons";
import { type RefObject, useEffect, useId, useState } from "react";
import { ReplyDraftSaveStatus, ReplyLabelRow } from "./reply-draft-status";
import { ReplyPreviewPanel } from "./reply-preview";
import { TOUCH_TARGET } from "./reply-status";

/** The text box grows to this many lines, then scrolls. */
const MAX_LINES = 12;
const LINE_PX = 22;
const VERTICAL_PADDING_PX = 16;

function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the box is measured when its text changes
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, MAX_LINES * LINE_PX + VERTICAL_PADDING_PX)}px`;
  }, [ref, value]);
}

export type ReplyComposerProps = {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  firstName: string | null;
  address: string;
  subject: string;
  state: ReplySendState;
  preview: ReplyPreview;
  /** Whether the reply is kept as it is typed. */
  draftStatus: ReplyDraftStatus;
  /** The draft was refused for good, so there is no "we will try again" to promise. */
  draftRefused: boolean;
  /** "Sam is writing a reply · saved 2 minutes ago", or null when nobody else is. */
  presence: string | null;
  /** Why Send is off (the address is blocked), or null. */
  blockedReason: string | null;
  onTextChange: (text: string) => void;
  /** Send reply and Ctrl/Cmd+Enter: opens the confirmation, never sends. */
  onRequestSend: () => void;
  onTryAgain: () => void;
};

/**
 * Where staff write the answer: a labelled plain-text box with its hint and counter, who it goes to,
 * Preview and Send reply. Nothing here sends; Send reply asks for a confirmation first.
 */
export function ReplyComposer({
  textareaRef,
  firstName,
  address,
  subject,
  state,
  preview,
  draftStatus,
  draftRefused,
  presence,
  blockedReason,
  onTextChange,
  onRequestSend,
  onTryAgain,
}: ReplyComposerProps) {
  const fieldId = useId();
  const hintId = useId();
  const counterId = useId();
  const errorId = useId();
  const previewId = useId();
  const [previewOpen, setPreviewOpen] = useState(false);
  useAutoGrow(textareaRef, state.text);

  const sending = state.phase === "sending";
  const count = Array.from(normaliseEnquiryReplyBody(state.text)).length;
  const showCounter = count >= REPLY_COUNTER_FROM;
  const over = count > REPLY_MAX_CHARS;
  const validation = state.failure?.kind === "validation" ? state.failure.message : null;
  const notice = state.failure ? replyFailureText(state.failure, "send") : null;
  const describedBy = [hintId, showCounter ? counterId : null, validation ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex flex-col gap-4">
      {blockedReason ? <Notice tone="danger" title={blockedReason} data-reply-blocked /> : null}
      <div className="flex flex-col gap-1.5">
        <ReplyLabelRow
          label={REPLY_COPY.fieldLabel(firstName)}
          presence={presence}
          controlId={fieldId}
        />
        <Field label={REPLY_COPY.fieldLabel(firstName)} labelHidden id={fieldId}>
          <TextArea
            ref={textareaRef}
            value={state.text}
            rows={4}
            readOnly={sending}
            invalid={Boolean(validation) || over}
            aria-describedby={describedBy}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            className="max-h-[calc(12*22px+1rem)] resize-none overflow-y-auto"
            onChange={(event) => onTextChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                if (!blockedReason && !sending) onRequestSend();
              }
            }}
          />
        </Field>
      </div>
      <div className="-mt-2 flex min-h-5 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p id={hintId} className="text-staff-sm leading-5 text-staff-muted">
          {REPLY_COPY.hint}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 max-sm:min-h-5 max-sm:basis-full">
          <ReplyDraftSaveStatus status={draftStatus} refused={draftRefused} />
          {showCounter ? (
            <p
              id={counterId}
              data-reply-counter
              className={`text-staff-sm leading-5 tabular-nums ${over ? "font-medium text-staff-danger" : "text-staff-muted"}`}
            >
              {REPLY_COPY.counter(count)}
            </p>
          ) : null}
        </div>
      </div>
      {validation ? (
        <div id={errorId} className="-mt-2">
          <FieldError>{validation}</FieldError>
        </div>
      ) : null}

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-staff-sm">
        <dt className="font-medium text-staff-fg">{REPLY_COPY.toLabel}</dt>
        <dd className="min-w-0 break-words text-staff-fg">{REPLY_COPY.toAddress(address)}</dd>
        <dt className="sr-only">{REPLY_COPY.sentAs}</dt>
        <dd className="col-start-2 text-staff-muted">{REPLY_COPY.toNote}</dd>
      </dl>

      {notice ? (
        <Notice
          // The earlier version did go out: that is a warning, not a failure.
          tone={state.failure?.kind === "already_sent" ? "warning" : "danger"}
          alert
          title={notice}
          data-reply-failure={state.failure?.kind}
          actions={
            state.failure?.kind === "network" ? (
              <StaffButton
                size="sm"
                variant="secondary"
                icon={<RotateCcw aria-hidden />}
                loading={sending}
                className={TOUCH_TARGET}
                onClick={onTryAgain}
              >
                {REPLY_COPY.tryAgain}
              </StaffButton>
            ) : undefined
          }
        />
      ) : null}

      {previewOpen ? (
        <ReplyPreviewPanel id={previewId} preview={preview} subject={subject} />
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <StaffButton
          variant="secondary"
          icon={previewOpen ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          aria-expanded={previewOpen}
          aria-controls={previewOpen ? previewId : undefined}
          className={`${TOUCH_TARGET} max-sm:w-full`}
          onClick={() => setPreviewOpen((open) => !open)}
        >
          {previewOpen ? REPLY_COPY.hidePreview : REPLY_COPY.preview}
        </StaffButton>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <span className="hidden items-center gap-1.5 text-staff-xs text-staff-muted md:inline-flex">
            <ShortcutKeys keys="mod+enter" sequence="caps" />
            {REPLY_COPY.shortcut}
          </span>
          <StaffButton
            variant="primary"
            icon={<Send aria-hidden />}
            loading={sending}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            {...(blockedReason && !sending ? { disabledReason: blockedReason } : {})}
            className={`${TOUCH_TARGET} max-sm:w-full`}
            onClick={onRequestSend}
          >
            {sending ? REPLY_COPY.sendWorking : REPLY_COPY.send}
          </StaffButton>
        </div>
      </div>
    </div>
  );
}
