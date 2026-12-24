"use client";

import {
  type ReplyDraftMachine,
  type ReplyDraftState,
  createReplyDraftMachine,
} from "@/lib/admin/enquiries/reply-draft-machine";
import { readReplyDraft, saveReplyDraft } from "@/lib/admin/enquiries/reply-draft.client";
import type { ReplySendPhase } from "@/lib/admin/enquiries/reply-send-machine";
import type { ReplyDraftView } from "@/lib/data/http/admin-enquiries.schema";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The calls the draft makes; injectable so the composer can be tested on its own. */
export type ReplyDraftActions = {
  save: typeof saveReplyDraft;
  read: typeof readReplyDraft;
};

export const REPLY_DRAFT_ACTIONS: ReplyDraftActions = {
  save: saveReplyDraft,
  read: readReplyDraft,
};

/** How often the "is writing a reply" line is refreshed while the page is in front. */
export const PRESENCE_CHECK_MS = 30_000;
/** How often the "saved 2 minutes ago" wording is worked out again. */
const CLOCK_TICK_MS = 30_000;

/** The current time, moved on while the page is open, so "saved 2 minutes ago" keeps up. */
export function useTickingNow(start: Date): Date {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export type UseReplyDraftInput = {
  enquiryId: string;
  /** What is in the box now. */
  text: string;
  phase: ReplySendPhase;
  /** Set for the one render after a reply was queued: the draft is gone, the box is new. */
  queued: boolean;
  /** Whether the composer is on screen: nothing is saved or checked otherwise. */
  active: boolean;
  /** What the page was opened with: the person's draft and who else is writing. */
  initial: ReplyDraftView | null;
  api?: ReplyDraftActions | undefined;
};

/**
 * Binds the draft machine to the composer: saves as the person types, saves what is pending when
 * the confirmation opens (so the send finds the draft as it will delete it), starts again after a
 * send, and keeps the list of colleagues who are writing up to date while the page is in front.
 */
export function useReplyDraft({
  enquiryId,
  text,
  phase,
  queued,
  active,
  initial,
  api = REPLY_DRAFT_ACTIONS,
}: UseReplyDraftInput): { state: ReplyDraftState; machine: ReplyDraftMachine } {
  const apiRef = useRef(api);
  apiRef.current = api;
  const [machine] = useState(() =>
    createReplyDraftMachine(
      { save: (body) => apiRef.current.save(enquiryId, body) },
      {
        body: initial?.draft?.body ?? "",
        savedAt: initial?.draft?.savedAt ?? null,
        others: initial?.others ?? [],
      },
    ),
  );
  const state = useSyncExternalStore(machine.subscribe, machine.getState, machine.getState);

  // Leaving the page, or the composer going away: what is still unsaved is sent on the way out.
  // The machine itself is not ended here: React runs this cleanup and the effect again in
  // development (StrictMode), and the machine has to go on saving afterwards.
  useEffect(() => {
    if (!active) return;
    const saveOnTheWayOut = () => {
      const body = machine.unsaved();
      if (body !== null)
        void apiRef.current.save(enquiryId, body, { keepalive: true }).catch(() => undefined);
    };
    window.addEventListener("pagehide", saveOnTheWayOut);
    return () => {
      window.removeEventListener("pagehide", saveOnTheWayOut);
      machine.cancelTimers();
      saveOnTheWayOut();
    };
  }, [machine, active, enquiryId]);

  useEffect(() => {
    if (!active) return;
    if (queued) {
      machine.reset();
      return;
    }
    // Typing only; while the dialogs are open or a send is on its way the text cannot change.
    if (phase === "editing") machine.edit(text);
    else if (phase === "confirming") void machine.flush();
  }, [machine, active, queued, phase, text]);

  useEffect(() => {
    if (!active) return;
    const check = async () => {
      if (document.visibilityState === "hidden") return;
      const result = await api.read(enquiryId).catch(() => null);
      if (result?.ok && result.data) machine.setOthers(result.data.others);
    };
    const id = window.setInterval(() => void check(), PRESENCE_CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [machine, active, api, enquiryId]);

  return { state, machine };
}
