"use client";

import { openBidDialog, reduceBidDialog } from "@/lib/lot-page/bid-dialog/bid-dialog-state";
import {
  type BidDialogView,
  type BidDialogViewInput,
  buildBidDialogView,
} from "@/lib/lot-page/bid-dialog/bid-dialog-view";
import type { BidSubmitter } from "@/lib/lot-page/bid-dialog/bid-submitter";
import {
  type BidMode,
  type BuyersPremiumTerms,
  type LargeBidCheck,
  type NextBidLot,
  amountsWithinLimit,
  largeBidCheckFor,
  moneyEq,
  moneyGte,
  nextBidAmount,
  validBidAmounts,
} from "@auction/domain";
import type { Bid } from "@auction/types";
import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";

/** What a placed bid or maximum tells the page. */
export type PlacedBidResult = {
  mode: BidMode;
  /** The next bid that was placed, or the maximum that was set. */
  amount: string;
  bid: Bid | null;
  /** The lot's price when the maximum was set but did not take the lead. */
  outbidAt?: string;
};

export type UseBidDialogInput = {
  start: BidMode;
  modes: readonly BidMode[];
  /** The lot with its price as it is now; the next bid and the amounts to choose follow it. */
  lot: NextBidLot & { id: string };
  display: BidDialogViewInput["lot"];
  terms: BuyersPremiumTerms | null;
  agentLimitLeft: string | null;
  /** The lot's high estimate; a very large maximum is measured against it. */
  estimateHigh: string | null;
  accountName: string | null;
  scheduled: boolean;
  /** The lot is in an in-room-only sale; the maximum is an absentee bid, never a live one. */
  inRoom?: boolean | undefined;
  /** The dialog was opened to change an absentee bid the bidder already holds. */
  changing?: boolean | undefined;
  legalEntityId: string | null;
  submitter: BidSubmitter;
  format: BidDialogViewInput["format"];
  onPlaced: (result: PlacedBidResult) => void;
  newKey?: () => string;
};

export type BidDialogController = {
  view: BidDialogView;
  chooseMode: (mode: BidMode) => void;
  chooseMaximum: (maximum: string) => void;
  chooseEntry: (entry: "choose" | "type") => void;
  typeMaximum: (text: string) => void;
  /** "Change amount" in the check: back to the amount, which is chosen again. */
  changeAmount: () => void;
  /** Clears a notice that asked for a different amount. */
  dismissNotice: () => void;
  applyAmount: (amount: string) => void;
  confirm: () => void;
  mode: BidMode;
  submitting: boolean;
};

/**
 * The bid dialog's behaviour: the choices, the live price moving under the bidder, the
 * confirmation and what happens on each answer. It shows a changed amount to the bidder before
 * anything is sent, and keeps one idempotency key for as long as the bid being sent is unchanged.
 */
