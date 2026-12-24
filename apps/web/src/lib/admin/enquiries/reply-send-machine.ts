import type { ActionResult } from "@/lib/forms/form-result";
import { replyTextProblem } from "./enquiry-reply-thread";

/**
 * The life of one reply being sent, with no screen in it. The text is kept in every state; the
 * id of the send is made once per composed reply and reused until the reply is queued, so a
 * second try after a network failure queues one email, never two. Components only read the state
 * and call the actions.
 */

/** Why a send did not go through, in the terms the screen speaks. */
export type ReplySendFailure =
  | { kind: "validation"; message: string }
  /** 403: the person may no longer reply; the composer turns view only. */
  | { kind: "forbidden" }
  | { kind: "closed" }
  | { kind: "erased" }
  | { kind: "rate_limited" }
  /** The network or the server failed: nothing is known to be queued. Try again with the same id. */
  | { kind: "network" }
  | { kind: "not_found" }
  /**
   * 409 `message_id_in_use`: an earlier try with this id was committed, with other words. The
   * reply is on the thread; sending again would email the client twice.
   */
  | { kind: "already_sent" }
  /** 409 `reply_not_retryable` on Try again: the API will not send that reply again. */
  | { kind: "retry_not_allowed" }
  | { kind: "other" };

export type ReplySendPhase = "editing" | "confirming" | "sending" | "conflict";

/** What started the send that is on its way, so the right dialog stays open and shows it working. */
export type ReplySendSource = "confirm" | "conflict" | "retry";

export type ReplySendState = {
  /** What the person typed. Never cleared by a failure. */
  text: string;
  phase: ReplySendPhase;
  /** Set while `sending`. */
  sendingFrom: ReplySendSource | null;
  /** The id of this send; null until the first try, and again once it was queued. */
  messageId: string | null;
  failure: ReplySendFailure | null;
  /** Set in `conflict`: the newest message now on the thread, as the API names it. */
  conflict: { newestMessageId: string | null } | null;
  /** Set once the reply was queued, until the screen has said so. */
  queuedMessageId: string | null;
};

export type ReplySendInput = {
  messageId: string;
  lastSeenMessageId: string | null;
  body: string;
};

export type ReplySendOutcome = ActionResult<{ messageId: string; replayed: boolean }>;

export type ReplySendDeps = {
  send: (input: ReplySendInput) => Promise<ReplySendOutcome>;
  /** A new id for a send: a UUID. */
  newMessageId: () => string;
  /** The newest message the person can see on the thread now. */
  lastSeenMessageId: () => string | null;
  /** Runs before each send goes out and is waited for (the draft is settled, so it cannot come back). */
  beforeSend?: () => Promise<void>;
};

/** What the API's answer to a failed send means for the screen. Shared with "Try again". */
export function classifyReplyFailure(
  result: Extract<ReplySendOutcome, { ok: false }>,
): ReplySendFailure {
  const { status, errorCode } = result;
  if (status === 400) return { kind: "validation", message: result.error };
  if (status === 403) return { kind: "forbidden" };
  if (status === 404) return { kind: "not_found" };
  if (status === 429) return { kind: "rate_limited" };
  if (status === 409) {
    if (errorCode === "enquiry_closed") return { kind: "closed" };
    if (errorCode === "enquiry_erased") return { kind: "erased" };
    if (errorCode === "message_id_in_use") return { kind: "already_sent" };
    if (errorCode === "reply_not_retryable") return { kind: "retry_not_allowed" };
    return { kind: "other" };
  }
  // No status at all (the call never got an answer), or the server failed: nothing is known to
  // be queued, and the same id makes a second try safe.
  if (status === undefined || status >= 500) return { kind: "network" };
  return { kind: "other" };
}

/** The newest message the API named when it refused a send because the thread changed. */
function conflictOf(result: Extract<ReplySendOutcome, { ok: false }>): string | null | undefined {
  if (result.status !== 409 || result.errorCode !== "thread_changed") return undefined;
  const newest = result.meta?.newestMessageId;
  return typeof newest === "string" ? newest : null;
}

