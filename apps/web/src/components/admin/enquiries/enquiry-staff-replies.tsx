"use client";

import { REPLY_COPY, replyFailureText } from "@/lib/admin/enquiries/enquiry-reply-copy";
import { buildReplyPreview } from "@/lib/admin/enquiries/enquiry-reply-preview";
import {
  clientFirstName,
  composerView,
  latestClientMessage,
} from "@/lib/admin/enquiries/enquiry-reply-thread";
import type { ReplyDraftMachine } from "@/lib/admin/enquiries/reply-draft-machine";
import { replyPresenceText } from "@/lib/admin/enquiries/reply-draft-presence";
import type { EnquiryView, ReplyDraftView } from "@/lib/data/http/admin-enquiries.schema";
import {
  ENQUIRY_SIGNATURE_FALLBACK_NAME,
  ENQUIRY_SIGNATURE_FALLBACK_TEAM,
  type EnquiryReplySignature,
  enquiryReplySubject,
} from "@auction/domain";
import { Notice, Section } from "@auction/staff-ui";
import { useEffect, useRef } from "react";
import { ReplyComposer } from "./reply-composer";
import { ReplyConfirmDialog, ReplyConflictDialog, newestMessageDetails } from "./reply-dialogs";
import { ClosedReply, ErasedReply, ViewOnlyReply } from "./reply-states";
import { ReplyThread } from "./reply-thread";
import { useRefreshWhileSending } from "./use-refresh-while-sending";
import { type ReplyDraftActions, useReplyDraft, useTickingNow } from "./use-reply-draft";
import { type EnquiryReplyActions, useReplySend } from "./use-reply-send";

/**
 * What the preview signs with when the API did not say (it always does for someone who may
 * reply): the same fallbacks the send itself uses.
 */
const FALLBACK_SIGNATURE: EnquiryReplySignature = {
  name: ENQUIRY_SIGNATURE_FALLBACK_NAME,
  team: ENQUIRY_SIGNATURE_FALLBACK_TEAM,
};

export type EnquiryStaffRepliesProps = {
  enquiry: EnquiryView;
  now: Date;
  viewerId: string;
  nameOf: (userId: string | null) => string | undefined;
  /** May reopen a closed enquiry (the page's own rule). */
  canReopen: boolean;
  reopening: boolean;
  onReopen: () => void;
  /** Injectable for tests; the server actions otherwise. */
  api?: EnquiryReplyActions | undefined;
  /** The person's saved reply and who else is writing, as the page was opened. */
  replyDraft?: ReplyDraftView | null | undefined;
  /** Injectable for tests; the page's own draft route otherwise. */
  draftApi?: ReplyDraftActions | undefined;
};

/** The message the conflict named, kept while Send anyway is on its way so the dialog still shows it. */
function useRememberedConflict(conflict: { newestMessageId: string | null } | null): string | null {
  const remembered = useRef<string | null>(null);
  if (conflict) remembered.current = conflict.newestMessageId;
  return remembered.current;
}

/** Moves focus to the message that was just queued, once the refreshed thread shows it. */
function useFocusQueuedMessage(target: string | null, clear: () => void, signature: unknown) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after each thread refresh
  useEffect(() => {
    if (!target) return;
    const node = document.querySelector<HTMLElement>(`[data-thread-message="${target}"]`);
    if (!node) return;
    node.tabIndex = -1;
    node.focus();
    clear();
  }, [target, clear, signature]);
}

/**
 * The thread and the composer, with the feature on. Two kit sections: the conversation (client on
 * the left, staff on the right, each staff message with how its email is doing) and the reply.
 * What the person may do (write, read only, reopen) follows `composerView`; how a send goes is
 * the send state machine's.
 */