export function useBidDialog(input: UseBidDialogInput): BidDialogController {
  const { lot, agentLimitLeft, submitter, onPlaced, newKey = () => crypto.randomUUID() } = input;
  const nextBid = nextBidAmount(lot);
  const liveLadder = useMemo(
    () => amountsWithinLimit(validBidAmounts(lot), agentLimitLeft),
    [lot, agentLimitLeft],
  );
  const [state, dispatch] = useReducer(reduceBidDialog, undefined, () =>
    openBidDialog({ mode: input.start, nextBid, ladder: liveLadder }),
  );

  // The bidder is told when the price moves while they look; it is never changed silently.
  const lastLiveNextBid = useRef(nextBid);
  useEffect(() => {
    if (lastLiveNextBid.current === nextBid) return;
    lastLiveNextBid.current = nextBid;
    dispatch({ type: "price_moved", nextBid, ladder: liveLadder });
  }, [nextBid, liveLadder]);

  // Never offer a maximum below the next bid the bidder is looking at.
  const ladder = useMemo(
    () => liveLadder.filter((amount) => moneyGte(amount, state.shownNextBid)),
    [liveLadder, state.shownNextBid],
  );

  const view = buildBidDialogView({
    state,
    lot: input.display,
    ladder,
    modes: input.modes,
    terms: input.terms,
    agentLimitLeft,
    pricing: { lot, estimateHigh: input.estimateHigh },
    accountName: input.accountName,
    scheduled: input.scheduled,
    inRoom: input.inRoom,
    changing: input.changing,
    format: input.format,
  });

  const keyRef = useRef<{ attempt: number; key: string } | null>(null);
  const keyFor = useCallback(
    (attempt: number): string => {
      if (keyRef.current?.attempt !== attempt) keyRef.current = { attempt, key: newKey() };
      return keyRef.current.key;
    },
    [newKey],
  );

  const stateRef = useRef(state);
  stateRef.current = state;

  const submit = useCallback(async () => {
    const current = stateRef.current;
    if (current.phase !== "choosing" || view.confirm.kind === "none") return;
    if (view.confirm.kind === "disabled") return;
    const amount = current.mode === "maximum" ? view.amount : current.shownNextBid;
    if (amount === null) return;
    // A yes is about one exact amount: a check for any other amount is dropped and worked out again.
    let check = current.check;
    // Dropping the check is a change to what is sent, so it is a new attempt and a new key.
    let attempt = current.attempt;
    if (check && !moneyEq(check.amount, amount)) {
      check = null;
      attempt += 1;
      dispatch({ type: "changed_amount" });
    }
    // An amount far above the estimate is checked with the bidder before anything is sent. The
    // server asks again for itself (with a token), so this only shows the check without a round trip.
    if (check === null) {
      const asked = largeBidCheckFor({
        amount,
        nextBid: current.shownNextBid,
        startingPrice: lot.startingPrice,
        estimateHigh: input.estimateHigh,
      });
      if (asked) {
        dispatch({ type: "asked_check", check: asked });
        return;
      }
    }
    dispatch({ type: "submitted" });
    const submission = {
      lotId: lot.id,
      mode: current.mode,
      amount: current.shownNextBid,
      maximum: current.mode === "maximum" ? view.amount : null,
      seenNextBid: current.shownNextBid,
      scheduled: input.scheduled,
      legalEntityId: input.legalEntityId,
    };
    // One attempt, one key: the resend with the server's token carries the key of the first send, so
    // a lost answer is replayed by the server instead of asking for a second yes.
    const idempotencyKey = keyFor(attempt);
    const token = check?.token ?? undefined;
    /** The check to keep if the answer never arrives: it holds the token the resend carried. */
    let keptCheck: LargeBidCheck | null = check;
    let outcome = await submitter.submit({
      ...submission,
      idempotencyKey,
      largeBidConfirmation: token,
    });
    // The bidder said yes to this amount here, and the server asks for its token: hand it over once,
    // when it names the same amount, so one yes is one yes.
    const asked = !outcome.ok ? outcome.failure : null;
    if (
      asked?.kind === "refused" &&
      asked.refusal.code === "large_bid_confirm" &&
      check !== null &&
      token === undefined
    ) {
      const { confirmationToken, amount: askedAmount } = asked.refusal.details;
      if (confirmationToken && askedAmount && moneyEq(askedAmount, check.amount)) {
        keptCheck = { ...check, token: confirmationToken };
        outcome = await submitter.submit({
          ...submission,
          idempotencyKey,
          largeBidConfirmation: confirmationToken,
        });
      }
    }
    if (outcome.ok) {
      dispatch({ type: "placed" });
      onPlaced({
        mode: current.mode,
        amount,
        bid: outcome.bid,
        ...(outcome.outbid ? { outbidAt: outcome.outbid.currentPrice } : {}),
      });
      return;
    }
    dispatch({
      type: "failed",
      failure: outcome.failure,
      ladder,
      sentToken: keptCheck?.token != null,
      check: keptCheck,
    });
  }, [
    view.confirm.kind,
    view.amount,
    submitter,
    lot.id,
    keyFor,
    lot.startingPrice,
    input.estimateHigh,
    input.scheduled,
    input.legalEntityId,
    ladder,
    onPlaced,
  ]);

  return {
    view,
    mode: state.mode,
    submitting: state.phase === "submitting" || state.phase === "placed",
    chooseMode: useCallback((mode) => dispatch({ type: "chose_mode", mode, ladder }), [ladder]),
    chooseEntry: useCallback((entry) => dispatch({ type: "chose_entry", entry }), []),
    typeMaximum: useCallback((text) => dispatch({ type: "typed", text }), []),
    dismissNotice: useCallback(() => dispatch({ type: "dismissed_notice" }), []),
    changeAmount: useCallback(() => dispatch({ type: "changed_amount" }), []),
    chooseMaximum: useCallback((maximum) => dispatch({ type: "chose_maximum", maximum }), []),
    applyAmount: useCallback((amount) => dispatch({ type: "used_amount", amount }), []),
    confirm: () => void submit(),
  };
}
