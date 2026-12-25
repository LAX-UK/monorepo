"use client";

import { bidIncrementOptions, validateBidAmount } from "@/features/saleroom/lib/bid-entry";
import {
  clerkBidCheckBeforeSend,
  clerkBidCheckFromAnswer,
  poundsToMoneyString,
} from "@/features/saleroom/lib/clerk-bid-check";
import {
  type ClerkBidChannel,
  type ClerkBidCheckState,
  type ClerkBidLimitRefusalState,
  initialClerkBidEntryState,
  reduceClerkBidEntry,
} from "@/features/saleroom/lib/clerk-bid-entry-state";
import {
  type ClerkBidLimitRefusal,
  genericCeilingRefusalMessage,
  isDefiniteBidRefusalCode,
  readClerkBidLimitRefusal,
} from "@/features/saleroom/lib/clerk-bid-refusal";
import { CLERK_BID_REFUSAL_COPY } from "@/features/saleroom/lib/clerk-command-copy";
import {
  clerkPlacePaddleBid,
  clerkPlaceTelephoneBid,
} from "@/features/saleroom/lib/clerk-commands.client";
import {
  ClerkRoomRecheckContext,
  settleUnknownOutcome,
} from "@/features/saleroom/lib/clerk-room-recheck";
import {
  type PaddleRegistrationValidator,
  type SaleroomRegisteredPaddle,
  createPaddleRegistrationValidator,
  createPaddleRosterLookup,
} from "@/features/saleroom/lib/paddle-roster-validation";
import type { ClerkBidEntryState } from "@/features/saleroom/types/staff-saleroom.vm";
import type { AdminTelephoneBookingRow } from "@/lib/data/http/admin.server";
import { notify } from "@/lib/ui/notify";
import { type LargeBidCheck, moneyEq, nextBidAmount } from "@auction/domain";
import type { LotAuctionType } from "@auction/types";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useTransition,
} from "react";

export type { ClerkBidChannel, ClerkBidCheckState, ClerkBidLimitRefusalState };

export type ClerkBidActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      refusal?: ClerkBidLimitRefusal | null;
      /** The server asks the clerk to check this amount, and gives its token for it. */
      check?: LargeBidCheck | null;
      /** The API refused the bid outright with a code the console knows: nothing was placed. */
      definite?: boolean;
    };

/** What goes with a bid beyond its amount: the server's token, and the key of this attempt. */
type BidSending = {
  idempotencyKey: string;
  largeBidConfirmation?: string | undefined;
};

export type PlacePaddleBidFn = (
  input: {
    saleId: string;
    lotId: string;
    paddleNumber: number;
    amount: number;
  } & BidSending,
) => Promise<ClerkBidActionResult>;

export type PlaceTelephoneBidFn = (
  input: {
    lotId: string;
    buyerUserId: string;
    buyerLegalEntityId: string;
    amount: number;
    telephoneBookingId: string;
  } & BidSending,
) => Promise<ClerkBidActionResult>;

type Options<T extends SaleroomRegisteredPaddle = SaleroomRegisteredPaddle> = {
  saleId: string;
  currentLotId: string;
  liveCurrentPrice: string;
  minBidIncrement: string;
  /** With the high estimate, lets the console ask for the check before the first send. */
  startingPrice?: string | null | undefined;
  estimateHigh?: string | null | undefined;
  /** With the starting price, gives the lot's next bid by the server's own rule (`nextBidAmount`). */
  auctionType?: LotAuctionType | undefined;
  /** Called once a bid sent after the clerk's yes has settled and its check is gone: the console returns focus to the amount. */
  onConfirmedSettled?: (channel: ClerkBidChannel) => void;
  telephoneBookings: AdminTelephoneBookingRow[];
  paddleRoster?: readonly T[];
  validatePaddleRegistration?: PaddleRegistrationValidator;
  placePaddleBid?: PlacePaddleBidFn;
  placeTelephoneBid?: PlaceTelephoneBidFn;
  /** Test seam: makes the idempotency key of a bid. */
  newKey?: () => string;
};

