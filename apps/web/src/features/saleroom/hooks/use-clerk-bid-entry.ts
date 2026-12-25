"use client";

import { bidIncrementOptions, validateBidAmount } from "@/features/saleroom/lib/bid-entry";
import {
  clerkBidCheckBeforeSend,
  clerkBidCheckFromAnswer,
  poundsToMoneyString,
} from "@/features/saleroom/lib/clerk-bid-check";
import {
  type ClerkBidLimitRefusal,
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
import { type LargeBidCheck, moneyEq } from "@auction/domain";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

export type ClerkBidActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      refusal?: ClerkBidLimitRefusal | null;
      /** The server asks the clerk to check this amount, and gives its token for it. */
      check?: LargeBidCheck | null;
    };

export type ClerkBidChannel = "paddle" | "telephone";

/** A bid a limit refused, shown by its form until the clerk changes that bid. */
export type ClerkBidLimitRefusalState = {
  channel: ClerkBidChannel;
  refusal: ClerkBidLimitRefusal;
  /** "Paddle 142", or the telephone bidder's name. */
  bidder: string;
  amount: number;
};

/** A bid the clerk said yes to, ready to wait at its form until the clerk answers. */
export type ClerkBidCheckState = {
  channel: ClerkBidChannel;
  bidder: string;
  amount: number;
  check: LargeBidCheck;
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
    error: result.error,
    refusal: readClerkBidLimitRefusal(result.meta?.refusal, result.errorCode),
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
  const [limitRefusal, setLimitRefusal] = useState<ClerkBidLimitRefusalState | null>(null);
  // A limit refusal is a definite answer: nothing was placed. It stays by its form, with the
  // limit and what to do, until the clerk changes that bid, places another or the lot moves on.
  // Clearing it when a bid is placed means a repeat refusal mounts a fresh alert, so screen
  // readers announce it again.

  // An amount far above what the lot is expected to make waits at its form for the clerk's yes.
  const [pendingCheck, setPendingCheck] = useState<ClerkBidCheckState | null>(null);
  // One key for as long as the bid being sent is unchanged. Any change to what will be sent (the
  // amount, the paddle, the line, a check asked afresh) makes the next send a new bid with a new key.
  const keyRef = useRef<string | null>(null);
  const newAttempt = useCallback(() => {
    keyRef.current = null;
  }, []);
  const keyForSend = useCallback((): string => {
    keyRef.current ??= newKey();
    return keyRef.current;
  }, [newKey]);
  // The clerk changed what will be sent: the refusal and the check about the old bid no longer apply.
  const changedEntry = useCallback(
    (channel: ClerkBidChannel) => {
      setLimitRefusal((prev) => (prev?.channel === channel ? null : prev));
      setPendingCheck((prev) => (prev?.channel === channel ? null : prev));
      newAttempt();
    },
    [newAttempt],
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset bid fields when the on-block lot changes
  useEffect(() => {
    setState((prev) => ({
      ...prev,
      paddleAmount: "",
      telephoneAmount: "",
      bookingId: "",
    }));
    setLimitRefusal(null);
    setPendingCheck(null);
    newAttempt();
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
      setLimitRefusal(null);
      setPendingCheck(null);
      startTransition(async () => {
        const idempotencyKey = keyForSend();
        let token = check?.token ?? undefined;
        let result = await input.send({ idempotencyKey, largeBidConfirmation: token });
        const asked = !result.ok ? result.check : null;
        if (asked && check !== null && token === undefined && moneyEq(asked.amount, check.amount)) {
          token = asked.token ?? undefined;
          result = await input.send({ idempotencyKey, largeBidConfirmation: token });
        }
        if (result.ok) {
          newAttempt();
          notify.success(input.placedMessage);
          input.onPlaced();
          return;
        }
        if (result.check) {
          // The server wants this amount checked (again): a new ask is a new attempt and key.
          newAttempt();
          setPendingCheck({
            channel,
            bidder,
            amount,
            check: { ...result.check, expired: result.check.expired || token !== undefined },
          });
          return;
        }
        if (result.refusal) {
          setLimitRefusal({ channel, refusal: result.refusal, bidder, amount });
          return;
        }
        await settleUnknownOutcome(recheckRoom, result.error, input.toastId);
      });
    },
    [keyForSend, newAttempt, recheckRoom],
  );

  /** The check for an amount the console expects to be large, before anything is sent. */
  const checkBeforeSend = (amount: number): LargeBidCheck | null =>
    clerkBidCheckBeforeSend({
      amount,
      nextBid: incrementOptions[0] ?? null,
      startingPrice,
      estimateHigh,
    });

  /**
   * Starts a paddle or telephone bid. A large amount stops at the check, with nothing sent, until
   * the clerk says yes with `confirmCheck`.
   */
  const place = (channel: ClerkBidChannel) => {
    if (pendingCheck?.channel === channel) return;
    const target = bidTarget(channel);
    if (!target) return;
    const asked = checkBeforeSend(target.amount);
    if (asked) {
      newAttempt();
      setLimitRefusal(null);
      setPendingCheck({ channel, bidder: target.bidder, amount: target.amount, check: asked });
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
    if (!pendingCheck) return;
    const { channel, check } = pendingCheck;
    const target = bidTarget(channel);
    // The form changed under the check (or the price moved past it): it no longer holds.
    if (!target || !moneyEq(check.amount, poundsToMoneyString(target.amount))) {
      setPendingCheck(null);
      newAttempt();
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
