import type { ReplyDraftPresence, ReplyDraftView } from "@/lib/data/http/admin-enquiries.schema";
import type { ActionResult } from "@/lib/forms/form-result";

/**
 * The life of one person's saved draft, with no screen in it. The text is saved a second after
 * typing stops. A save that fails never stops the typing: the draft is marked not saved and tried
 * again, slower each time, and any new text tries at once. Only one save is on its way at a time,
 * and the last text typed is always the one that ends up kept.
 */

/** Idle until there is something to say; the rest are the words the composer shows. */
export type ReplyDraftStatus = "idle" | "saving" | "saved" | "not_saved";

export type ReplyDraftState = {
  status: ReplyDraftStatus;
  /** When the server last stored this person's draft (ISO time); null before the first save. */
  savedAt: string | null;
  /** Colleagues who have a reply started, as the last answer said. */
  others: ReplyDraftPresence[];
};

export type ReplyDraftDeps = {
  save: (body: string) => Promise<ActionResult<ReplyDraftView>>;
  /** Quiet time after typing before a save. */
  debounceMs?: number;
  /** Waits before each retry of a failed save; the last one repeats. */
  retryDelaysMs?: readonly number[];
};

export const REPLY_DRAFT_DEBOUNCE_MS = 1000;
export const REPLY_DRAFT_RETRY_DELAYS_MS = [2000, 5000, 15_000, 30_000] as const;

/** A refusal that will not change by trying again: the person lost access, or the enquiry closed. */
const isFinal = (result: Extract<ActionResult<unknown>, { ok: false }>) =>
  result.status === 400 || result.status === 403 || result.status === 404 || result.status === 409;

export type ReplyDraftMachine = ReturnType<typeof createReplyDraftMachine>;

export function createReplyDraftMachine(
  deps: ReplyDraftDeps,
  initial: { body: string; savedAt: string | null; others: ReplyDraftPresence[] },
) {
  const debounceMs = deps.debounceMs ?? REPLY_DRAFT_DEBOUNCE_MS;
  const retryDelays = deps.retryDelaysMs ?? REPLY_DRAFT_RETRY_DELAYS_MS;
  let state: ReplyDraftState = {
    status: initial.body.trim() ? "saved" : "idle",
    savedAt: initial.body.trim() ? initial.savedAt : null,
    others: initial.others,
  };
  // What the server holds for this person, and what they have typed since.
  let stored = initial.body;
  let latest = initial.body;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let failures = 0;
  let stopped = false;
  // Bumped by `reset`, so a save that was on its way when the reply was sent is ignored.
  let generation = 0;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<ReplyDraftState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const cancelTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const schedule = (delayMs: number) => {
    cancelTimer();
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, delayMs);
  };

  async function saveOnce(): Promise<void> {
    const body = latest;
    const mine = generation;
    let outcome: Awaited<ReturnType<ReplyDraftDeps["save"]>>;
    try {
      outcome = await deps.save(body);
    } catch {
      outcome = { ok: false, error: "The call failed" };
    }
    if (stopped || mine !== generation) return;
    if (outcome.ok) {
      failures = 0;
      stored = body;
      const view = outcome.data;
      const kept = view?.draft ?? null;
      set({
        others: view?.others ?? state.others,
        savedAt: kept?.savedAt ?? null,
        // Typed again while this save was on its way: the next one is already due.
        status: latest !== stored ? "saving" : kept ? "saved" : "idle",
      });
      if (latest !== stored) schedule(debounceMs);
      return;
    }
    set({ status: "not_saved" });
    // Without a retry the text is still safe on the page; a refusal that will not change says so.
    if (isFinal(outcome)) return;
    schedule(retryDelays[Math.min(failures, retryDelays.length - 1)] ?? 30_000);
    failures += 1;
  }

  /** Saves what was typed now, unless the server already holds it. Resolves when it is done. */
  async function flush(): Promise<void> {
    cancelTimer();
    if (running) {
      await running;
      // Typed while that save was on its way: the loop below takes it on.
    }
    if (stopped || latest === stored) return;
    running = saveOnce().finally(() => {
      running = null;
    });
    await running;
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** The text in the box changed (or was set): save it after a quiet second. */
    edit(text: string) {
      if (stopped) return;
      latest = text;
      if (text === stored) {
        // Back to what the server holds: nothing to save, and nothing unsaved to warn about.
        if (!running) {
          cancelTimer();
          set({
            status: state.status === "not_saved" ? (text.trim() ? "saved" : "idle") : state.status,
          });
        }
        return;
      }
      failures = 0;
      // A draft that is not saving stays marked so while typing goes on; the next try may fix it.
      if (!running && state.status !== "not_saved") set({ status: "saving" });
      schedule(debounceMs);
    },

    /** Save now (the confirmation is open): resolves once the server holds what is on the page. */
    flush,

    /** The reply was sent and the server deleted the draft: start again from nothing. */
    reset() {
      cancelTimer();
      generation += 1;
      failures = 0;
      stored = "";
      latest = "";
      set({ status: "idle", savedAt: null });
    },

    /** A colleague check-in: who else is writing now. */
    setOthers(others: ReplyDraftPresence[]) {
      set({ others });
    },

    dispose() {
      stopped = true;
      cancelTimer();
      listeners.clear();
    },
  };
}