/** What the clerk console makes of a refused bid: the limit, or the check the server asks for. */
function failedBid(
  result: Extract<Awaited<ReturnType<typeof clerkPlacePaddleBid>>, { ok: false }>,
  sentToken: boolean,
): ClerkBidActionResult {
  const details = result.meta?.details;
  return {
    ok: false,
    error: genericCeilingRefusalMessage(result.errorCode) ?? result.error,
    refusal: readClerkBidLimitRefusal(result.meta?.refusal, result.errorCode, details),
    definite: isDefiniteBidRefusalCode(result.errorCode),
    check: clerkBidCheckFromAnswer(result.errorCode, details, sentToken),
  };
}

const defaultPlacePaddleBid: PlacePaddleBidFn = async (input) => {
  const result = await clerkPlacePaddleBid(input);
  return result.ok ? { ok: true } : failedBid(result, input.largeBidConfirmation !== undefined);
};

const defaultPlaceTelephoneBid: PlaceTelephoneBidFn = async (input) => {
  const result = await clerkPlaceTelephoneBid(input);
  return result.ok ? { ok: true } : failedBid(result, input.largeBidConfirmation !== undefined);
};

const PADDLE_BID_TOAST = "clerk-paddle-bid";
const TELEPHONE_BID_TOAST = "clerk-telephone-bid";

function clerkPaddleStorageKey(saleId: string) {
  return `saleroom-clerk-paddle:${saleId}`;
}

