import type { ClerkBidLimitRefusal } from "@/features/saleroom/lib/clerk-bid-refusal";
import type { LargeBidCheck } from "@auction/domain";

/**
 * The state of a clerk's paddle and telephone bids that is not the form: the check waiting for a
 * yes, the refusal being shown, and which attempt each channel is on. Pure, like the bidder
 * dialog's `reduceBidDialog`; the hook keeps the send sequence (which is async) and dispatches.
 *
 * An attempt is one bid as the server would see it. It has one idempotency key, and the key is
 * kept for as long as the attempt is: a repeat press of the same bid (after an answer was lost)
 * carries the same key, so the API replays the bid instead of placing it twice. Each channel has
 * its own attempt, so a paddle bid's key can never be used for a telephone bid.
 */

export type ClerkBidChannel = "paddle" | "telephone";

/** A bid a limit or the lot refused, shown by its form until the clerk changes that bid. */
export type ClerkBidLimitRefusalState = {
  channel: ClerkBidChannel;
  lotId: string;
  /** "Paddle 142", or the telephone bidder's name. */
  bidder: string;
  amount: number;
} & (
  | { refusal: ClerkBidLimitRefusal; message?: undefined }
  /** A definite refusal that is not a limit: the server's own words. */
  | { refusal?: undefined; message: string }
);

/** A bid the clerk was asked about, waiting at its form until the clerk answers. */
export type ClerkBidCheckState = {
  channel: ClerkBidChannel;
  lotId: string;
  bidder: string;
  amount: number;
  check: LargeBidCheck;
};

export type ClerkBidEntryAttempt = {
  /** Counts changes to what will be sent on this channel. */
  attempt: number;
  /** The key of this attempt, once one has been made. */
  key: string | null;
};

export type ClerkBidEntryState = {
  lotId: string;
  limitRefusal: ClerkBidLimitRefusalState | null;
  check: ClerkBidCheckState | null;
  paddle: ClerkBidEntryAttempt;
  telephone: ClerkBidEntryAttempt;
};

export type ClerkBidEntryAction =
  | { type: "lot_changed"; lotId: string }
  /** The paddle, the line, the amount: what will be sent is no longer what a refusal or check was about. */
  | { type: "entry_changed"; channel: ClerkBidChannel }
  /** The key the hook made for this channel's attempt. Ignored when the attempt already has one. */
  | { type: "keyed"; channel: ClerkBidChannel; lotId: string; key: string }
  /** The check is shown before anything is sent: the same bid, so the same attempt and key. */
  | { type: "asked_check_before_send"; check: ClerkBidCheckState }
  /** The server asked for the check (or again): a definite answer, so the next send is a new attempt. */
  | { type: "asked_check"; check: ClerkBidCheckState }
  | { type: "send_started"; channel: ClerkBidChannel; lotId: string }
  | { type: "placed"; channel: ClerkBidChannel; lotId: string }
  | { type: "refused"; refusal: ClerkBidLimitRefusalState };

const FIRST_ATTEMPT: ClerkBidEntryAttempt = { attempt: 0, key: null };

export function initialClerkBidEntryState(lotId: string): ClerkBidEntryState {
  return {
    lotId,
    limitRefusal: null,
    check: null,
    paddle: FIRST_ATTEMPT,
    telephone: FIRST_ATTEMPT,
  };
}

function newAttempt(state: ClerkBidEntryState, channel: ClerkBidChannel): ClerkBidEntryState {
  return { ...state, [channel]: { attempt: state[channel].attempt + 1, key: null } };
}

function withoutChannel<T extends { channel: ClerkBidChannel }>(
  value: T | null,
  channel: ClerkBidChannel,
): T | null {
  return value?.channel === channel ? null : value;
}

export function reduceClerkBidEntry(
  state: ClerkBidEntryState,
  action: ClerkBidEntryAction,
): ClerkBidEntryState {
  switch (action.type) {
    case "lot_changed": {
      if (action.lotId === state.lotId) return state;
      // Everything about the old lot's bids is over, including a bid still on its way: its answer
      // carries the old lot and is dropped below.
      const next = initialClerkBidEntryState(action.lotId);
      return {
        ...next,
        paddle: { attempt: state.paddle.attempt + 1, key: null },
        telephone: { attempt: state.telephone.attempt + 1, key: null },
      };
    }
    case "entry_changed":
      return newAttempt(
        {
          ...state,
          limitRefusal: withoutChannel(state.limitRefusal, action.channel),
          check: withoutChannel(state.check, action.channel),
        },
        action.channel,
      );
    case "keyed":
      if (action.lotId !== state.lotId || state[action.channel].key !== null) return state;
      return { ...state, [action.channel]: { ...state[action.channel], key: action.key } };
    case "asked_check_before_send":
      if (action.check.lotId !== state.lotId) return state;
      return { ...state, limitRefusal: null, check: action.check };
    case "asked_check":
      if (action.check.lotId !== state.lotId) return state;
      return newAttempt(
        { ...state, limitRefusal: null, check: action.check },
        action.check.channel,
      );
    case "send_started":
      if (action.lotId !== state.lotId) return state;
      return { ...state, limitRefusal: null, check: null };
    case "placed":
      if (action.lotId !== state.lotId) return state;
      return newAttempt(state, action.channel);
    case "refused":
      if (action.refusal.lotId !== state.lotId) return state;
      // A refusal is a definite answer: nothing was placed, so there is nothing a key could replay.
      return newAttempt({ ...state, limitRefusal: action.refusal }, action.refusal.channel);
  }
}