export function EnquiryStaffReplies({
  enquiry,
  now,
  viewerId,
  nameOf,
  canReopen,
  reopening,
  onReopen,
  api,
  replyDraft = null,
  draftApi,
}: EnquiryStaffRepliesProps) {
  // The draft is made after the send (it needs the send's text), so the send reaches it by a ref.
  const draftMachine = useRef<ReplyDraftMachine | null>(null);
  const send = useReplySend(enquiry, api, replyDraft?.draft?.body ?? "", () =>
    draftMachine.current ? draftMachine.current.settle() : Promise.resolve(),
  );
  useRefreshWhileSending(enquiry.staffReplies);
  const { state, machine } = send;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const view = composerView(enquiry, { canReopen });
  const first = clientFirstName(enquiry);
  const conflictId = useRememberedConflict(state.conflict);
  const sending = state.phase === "sending";
  const lostAccess = state.failure?.kind === "forbidden";
  const subject = enquiryReplySubject(enquiry.reference);
  // The box carries its own label, so its section is headed plainly; the states without a box say who the reply is for.
  const writing = !lostAccess && (view.kind === "compose" || view.kind === "blocked_address");
  const draft = useReplyDraft({
    enquiryId: enquiry.id,
    text: state.text,
    phase: state.phase,
    queued: state.queuedMessageId !== null,
    active: writing,
    initial: replyDraft,
    api: draftApi,
  });
  draftMachine.current = draft.machine;
  // The draft was refused for good (access gone, enquiry closed or erased): the composer answers
  // as it does to a refused send, with the same words and the same refresh of the page.
  const { refusal } = draft.state;
  useEffect(() => {
    if (refusal?.kind === "forbidden" || refusal?.kind === "closed" || refusal?.kind === "erased") {
      machine.refuse(refusal);
    }
  }, [refusal, machine]);
  const clock = useTickingNow(now);
  const presence = replyPresenceText(draft.state.others, clock);

  useFocusQueuedMessage(send.focusTarget, send.clearFocusTarget, enquiry.staffReplies);

  // After Keep editing the person is back in their text.
  const phase = state.phase;
  const wasDialog = useRef(false);
  useEffect(() => {
    const inDialog = phase === "confirming" || phase === "conflict";
    if (wasDialog.current && phase === "editing") textareaRef.current?.focus();
    wasDialog.current = inDialog;
  }, [phase]);

  const preview = buildReplyPreview({
    recipientName: enquiry.name,
    body: state.text,
    // The server's own words for this person: the preview is not derived from the session here.
    signature: enquiry.replySignature ?? FALLBACK_SIGNATURE,
    quote: latestClientMessage(enquiry),
  });

  const composer = (() => {
    if (lostAccess || view.kind === "view_only") {
      return <ViewOnlyReply lostAccess={lostAccess} unsent={state.text} />;
    }
    if (view.kind === "erased") return <ErasedReply unsent={state.text} />;
    if (view.kind === "closed") {
      return (
        <ClosedReply
          canReopen={view.canReopen}
          spam={view.spam}
          reopening={reopening}
          unsent={state.text}
          onReopen={onReopen}
        />
      );
    }
    if (view.kind === "off") return null;
    return (
      <ReplyComposer
        textareaRef={textareaRef}
        firstName={first}
        address={enquiry.email}
        subject={subject}
        state={state}
        preview={preview}
        draftStatus={draft.state.status}
        draftRefused={draft.state.refusal !== null}
        presence={presence}
        blockedReason={view.kind === "blocked_address" ? REPLY_COPY.blockedAddress : null}
        onTextChange={machine.setText}
        onRequestSend={machine.requestSend}
        onTryAgain={() => void machine.tryAgain()}
      />
    );
  })();

  return (
    <>
      <Section
        id="replies"
        title={REPLY_COPY.sectionTitle}
        description={REPLY_COPY.sectionDescription}
      >
        <ReplyThread
          enquiry={enquiry}
          now={now}
          viewerId={viewerId}
          nameOf={nameOf}
          onRetry={(replyId) => void send.retry.retry(replyId)}
          retryingId={send.retry.retryingId}
        />
        {send.retry.failure ? (
          <Notice tone="danger" alert title={replyFailureText(send.retry.failure, "retry")} />
        ) : null}
      </Section>
      <Section
        id="reply"
        title={writing ? REPLY_COPY.composerTitle : REPLY_COPY.composerTitleFor(first)}
      >
        {composer}
      </Section>
      <ReplyConfirmDialog
        open={state.phase === "confirming" || (sending && state.sendingFrom === "confirm")}
        sending={sending}
        recipient={enquiry.name}
        address={enquiry.email}
        subject={subject}
        status={enquiry.status}
        onKeepEditing={machine.keepEditing}
        onSend={() => void machine.sendConfirmed()}
      />
      <ReplyConflictDialog
        open={state.phase === "conflict" || (sending && state.sendingFrom === "conflict")}
        sending={sending}
        clientFirstName={first}
        newest={newestMessageDetails(enquiry, conflictId, now)}
        onKeepEditing={machine.keepEditing}
        onSendAnyway={() => void machine.sendAnyway()}
      />
      {/* Each announcement is a new element, so the same words are read again on the next send. */}
      <output aria-live="polite" className="sr-only" data-reply-live>
        {send.announcement ? (
          <span key={send.announcement.id}>{send.announcement.text}</span>
        ) : null}
      </output>
    </>
  );
}
