"use client";

import {
  retryEnquiryReplyAction,
  sendEnquiryReplyAction,
} from "@/lib/actions/admin/admin-enquiry-replies";
import { REPLY_COPY, replyStatusAnnouncement } from "@/lib/admin/enquiries/enquiry-reply-copy";
import { clientFirstName, newestMessageId } from "@/lib/admin/enquiries/enquiry-reply-thread";
import {
  type ReplySendFailure,
  createReplySendMachine,
} from "@/lib/admin/enquiries/reply-send-machine";
import { classifyReplyFailure } from "@/lib/admin/enquiries/reply-send-machine";
import type { EnquiryView } from "@/lib/data/http/admin-enquiries.schema";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { staffMessageItemId } from "./reply-thread";

/** The server actions the composer calls; injectable so the flow can be tested on its own. */
export type EnquiryReplyActions = {
  send: typeof sendEnquiryReplyAction;
  retry: typeof retryEnquiryReplyAction;
};

const SERVER_ACTIONS: EnquiryReplyActions = {
  send: sendEnquiryReplyAction,
  retry: retryEnquiryReplyAction,
};

type ThreadFacts = Pick<EnquiryView, "id" | "name" | "replies" | "staffReplies">;

/** Something said aloud through the page's live region. Each one is new, even with the same words. */
export type Announcement = { id: number; text: string };

/**
 * Binds the send state machine to the page: gives it the server action and the thread as it now
 * is, and when a reply is queued refreshes the page, says so aloud and names the new message so
 * focus can move to it. Everything about how a send goes lives in the machine.
 */
export function useReplySend(
  enquiry: ThreadFacts,
  api: EnquiryReplyActions = SERVER_ACTIONS,
  initialText = "",
  beforeSend?: () => Promise<void>,
) {
  const router = useRouter();
  const latest = useRef({ enquiry, api, beforeSend });
  latest.current = { enquiry, api, beforeSend };

  const [machine] = useState(() =>
    createReplySendMachine(
      {
        send: (input) => latest.current.api.send(latest.current.enquiry.id, input),
        newMessageId: () => crypto.randomUUID(),
        lastSeenMessageId: () => newestMessageId(latest.current.enquiry),
        beforeSend: async () => {
          await latest.current.beforeSend?.();
        },
      },
      initialText,
    ),
  );
  const state = useSyncExternalStore(machine.subscribe, machine.getState, machine.getState);

  // What was said aloud, and the message focus should move to once the refreshed thread shows it.
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const announce = useCallback((text: string) => {
    setAnnouncement((previous) => ({ id: (previous?.id ?? 0) + 1, text }));
  }, []);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);

  const { queuedMessageId } = state;
  useEffect(() => {
    if (!queuedMessageId) return;
    announce(REPLY_COPY.queued);
    setFocusTarget(staffMessageItemId(queuedMessageId));
    router.refresh();
    machine.acknowledgeQueued();
  }, [queuedMessageId, machine, router, announce]);

  // The thread moved under the person (closed, erased, access withdrawn), or an earlier version of
  // this reply was already queued: show the thread as it now is.
  const failureKind = state.failure?.kind;
  useEffect(() => {
    if (
      failureKind === "closed" ||
      failureKind === "erased" ||
      failureKind === "forbidden" ||
      failureKind === "already_sent"
    ) {
      router.refresh();
    }
  }, [failureKind, router]);

  // Someone wrote after the person began: the page brings the new message in, so the conflict
  // dialog can quote it. Until it arrives the dialog says only that someone wrote.
  const { conflict } = state;
  useEffect(() => {
    if (conflict) router.refresh();
  }, [conflict, router]);

  const retry = useReplyRetry(enquiry.id, latest, announce);
  useAnnounceStatusChanges(enquiry, announce);

  return {
    state,
    machine,
    announcement,
    announce,
    focusTarget,
    clearFocusTarget: useCallback(() => setFocusTarget(null), []),
    retry,
  };
}

/** Try again on a reply whose email was not sent: one at a time, with its own failure. */
function useReplyRetry(
  enquiryId: string,
  latest: { current: { api: EnquiryReplyActions } },
  announce: (message: string) => void,
) {
  const router = useRouter();
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ReplySendFailure | null>(null);

  const retry = useCallback(
    async (replyId: string) => {
      if (retryingId) return;
      setRetryingId(replyId);
      setFailure(null);
      try {
        const result = await latest.current.api.retry(enquiryId, replyId);
        if (result.ok) {
          announce(REPLY_COPY.retryQueued);
          router.refresh();
        } else {
          setFailure(classifyReplyFailure(result));
          // The reply may have been sent or changed meanwhile: show it as it is.
          router.refresh();
        }
      } catch {
        setFailure({ kind: "network" });
      } finally {
        setRetryingId(null);
      }
    },
    [enquiryId, latest, announce, retryingId, router],
  );

  return { retryingId, failure, retry, clearFailure: () => setFailure(null) };
}

/**
 * Says aloud, once, that a reply did not reach the client: when a reply that the page has been
 * showing becomes Bounced or Not sent, or a new one appears that way after a refresh. What was
 * already on the page when it opened is not announced; the banner above the thread says it.
 */
function useAnnounceStatusChanges(enquiry: ThreadFacts, announce: (text: string) => void) {
  const seen = useRef<Map<string, string> | null>(null);
  const first = clientFirstName(enquiry);
  const { staffReplies } = enquiry;
  useEffect(() => {
    const previous = seen.current;
    seen.current = new Map(staffReplies.map((reply) => [reply.id, reply.status]));
    if (!previous) return;
    for (const reply of staffReplies) {
      if (previous.get(reply.id) === reply.status) continue;
      const text = replyStatusAnnouncement(reply.status, first);
      if (text) announce(text);
    }
  }, [staffReplies, first, announce]);
}
