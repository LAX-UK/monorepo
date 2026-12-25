import {
  type BidFailure,
  type BidMode,
  type LargeBidCheck,
  keepMaximum,
  largeBidCheckFromDetails,
} from "@auction/domain";

/**
 * Where the bid dialog is:
 * - `choosing`: the bidder is looking at the next bid or picking a maximum, ready to confirm;
 * - `submitting`: the bid is on its way and nothing can be changed;
 * - `placed`: the server accepted it and the dialog is about to close.
 * A failure never leaves `choosing`: the dialog stays open, says what happened and offers the way on.
 */
export type BidDialogPhase = "choosing" | "submitting" | "placed";

export type BidDialogState = {
  phase: BidDialogPhase;
  mode: BidMode;
  /** The next bid on screen. It only changes in front of the bidder, with a notice saying so. */
  shownNextBid: string;
  maximum: string | null;
  /** How a maximum is given: picked from the valid amounts, or typed and snapped to a step. */
  entry: "choose" | "type";
  typedText: string;
  /** The amount is far above what the lot is expected to make and waits for a second yes. */
  check: LargeBidCheck | null;
  failure: BidFailure | null;
  /** Counts changes to what will be sent. A retry of the same bid keeps the count, and so the key. */
  attempt: number;
  /** The bid on its way is a "Try again" of one that got no answer; the yes it holds stays out of sight. */
  resending: boolean;
};

export type BidDialogAction =
  | { type: "chose_mode"; mode: BidMode; ladder: readonly string[] }
  | { type: "chose_maximum"; maximum: string }
  | { type: "chose_entry"; entry: "choose" | "type" }
  | { type: "typed"; text: string }
  | { type: "asked_check"; check: LargeBidCheck }
  | { type: "changed_amount" }
  | { type: "submitted" }
  | { type: "placed" }
  | {
      type: "failed";
      failure: BidFailure;
      ladder: readonly string[];
      /** The request that failed carried a confirmation token. */
      sentToken?: boolean;
      /** The check the bidder said yes to, with the token the server gave for it. */
      check?: LargeBidCheck | null;
    }
  | { type: "price_moved"; nextBid: string; ladder: readonly string[] }
  | { type: "used_amount"; amount: string }
  | { type: "dismissed_notice" };

export function openBidDialog(input: {
  mode: BidMode;
  nextBid: string;
  ladder: readonly string[];
}): BidDialogState {
  return {
    phase: "choosing",
    mode: input.mode,
    shownNextBid: input.nextBid,
    maximum: keepMaximum(input.ladder, null),
    entry: "choose",
    typedText: "",
    check: null,
    failure: null,
    attempt: 0,
    resending: false,
  };
}

function changed(state: BidDialogState, patch: Partial<BidDialogState>): BidDialogState {
  // What was confirmed was one exact amount: any change to what will be sent ends the check.
  return { ...state, failure: null, check: null, ...patch, attempt: state.attempt + 1 };
}

/** The new next bid a refusal names, when it names one. */
function nextBidOf(failure: BidFailure): string | null {
  if (failure.kind === "moved") return failure.nextBid;
  if (failure.kind !== "refused") return null;
  return failure.refusal.code === "outbid_during_confirm"
    ? (failure.refusal.details.nextBidAmount ?? null)
    : null;
}

/** Pure, so every step of the dialog is a test. */
export function reduceBidDialog(state: BidDialogState, action: BidDialogAction): BidDialogState {
  switch (action.type) {
    case "chose_mode":
      if (state.phase !== "choosing" || action.mode === state.mode) return state;
      return changed(state, {
        mode: action.mode,
        maximum: keepMaximum(action.ladder, state.maximum),
      });
    case "chose_maximum":
      if (state.phase !== "choosing" || action.maximum === state.maximum) return state;
      return changed(state, { maximum: action.maximum });
    case "chose_entry":
      if (state.phase !== "choosing" || action.entry === state.entry) return state;
      return changed(state, { entry: action.entry });
    case "typed":
      if (state.phase !== "choosing") return state;
      return changed(state, { typedText: action.text });
    case "asked_check":
      return state.phase === "choosing" ? { ...state, check: action.check, failure: null } : state;
    case "changed_amount":
      // The check was for one amount; without it the next send is a different request, so a new key.
      return state.check ? { ...state, check: null, attempt: state.attempt + 1 } : state;
    case "submitted":
      return state.phase === "choosing"
        ? {
            ...state,
            phase: "submitting",
            resending: state.failure?.kind === "unreachable",
            failure: null,
          }
        : state;
    case "placed":
      return { ...state, phase: "placed", failure: null };
    case "failed": {
      const asked =
        action.failure.kind === "refused" && action.failure.refusal.code === "large_bid_confirm"
          ? largeBidCheckFromDetails(action.failure.refusal.details, action.sentToken === true)
          : null;
      // The server asks for the check (or asks again, the token having timed out): show it with
      // the token it gave, and send nothing until the bidder says yes to this amount.
      if (asked) {
        return {
          ...state,
          phase: "choosing",
          failure: null,
          check: asked,
          attempt: state.attempt + 1,
          resending: false,
        };
      }
      const nextBid = nextBidOf(action.failure);
      // The server names the new next bid; the dialog knows which one the bidder was looking at.
      const failure: BidFailure = nextBid
        ? { kind: "moved", seenNextBid: state.shownNextBid, nextBid }
        : action.failure;
      // Nothing the bidder pressed changes unless the notice says so; a dropped connection keeps
      // the attempt, so the retry carries the same key and cannot place the bid twice.
      const keepAttempt = action.failure.kind === "unreachable";
      return {
        ...state,
        phase: "choosing",
        resending: false,
        failure,
        // The yes (and the server's token for it) stays with a request that got no answer, so
        // trying again sends the same key and token and the server replays what it did.
        check: keepAttempt ? (action.check ?? state.check) : null,
        shownNextBid: nextBid ?? state.shownNextBid,
        maximum: nextBid ? keepMaximum(action.ladder, state.maximum) : state.maximum,
        attempt: keepAttempt ? state.attempt : state.attempt + 1,
      };
    }
    case "price_moved": {
      if (state.phase !== "choosing" || action.nextBid === state.shownNextBid) return state;
      return {
        ...state,
        failure: { kind: "moved", seenNextBid: state.shownNextBid, nextBid: action.nextBid },
        check: null,
        shownNextBid: action.nextBid,
        maximum: keepMaximum(action.ladder, state.maximum),
        attempt: state.attempt + 1,
      };
    }
    case "used_amount":
      if (state.phase !== "choosing") return state;
      if (state.mode === "maximum" && state.entry === "type") {
        return changed(state, { typedText: action.amount });
      }
      return state.mode === "maximum"
        ? changed(state, { maximum: action.amount })
        : changed(state, { shownNextBid: action.amount });
    case "dismissed_notice":
      return state.failure ? { ...state, failure: null } : state;
  }
}