const INITIAL: ReplySendState = {
  text: "",
  phase: "editing",
  sendingFrom: null,
  messageId: null,
  failure: null,
  conflict: null,
  queuedMessageId: null,
};

export type ReplySendMachine = ReturnType<typeof createReplySendMachine>;

export function createReplySendMachine(deps: ReplySendDeps, initialText = "") {
  let state: ReplySendState = { ...INITIAL, text: initialText };
  let inFlight = false;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<ReplySendState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  async function attempt(lastSeenMessageId: string | null, source: ReplySendSource): Promise<void> {
    if (inFlight) return;
    inFlight = true;
    const messageId = state.messageId ?? deps.newMessageId();
    set({ phase: "sending", sendingFrom: source, messageId, failure: null, conflict: null });
    let outcome: ReplySendOutcome;
    try {
      await deps.beforeSend?.().catch(() => undefined);
      outcome = await deps.send({ messageId, lastSeenMessageId, body: state.text });
    } catch {
      outcome = { ok: false, error: "The call failed" };
    } finally {
      inFlight = false;
    }
    if (outcome.ok) {
      // Queued: the next reply is a new one, with its own id. The text goes only now.
      set({
        text: "",
        phase: "editing",
        sendingFrom: null,
        messageId: null,
        failure: null,
        conflict: null,
        queuedMessageId: outcome.data?.messageId ?? messageId,
      });
      return;
    }
    const newest = conflictOf(outcome);
    if (newest !== undefined) {
      set({ phase: "conflict", sendingFrom: null, conflict: { newestMessageId: newest } });
      return;
    }
    const failure = classifyReplyFailure(outcome);
    // An id taken by another send is not ours to reuse: the next try makes a new one.
    const idTaken = outcome.status === 409 && outcome.errorCode === "message_id_in_use";
    set({ phase: "editing", sendingFrom: null, failure, ...(idTaken ? { messageId: null } : {}) });
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Typing. Clears a failure that was about the old text. */
    setText(text: string) {
      if (state.phase === "sending") return;
      // Losing access, and an earlier version already sent, stay true whatever is typed next.
      const stale =
        state.failure &&
        state.failure.kind !== "forbidden" &&
        state.failure.kind !== "already_sent";
      set({ text, ...(stale ? { failure: null } : {}) });
    },

    /** Send reply, or Ctrl/Cmd+Enter: checks the text and asks to confirm. Never sends. */
    requestSend() {
      if (state.phase !== "editing") return;
      const problem = replyTextProblem(state.text);
      if (problem) {
        set({ failure: { kind: "validation", message: problem } });
        return;
      }
      set({ phase: "confirming", failure: null });
    },

    /** Keep editing, from the confirmation or the conflict dialog. */
    keepEditing() {
      if (state.phase === "confirming" || state.phase === "conflict") {
        set({ phase: "editing", conflict: null });
      }
    },

    /** Send reply in the confirmation dialog. */
    async sendConfirmed() {
      if (state.phase !== "confirming") return;
      await attempt(deps.lastSeenMessageId(), "confirm");
    },

    /** Send anyway in the conflict dialog: against the thread as the API now says it is. */
    async sendAnyway() {
      if (state.phase !== "conflict") return;
      await attempt(state.conflict?.newestMessageId ?? null, "conflict");
    },

    /** Try again after a network failure: the same text, the same id. */
    async tryAgain() {
      if (state.phase !== "editing" || state.failure?.kind !== "network") return;
      await attempt(deps.lastSeenMessageId(), "retry");
    },

    /**
     * Something other than a send learned the person may not write any more (the draft was
     * refused): the composer answers as it does to a refused send, and any dialog closes.
     */
    refuse(failure: Extract<ReplySendFailure, { kind: "forbidden" | "closed" | "erased" }>) {
      if (state.phase === "sending" || state.failure?.kind === failure.kind) return;
      set({ phase: "editing", sendingFrom: null, conflict: null, failure });
    },

    dismissFailure() {
      if (state.failure) set({ failure: null });
    },

    /** The screen has said "Reply queued". */
    acknowledgeQueued() {
      if (state.queuedMessageId) set({ queuedMessageId: null });
    },
  };
}
