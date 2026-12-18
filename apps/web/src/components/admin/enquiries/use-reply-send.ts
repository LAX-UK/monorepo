"use client";

import {
  retryEnquiryReplyAction,
  sendEnquiryReplyAction,
} from "@/lib/actions/admin/admin-enquiry-replies";
import { REPLY_COPY } from "@/lib/admin/enquiries/enquiry-reply-copy";
import { newestMessageId } from "@/lib/admin/enquiries/enquiry-reply-thread";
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

type ThreadFacts = Pick<EnquiryView, "id" | "replies" | "staffReplies">;

/**
 * Binds the send state machine to the page: gives it the server action and the thread as it now
 * is, and when a reply is queued refreshes the page, says so aloud and names the new message so
 * focus can move to it. Everything about how a send goes lives in the machine.
 */
export function useReplySend(enquiry: ThreadFacts, api: EnquiryReplyActions = SERVER_ACTIONS) {
  const router = useRouter();
  const latest = useRef({ enquiry, api });
  latest.current = { enquiry, api };

  const [machine] = useState(() =>
    createReplySendMachine({
      send: (input) => latest.current.api.send(latest.current.enquiry.id, input),
      newMessageId: () => crypto.randomUUID(),
      lastSeenMessageId: () => newestMessageId(latest.current.enquiry),
    }),
  );
  const state = useSyncExternalStore(machine.subscribe, machine.getState, machine.getState);

  // What was said aloud, and the message focus should move to once the refreshed thread shows it.
  const [announcement, setAnnouncement] = useState("");
  const [focusTarget, setFocusTarget] = useState<string | null>(null);

  const { queuedMessageId } = state;
  useEffect(() => {
    if (!queuedMessageId) return;
    setAnnouncement(REPLY_COPY.queued);
    setFocusTarget(staffMessageItemId(queuedMessageId));
    router.refresh();
    machine.acknowledgeQueued();
  }, [queuedMessageId, machine, router]);

  // The thread moved under the person (closed, erased, access withdrawn): show it as it now is.
  const failureKind = state.failure?.kind;
  useEffect(() => {
    if (failureKind === "closed" || failureKind === "erased" || failureKind === "forbidden") {
      router.refresh();
    }
  }, [failureKind, router]);

  const retry = useReplyRetry(enquiry.id, latest, (message) => setAnnouncement(message));

  return {
    state,
    machine,
    announcement,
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