export function useClerkBidEntry<T extends SaleroomRegisteredPaddle = SaleroomRegisteredPaddle>({
  saleId,
  currentLotId,
  liveCurrentPrice,
  minBidIncrement,
  startingPrice = null,
  estimateHigh = null,
  auctionType,
  onConfirmedSettled,
  telephoneBookings,
  paddleRoster = [],
  validatePaddleRegistration: validatePaddleRegistrationOverride,
  placePaddleBid = defaultPlacePaddleBid,
  placeTelephoneBid = defaultPlaceTelephoneBid,
  newKey = () => crypto.randomUUID(),
}: Options<T>) {
  const [state, setState] = useState<ClerkBidEntryState>({
    paddleNumber: "",
    paddleAmount: "",
    telephoneAmount: "",
    bookingId: "",
  });
  const [pending, startTransition] = useTransition();
  // The check, the refusal and each channel's attempt (and so its idempotency key) live in a pure
  // reducer. A refusal is a definite answer: nothing was placed. It stays by its form until the
  // clerk changes that bid, places another or the lot moves on. Clearing it when a bid is placed
  // means a repeat refusal mounts a fresh alert, so screen readers announce it again.
  const [entry, dispatch] = useReducer(
    reduceClerkBidEntry,
    currentLotId,
    initialClerkBidEntryState,
  );
  // lot_changed is dispatched from an effect, so for one commit after the lot moves the state still
  // holds the last lot's refusal and check: only those about the lot on the block are returned.
  const limitRefusal = entry.limitRefusal?.lotId === currentLotId ? entry.limitRefusal : null;
  const pendingCheck = entry.check?.lotId === currentLotId ? entry.check : null;
  // What an answer that arrives later needs to know: the lot on the block now, and the newest state.
  const lotRef = useRef(currentLotId);
  lotRef.current = currentLotId;
  const entryRef = useRef(entry);
  entryRef.current = entry;
  // Set the moment a bid goes out, before React shows `pending`, so a second press cannot follow it.
  const sendingRef = useRef(false);
  const changedEntry = useCallback(
    (channel: ClerkBidChannel) => dispatch({ type: "entry_changed", channel }),
    [],
  );
  /** The key of this channel's attempt: made once, and kept until the bid changes or is answered. */
  const keyForSend = useCallback(
    (channel: ClerkBidChannel): string => {
      const existing = entryRef.current[channel].key;
      if (existing !== null) return existing;
      const key = newKey();
      entryRef.current = { ...entryRef.current, [channel]: { ...entryRef.current[channel], key } };
      dispatch({ type: "keyed", channel, lotId: currentLotId, key });
      return key;
    },
    [newKey, currentLotId],
  );
  // A bid that fails or goes unanswered may have been placed anyway. It is never resent (the API's
  // idempotency key would replay it in any case) and never reported as placed: the console
  // re-reads the room so the price shown is the server's, then the error is shown.
  const recheckRoom = useContext(ClerkRoomRecheckContext);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(clerkPaddleStorageKey(saleId));
      if (stored) {
        setState((prev) => ({ ...prev, paddleNumber: stored }));
      }
    } catch {
      /* ignore */
    }
  }, [saleId]);

  useEffect(() => {
    setState((prev) => ({
      ...prev,
      paddleAmount: "",
      telephoneAmount: "",
      bookingId: "",
    }));
    dispatch({ type: "lot_changed", lotId: currentLotId });
  }, [currentLotId]);

  const paddleLookup = useMemo(() => createPaddleRosterLookup(paddleRoster), [paddleRoster]);

  const validateRegistration = useMemo((): PaddleRegistrationValidator => {
    if (validatePaddleRegistrationOverride) {
      return validatePaddleRegistrationOverride;
    }
    return createPaddleRegistrationValidator(paddleRoster);
  }, [paddleRoster, validatePaddleRegistrationOverride]);

  const registeredPaddle = useMemo(() => {
    const parsed = Number.parseInt(state.paddleNumber, 10);
    if (!Number.isInteger(parsed)) return null;
    return paddleLookup.findByPaddleNumber(parsed);
  }, [paddleLookup, state.paddleNumber]);

  const paddleRegistrationError = useMemo(() => {
    if (!state.paddleNumber.trim()) return null;
    return validateRegistration(state.paddleNumber);
  }, [state.paddleNumber, validateRegistration]);

  const canPlacePaddleBid =
    !pending &&
    state.paddleNumber.trim() !== "" &&
    state.paddleAmount.trim() !== "" &&
    paddleRegistrationError == null;

  const incrementOptions = useMemo(
    () => bidIncrementOptions(liveCurrentPrice, minBidIncrement),
    [liveCurrentPrice, minBidIncrement],
  );
  // The lowest amount the server accepts now, by its own rule when the lot's kind is known.
  const nextBid = useMemo((): number | null => {
    if (auctionType) {
      const next = Number.parseFloat(
        nextBidAmount({
          auctionType,
          currentPrice: liveCurrentPrice,
          startingPrice: startingPrice || liveCurrentPrice,
          minBidIncrement,
        }),
      );
      if (Number.isFinite(next)) return next;
    }
    return incrementOptions[0] ?? null;
  }, [auctionType, liveCurrentPrice, startingPrice, minBidIncrement, incrementOptions]);

  const inProgressBookings = useMemo(() => {
    return telephoneBookings.filter((b) => {
      if (b.status !== "in_progress" && b.status !== "confirmed") return false;
      return b.lotIds.length === 0 || b.lotIds.includes(currentLotId);
    });
  }, [telephoneBookings, currentLotId]);

  const selectedBooking = inProgressBookings.find((b) => b.id === state.bookingId) ?? null;

  const canPlaceTelephoneBid =
    !pending &&
    state.bookingId.trim() !== "" &&
    state.telephoneAmount.trim() !== "" &&
    selectedBooking != null;

  const setPaddleNumber = useCallback(
    (value: string) => {
      setState((prev) => ({ ...prev, paddleNumber: value }));
      changedEntry("paddle");
      try {
        if (value.trim()) {
          sessionStorage.setItem(clerkPaddleStorageKey(saleId), value);
        } else {
          sessionStorage.removeItem(clerkPaddleStorageKey(saleId));
        }
      } catch {
        /* ignore */
      }
    },
    [saleId, changedEntry],
  );

  const setPaddleAmount = useCallback(
    (value: string) => {
      setState((prev) => ({ ...prev, paddleAmount: value }));
      changedEntry("paddle");
    },
    [changedEntry],
  );

  const setTelephoneAmount = useCallback(
    (value: string) => {
      setState((prev) => ({ ...prev, telephoneAmount: value }));
      changedEntry("telephone");
    },
    [changedEntry],
  );

  const setBookingId = useCallback(
    (value: string) => {
      setState((prev) => ({ ...prev, bookingId: value }));
      changedEntry("telephone");
    },
    [changedEntry],
  );

  const applyIncrement = useCallback(
    (amount: number, channel: ClerkBidChannel) => {
      const formatted = amount.toFixed(2);
      setState((prev) =>
        channel === "paddle"
          ? { ...prev, paddleAmount: formatted }
          : { ...prev, telephoneAmount: formatted },
      );
      changedEntry(channel);
    },
    [changedEntry],
  );

  /** The amount the bid form holds for a channel, or `null` while it is not one. */
  const parsedAmount = (channel: ClerkBidChannel): number =>
    Number.parseFloat(channel === "paddle" ? state.paddleAmount : state.telephoneAmount);

  /**
   * Sends one bid. `check` is the clerk's yes to an amount far above what the lot is expected to
   * make, or `null` when the amount needed none. The server decides whether it does: when it asks
   * for its token after a yes to this same amount, the token is handed over once, with the same
   * key, so one yes is one yes. A check it asks for any other way is shown, and nothing more is
   * sent until the clerk says yes to it.
   *
   * An answer that arrives after the lot moved on belongs to the old lot: it raises no check, no
   * refusal and no success on the new one. (A bid whose answer was lost is still re-read from the
   * room, whatever lot it was for.)
   */
  const sendBid = useCallback(
    (input: {
      channel: ClerkBidChannel;
      bidder: string;
      amount: number;
      check: LargeBidCheck | null;
      send: (sending: BidSending) => Promise<ClerkBidActionResult>;
      toastId: string;
      placedMessage: string;
      onPlaced: () => void;
    }) => {
      const { channel, bidder, amount, check } = input;
      const lotId = currentLotId;
      sendingRef.current = true;
      dispatch({ type: "send_started", channel, lotId });
      startTransition(async () => {
        try {
          const idempotencyKey = keyForSend(channel);
          let token = check?.token ?? undefined;
          let result = await input.send({ idempotencyKey, largeBidConfirmation: token });
          const asked = !result.ok ? result.check : null;
          if (
            asked &&
            lotRef.current === lotId &&
            check !== null &&
            token === undefined &&
            moneyEq(asked.amount, check.amount)
          ) {
            token = asked.token ?? undefined;
            result = await input.send({ idempotencyKey, largeBidConfirmation: token });
          }
          const moved = lotRef.current !== lotId;
          if (!result.ok && !result.check && !result.refusal && !result.definite) {
            await settleUnknownOutcome(recheckRoom, result.error, input.toastId);
            if (check !== null && lotRef.current === lotId) onConfirmedSettled?.(channel);
            return;
          }
          if (moved) return;
          if (result.ok) {
            dispatch({ type: "placed", channel, lotId });
            notify.success(input.placedMessage);
            input.onPlaced();
          } else if (result.check) {
            // The server wants this amount checked (again): a new ask is a new attempt and key.
            dispatch({
              type: "asked_check",
              check: {
                channel,
                lotId,
                bidder,
                amount,
                check: { ...result.check, expired: result.check.expired || token !== undefined },
              },
            });
            return;
          } else {
            dispatch({
              type: "refused",
              refusal: result.refusal
                ? { channel, lotId, refusal: result.refusal, bidder, amount }
                : { channel, lotId, message: result.error, bidder, amount },
            });
          }
          if (check !== null) onConfirmedSettled?.(channel);
        } finally {
          sendingRef.current = false;
        }
      });
    },
    [currentLotId, keyForSend, recheckRoom, onConfirmedSettled],
  );

  /** The check for an amount the console expects to be large, before anything is sent. */
  const checkBeforeSend = (amount: number): LargeBidCheck | null =>
    clerkBidCheckBeforeSend({ amount, nextBid, startingPrice, estimateHigh });

  /**
   * Starts a paddle or telephone bid. A large amount stops at the check, with nothing sent, until
   * the clerk says yes with `confirmCheck`. Showing the check does not change the attempt: a bid
   * pressed again after an answer was lost is still that bid, and keeps its key.
   */
  const place = (channel: ClerkBidChannel) => {
    if (pending || sendingRef.current) return;
    if (pendingCheck?.channel === channel) return;
    const target = bidTarget(channel);
    if (!target) return;
    const asked = checkBeforeSend(target.amount);
    if (asked) {
      dispatch({
        type: "asked_check_before_send",
        check: {
          channel,
          lotId: currentLotId,
          bidder: target.bidder,
          amount: target.amount,
          check: asked,
        },
      });
      return;
    }
    sendBid({ ...target, channel, check: null });
  };

  /** Validates the form and gives what is needed to send its bid; `null` after saying why not. */
  const bidTarget = (channel: ClerkBidChannel) => {
    const amount = parsedAmount(channel);
    if (channel === "paddle") {
      const registrationError = validateRegistration(state.paddleNumber);
      if (registrationError) {
        notify.error(registrationError);
        return null;
      }
    } else if (!selectedBooking) {
      notify.error("Select a telephone booking");
      return null;
    }
    const amountError = validateBidAmount(amount, liveCurrentPrice, minBidIncrement);
    if (amountError) {
      notify.error(amountError);
      return null;
    }
    if (channel === "paddle") {
      const paddleNumber = Number.parseInt(state.paddleNumber, 10);
      return {
        amount,
        bidder: `Paddle ${paddleNumber}`,
        toastId: PADDLE_BID_TOAST,
        placedMessage: `Paddle ${paddleNumber} bid placed`,
        send: (sending: BidSending) =>
          placePaddleBid({ saleId, lotId: currentLotId, paddleNumber, amount, ...sending }),
        onPlaced: () => setState((prev) => ({ ...prev, paddleAmount: "" })),
      };
    }
    const booking = selectedBooking as AdminTelephoneBookingRow;
    return {
      amount,
      bidder: booking.userName ?? CLERK_BID_REFUSAL_COPY.unnamedTelephoneBidder,
      toastId: TELEPHONE_BID_TOAST,
      placedMessage: "Telephone bid placed",
      send: (sending: BidSending) =>
        placeTelephoneBid({
          lotId: currentLotId,
          buyerUserId: booking.userId,
          buyerLegalEntityId: booking.buyerLegalEntityId,
          amount,
          telephoneBookingId: booking.id,
          ...sending,
        }),
      onPlaced: () => setState((prev) => ({ ...prev, telephoneAmount: "" })),
    };
  };

  /** The clerk's yes to the check shown: sends the bid it is about, once. */
  const confirmCheck = () => {
    if (pending || sendingRef.current) return;
    if (!pendingCheck) return;
    const { channel, check } = pendingCheck;
    // The lot moved on under the check: it was about a bid on another lot.
    if (pendingCheck.lotId !== currentLotId) {
      changedEntry(channel);
      return;
    }
    const target = bidTarget(channel);
    if (!target) {
      changedEntry(channel);
      return;
    }
    if (!moneyEq(check.amount, poundsToMoneyString(target.amount))) {
      // The form no longer holds the amount the clerk said yes to: ask about the amount it holds.
      const asked = checkBeforeSend(target.amount);
      if (asked) {
        dispatch({
          type: "asked_check_before_send",
          check: {
            channel,
            lotId: currentLotId,
            bidder: target.bidder,
            amount: target.amount,
            check: asked,
          },
        });
      } else {
        changedEntry(channel);
      }
      return;
    }
    sendBid({ ...target, channel, check });
  };

  /** "Change amount": drops the check; the console puts focus back in the amount field. */
  const changeAmount = (channel: ClerkBidChannel) => {
    changedEntry(channel);
  };

  return {
    state,
    pending,
    incrementOptions,
    inProgressBookings,
    selectedBooking,
    registeredPaddle,
    paddleRegistrationError,
    limitRefusal,
    pendingCheck,
    canPlacePaddleBid,
    canPlaceTelephoneBid,
    setPaddleNumber,
    setPaddleAmount,
    setTelephoneAmount,
    setBookingId,
    applyIncrement,
    placePaddleBid: () => place("paddle"),
    placeTelephoneBid: () => place("telephone"),
    confirmCheck,
    changeAmount,
  };
}
