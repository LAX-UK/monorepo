import {
  type ClerkBidActionResult,
  useClerkBidEntry,
} from "@/features/saleroom/hooks/use-clerk-bid-entry";
import type { AdminTelephoneBookingRow } from "@/lib/data/http/admin.server";
import { notify } from "@/lib/ui/notify";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ clerkPlacePaddleBid: vi.fn() }));

vi.mock("@/features/saleroom/lib/clerk-commands.client", () => ({
  clerkPlacePaddleBid: mocks.clerkPlacePaddleBid,
  clerkPlaceTelephoneBid: vi.fn(),
}));

vi.mock("@/lib/ui/notify", () => ({
  notify: {
    error: vi.fn(),
    success: vi.fn(),
    loading: vi.fn(),
  },
}));

const baseRoster = [{ paddleNumber: 142, displayName: "Jane Doe" }] as const;

const telephoneBookings: AdminTelephoneBookingRow[] = [
  {
    id: "booking-1",
    saleId: "sale-1",
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    userName: "Tel buyer",
    userEmail: null,
    buyerLegalEntityDisplayName: null,
    phoneDisplay: null,
    phoneE164: "+447700900123",
    lotIds: ["lot-1"],
    authorizedMax: "5000.00",
    status: "confirmed",
    clerkUserId: null,
    notes: null,
    buyerNotes: null,
    approvedByUserId: null,
    completedLotIds: [],
    limitIncreaseRequestedAt: null,
    limitIncreaseAmount: null,
    cancelledAt: null,
    cancelledByUserId: null,
    cancellationReason: null,
    createdAt: new Date("2026-06-17T09:00:00.000Z"),
    confirmedAt: null,
    updatedAt: new Date("2026-06-17T09:00:00.000Z"),
  },
];

const baseOptions = {
  saleId: "sale-1",
  currentLotId: "lot-1",
  liveCurrentPrice: "100.00",
  minBidIncrement: "10.00",
  startingPrice: "100.00",
  // Far above the amounts these tests bid, so none of them is asked to confirm.
  estimateHigh: "10000.00",
  telephoneBookings: [],
  paddleRoster: baseRoster,
};

describe("useClerkBidEntry", () => {
  beforeEach(() => {
    vi.mocked(notify.error).mockClear();
    vi.mocked(notify.success).mockClear();
    vi.mocked(notify.loading).mockClear();
  });

  it("persists paddle number in sessionStorage", () => {
    sessionStorage.clear();
    const { result } = renderHook(() => useClerkBidEntry(baseOptions));

    act(() => {
      result.current.setPaddleNumber("142");
    });

    expect(sessionStorage.getItem("saleroom-clerk-paddle:sale-1")).toBe("142");
    expect(result.current.state.paddleNumber).toBe("142");
  });

  it("clears bid amounts when currentLotId changes", () => {
    const { result, rerender } = renderHook(
      ({ currentLotId }) =>
        useClerkBidEntry({
          ...baseOptions,
          currentLotId,
        }),
      { initialProps: { currentLotId: "lot-1" } },
    );

    act(() => {
      result.current.setPaddleNumber("142");
      result.current.setPaddleAmount("500");
      result.current.setTelephoneAmount("600");
      result.current.setBookingId("booking-1");
    });

    expect(result.current.state.paddleNumber).toBe("142");
    expect(result.current.state.paddleAmount).toBe("500");
    expect(result.current.state.telephoneAmount).toBe("600");
    expect(result.current.state.bookingId).toBe("booking-1");

    rerender({ currentLotId: "lot-2" });

    expect(result.current.state.paddleNumber).toBe("142");
    expect(result.current.state.paddleAmount).toBe("");
    expect(result.current.state.telephoneAmount).toBe("");
    expect(result.current.state.bookingId).toBe("");
  });

  it("uses injected paddle bid action", async () => {
    const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });

    const { result } = renderHook(() =>
      useClerkBidEntry({
        ...baseOptions,
        placePaddleBid,
      }),
    );

    act(() => {
      result.current.setPaddleNumber("142");
      result.current.setPaddleAmount("150");
    });

    await act(async () => {
      result.current.placePaddleBid();
      await Promise.resolve();
    });

    expect(placePaddleBid).toHaveBeenCalledWith({
      saleId: "sale-1",
      lotId: "lot-1",
      paddleNumber: 142,
      amount: 150,
      idempotencyKey: expect.any(String),
    });
  });

  it("blocks paddle bids for unchecked-in paddle numbers", async () => {
    const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });

    const { result } = renderHook(() =>
      useClerkBidEntry({
        ...baseOptions,
        placePaddleBid,
      }),
    );

    act(() => {
      result.current.setPaddleNumber("999");
      result.current.setPaddleAmount("150");
    });

    await act(async () => {
      result.current.placePaddleBid();
      await Promise.resolve();
    });

    expect(placePaddleBid).not.toHaveBeenCalled();
    expect(notify.error).toHaveBeenCalledWith("Paddle not checked in for this sale");
    expect(result.current.canPlacePaddleBid).toBe(false);
  });

  it("requires booking and amount before telephone bid is enabled", () => {
    const { result } = renderHook(() =>
      useClerkBidEntry({
        ...baseOptions,
        telephoneBookings,
      }),
    );

    expect(result.current.canPlaceTelephoneBid).toBe(false);

    act(() => {
      result.current.setBookingId("booking-1");
      result.current.setTelephoneAmount("150");
    });

    expect(result.current.canPlaceTelephoneBid).toBe(true);
  });

  describe("a bid a limit refused", () => {
    const refusal = { kind: "paddle" as const, limit: "5000.00", available: null };

    async function refusedPaddleBid() {
      vi.mocked(notify.error).mockClear();
      const placePaddleBid = vi
        .fn()
        .mockResolvedValue({ ok: false as const, error: "Bid exceeds authorized limit", refusal });
      const hook = renderHook(
        ({ currentLotId }) => useClerkBidEntry({ ...baseOptions, currentLotId, placePaddleBid }),
        { initialProps: { currentLotId: "lot-1" } },
      );
      act(() => {
        hook.result.current.setPaddleNumber("142");
        hook.result.current.setPaddleAmount("6000");
      });
      await act(async () => {
        hook.result.current.placePaddleBid();
        await Promise.resolve();
      });
      return hook;
    }

    it("keeps the limit by the paddle form instead of an error toast", async () => {
      const { result } = await refusedPaddleBid();

      expect(result.current.limitRefusal).toEqual({
        channel: "paddle",
        lotId: "lot-1",
        refusal,
        bidder: "Paddle 142",
        amount: 6000,
      });
      expect(notify.error).not.toHaveBeenCalled();
      expect(result.current.state.paddleAmount).toBe("6000");
    });

    it("clears it when the clerk changes the bid or the lot moves on", async () => {
      const first = await refusedPaddleBid();
      act(() => {
        first.result.current.setTelephoneAmount("100");
      });
      expect(first.result.current.limitRefusal?.channel).toBe("paddle");
      act(() => {
        first.result.current.setPaddleAmount("4000");
      });
      expect(first.result.current.limitRefusal).toBeNull();

      const second = await refusedPaddleBid();
      second.rerender({ currentLotId: "lot-2" });
      expect(second.result.current.limitRefusal).toBeNull();
    });

    it("clears it when the clerk picks another paddle or a quick amount", async () => {
      const first = await refusedPaddleBid();
      act(() => {
        first.result.current.setPaddleNumber("143");
      });
      expect(first.result.current.limitRefusal).toBeNull();

      const second = await refusedPaddleBid();
      act(() => {
        second.result.current.applyIncrement(110, "telephone");
      });
      expect(second.result.current.limitRefusal?.channel).toBe("paddle");
      act(() => {
        second.result.current.applyIncrement(110, "paddle");
      });
      expect(second.result.current.limitRefusal).toBeNull();
    });

    it("clears it while the next bid is placed, so a repeat refusal is a fresh alert", async () => {
      let answer: (value: unknown) => void = () => undefined;
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Over", refusal })
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              answer = resolve;
            }),
        );
      const { result } = renderHook(() => useClerkBidEntry({ ...baseOptions, placePaddleBid }));
      act(() => {
        result.current.setPaddleNumber("142");
        result.current.setPaddleAmount("6000");
      });
      await act(async () => {
        result.current.placePaddleBid();
        await Promise.resolve();
      });
      const firstRefusal = result.current.limitRefusal;
      expect(firstRefusal?.channel).toBe("paddle");

      await act(async () => {
        result.current.placePaddleBid();
        await Promise.resolve();
      });
      expect(placePaddleBid).toHaveBeenCalledTimes(2);
      expect(result.current.limitRefusal).toBeNull();

      await act(async () => {
        answer({ ok: false, error: "Over", refusal });
        await Promise.resolve();
      });
      expect(result.current.limitRefusal).toEqual(firstRefusal);
      expect(result.current.limitRefusal).not.toBe(firstRefusal);
    });

    it("is gone after a later bid is placed", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Over", refusal })
        .mockResolvedValueOnce({ ok: true as const });
      const { result } = renderHook(() => useClerkBidEntry({ ...baseOptions, placePaddleBid }));
      act(() => {
        result.current.setPaddleNumber("142");
        result.current.setPaddleAmount("6000");
      });
      await act(async () => {
        result.current.placePaddleBid();
        await Promise.resolve();
      });
      expect(result.current.limitRefusal).not.toBeNull();
      await act(async () => {
        result.current.placePaddleBid();
        await Promise.resolve();
      });
      expect(result.current.limitRefusal).toBeNull();
      expect(notify.success).toHaveBeenCalledWith("Paddle 142 bid placed");
    });
  });

  describe("a telephone bid a limit refused", () => {
    const refusal = { kind: "telephone" as const, limit: "5000.00", available: null };

    async function refusedTelephoneBid() {
      vi.mocked(notify.error).mockClear();
      const placeTelephoneBid = vi
        .fn()
        .mockResolvedValue({ ok: false as const, error: "Over the maximum", refusal });
      const hook = renderHook(() =>
        useClerkBidEntry({ ...baseOptions, telephoneBookings, placeTelephoneBid }),
      );
      act(() => {
        hook.result.current.setBookingId("booking-1");
        hook.result.current.setTelephoneAmount("6000");
      });
      await act(async () => {
        hook.result.current.placeTelephoneBid();
        await Promise.resolve();
      });
      return hook;
    }

    it("keeps it by the telephone form, under the booking's bidder, without a toast", async () => {
      const { result } = await refusedTelephoneBid();

      expect(result.current.limitRefusal).toEqual({
        channel: "telephone",
        lotId: "lot-1",
        refusal,
        bidder: "Tel buyer",
        amount: 6000,
      });
      expect(notify.error).not.toHaveBeenCalled();
    });

    it("clears it when the clerk changes the telephone line, but not for a paddle edit", async () => {
      const { result } = await refusedTelephoneBid();
      act(() => {
        result.current.setPaddleAmount("100");
      });
      expect(result.current.limitRefusal?.channel).toBe("telephone");
      act(() => {
        result.current.setBookingId("booking-2");
      });
      expect(result.current.limitRefusal).toBeNull();
    });

    it("clears it while the next telephone bid is placed", async () => {
      let answer: (value: unknown) => void = () => undefined;
      const placeTelephoneBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Over the maximum", refusal })
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              answer = resolve;
            }),
        );
      const { result } = renderHook(() =>
        useClerkBidEntry({ ...baseOptions, telephoneBookings, placeTelephoneBid }),
      );
      act(() => {
        result.current.setBookingId("booking-1");
        result.current.setTelephoneAmount("6000");
      });
      await act(async () => {
        result.current.placeTelephoneBid();
        await Promise.resolve();
      });
      expect(result.current.limitRefusal?.channel).toBe("telephone");
      await act(async () => {
        result.current.placeTelephoneBid();
        await Promise.resolve();
      });
      expect(result.current.limitRefusal).toBeNull();
      await act(async () => {
        answer({ ok: true });
        await Promise.resolve();
      });
      expect(result.current.limitRefusal).toBeNull();
    });

    it("clears it when the clerk picks a quick amount for the telephone bid", async () => {
      const { result } = await refusedTelephoneBid();
      act(() => {
        result.current.applyIncrement(110, "telephone");
      });
      expect(result.current.limitRefusal).toBeNull();
    });
  });

  describe("an amount far above what the lot is expected to make", () => {
    const ask = {
      amount: "56000.00",
      reference: "5000.00",
      referenceKind: "estimate_high" as const,
      token: "tok-1",
      expired: false,
    };
    // 56,000 is more than ten times a £5,000 high estimate.
    const largeOptions = { ...baseOptions, estimateHigh: "5000.00" };

    function setup(placePaddleBid: ReturnType<typeof vi.fn>, options = largeOptions) {
      let keys = 0;
      const hook = renderHook(() =>
        useClerkBidEntry({ ...options, placePaddleBid, newKey: () => `key-${++keys}-000000` }),
      );
      act(() => {
        hook.result.current.setPaddleNumber("142");
        hook.result.current.setPaddleAmount("56000");
      });
      return hook;
    }

    const press = async (action: () => void) => {
      await act(async () => {
        action();
        await Promise.resolve();
        await Promise.resolve();
      });
    };

    it("stops at the check with nothing sent, and says what it is about", async () => {
      const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });
      const { result } = setup(placePaddleBid);

      await press(() => result.current.placePaddleBid());

      expect(placePaddleBid).not.toHaveBeenCalled();
      expect(result.current.pendingCheck).toMatchObject({
        channel: "paddle",
        bidder: "Paddle 142",
        amount: 56000,
        check: { amount: "56000.00", reference: "5000.00", referenceKind: "estimate_high" },
      });
      // Pressing Place again does not confirm: only the yes does.
      await press(() => result.current.placePaddleBid());
      expect(placePaddleBid).not.toHaveBeenCalled();
    });

    it("sends the bid on a yes, and hands over the server's token once, with the same key", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Confirm", check: ask })
        .mockResolvedValueOnce({ ok: true as const });
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());

      await press(() => result.current.confirmCheck());

      expect(placePaddleBid).toHaveBeenCalledTimes(2);
      const [first, second] = placePaddleBid.mock.calls.map(([call]) => call);
      expect(first).toMatchObject({ amount: 56000, largeBidConfirmation: undefined });
      expect(second).toMatchObject({ amount: 56000, largeBidConfirmation: "tok-1" });
      expect(second.idempotencyKey).toBe(first.idempotencyKey);
      expect(result.current.pendingCheck).toBeNull();
      expect(notify.success).toHaveBeenCalledWith("Paddle 142 bid placed");
      expect(result.current.state.paddleAmount).toBe("");
    });

    it("sends once when the server is not yet asking for a token (shadow mode)", async () => {
      const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());
      await press(() => result.current.confirmCheck());
      expect(placePaddleBid).toHaveBeenCalledTimes(1);
      expect(result.current.pendingCheck).toBeNull();
    });

    it("shows a check only the server asked for, and sends nothing until the clerk says yes", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Confirm", check: ask })
        .mockResolvedValueOnce({ ok: true as const });
      // The console expects this amount to be fine (a big estimate); the server disagrees.
      const { result } = setup(placePaddleBid, baseOptions);
      await press(() => result.current.placePaddleBid());
      expect(placePaddleBid).toHaveBeenCalledTimes(1);
      expect(result.current.pendingCheck?.check.token).toBe("tok-1");

      await press(() => result.current.confirmCheck());
      expect(placePaddleBid).toHaveBeenCalledTimes(2);
      expect(placePaddleBid.mock.calls[1]?.[0]).toMatchObject({ largeBidConfirmation: "tok-1" });
    });

    it("asks again, with the timed-out line and a new key, when the token no longer matched", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Confirm", check: ask })
        .mockResolvedValueOnce({
          ok: false as const,
          error: "Timed out",
          check: { ...ask, token: "tok-2", expired: true },
        })
        .mockResolvedValueOnce({ ok: true as const });
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());
      await press(() => result.current.confirmCheck());

      expect(result.current.pendingCheck?.check).toMatchObject({ token: "tok-2", expired: true });
      expect(notify.error).not.toHaveBeenCalled();

      await press(() => result.current.confirmCheck());
      const keys = placePaddleBid.mock.calls.map(([call]) => call.idempotencyKey);
      expect(keys[0]).toBe(keys[1]);
      expect(keys[2]).not.toBe(keys[1]);
      expect(placePaddleBid.mock.calls[2]?.[0]).toMatchObject({ largeBidConfirmation: "tok-2" });
    });

    it("uses a new key for a different bid", async () => {
      const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });
      const { result } = setup(placePaddleBid, {
        ...baseOptions,
        estimateHigh: "20000.00",
      });
      act(() => result.current.setPaddleAmount("15000"));
      await press(() => result.current.placePaddleBid());
      const firstKey = placePaddleBid.mock.calls[0]?.[0].idempotencyKey;

      act(() => result.current.setPaddleAmount("16000"));
      await press(() => result.current.placePaddleBid());
      expect(placePaddleBid.mock.calls[1]?.[0].idempotencyKey).not.toBe(firstKey);
    });

    it("keeps the key for a bid that got no answer, and sends nothing a second time by itself", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValue({ ok: false as const, error: "The saleroom could not be reached." });
      const { result } = setup(placePaddleBid, { ...baseOptions, estimateHigh: "20000.00" });
      act(() => result.current.setPaddleAmount("15000"));
      await press(() => result.current.placePaddleBid());
      await press(() => result.current.placePaddleBid());
      expect(placePaddleBid).toHaveBeenCalledTimes(2);
      expect(placePaddleBid.mock.calls[1]?.[0].idempotencyKey).toBe(
        placePaddleBid.mock.calls[0]?.[0].idempotencyKey,
      );
    });

    it("changes the amount: the check ends, and so does the yes, with a new key afterwards", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Confirm", check: ask })
        .mockResolvedValue({ ok: true as const });
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());
      await press(() => result.current.confirmCheck());
      expect(result.current.pendingCheck).toBeNull();
      const askedKey = placePaddleBid.mock.calls[0]?.[0].idempotencyKey;

      act(() => result.current.setPaddleAmount("56000"));
      await press(() => result.current.placePaddleBid());
      expect(result.current.pendingCheck).not.toBeNull();
      act(() => result.current.changeAmount("paddle"));
      expect(result.current.pendingCheck).toBeNull();
      act(() => result.current.setPaddleAmount("6000"));
      await press(() => result.current.placePaddleBid());
      const lastKey = placePaddleBid.mock.calls.at(-1)?.[0].idempotencyKey;
      expect(lastKey).not.toBe(askedKey);
      expect(placePaddleBid.mock.calls.at(-1)?.[0]).toMatchObject({
        amount: 6000,
        largeBidConfirmation: undefined,
      });
    });

    it("drops the check when the clerk edits the amount, the paddle or the lot moves on", async () => {
      const placePaddleBid = vi.fn();
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());
      act(() => result.current.setPaddleAmount("56001"));
      expect(result.current.pendingCheck).toBeNull();

      await press(() => result.current.placePaddleBid());
      expect(result.current.pendingCheck).not.toBeNull();
      act(() => result.current.applyIncrement(110, "paddle"));
      expect(result.current.pendingCheck).toBeNull();
    });

    it("keeps a paddle check when the clerk edits the telephone form", async () => {
      const placePaddleBid = vi.fn();
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());
      act(() => result.current.setTelephoneAmount("100"));
      expect(result.current.pendingCheck?.channel).toBe("paddle");
    });

    it("lets a telephone bid through the same check, under the booking's bidder", async () => {
      const placeTelephoneBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Confirm", check: ask })
        .mockResolvedValueOnce({ ok: true as const });
      const { result } = renderHook(() =>
        useClerkBidEntry({
          ...largeOptions,
          telephoneBookings,
          placeTelephoneBid,
          newKey: () => "tel-key-0000",
        }),
      );
      act(() => {
        result.current.setBookingId("booking-1");
        result.current.setTelephoneAmount("56000");
      });
      await press(() => result.current.placeTelephoneBid());
      expect(result.current.pendingCheck).toMatchObject({
        channel: "telephone",
        bidder: "Tel buyer",
      });

      await press(() => result.current.confirmCheck());
      expect(placeTelephoneBid).toHaveBeenLastCalledWith({
        lotId: "lot-1",
        buyerUserId: "user-1",
        buyerLegalEntityId: "le-1",
        amount: 56000,
        telephoneBookingId: "booking-1",
        idempotencyKey: "tel-key-0000",
        largeBidConfirmation: "tok-1",
      });
      expect(result.current.state.telephoneAmount).toBe("");
    });

    it("does not send a yes once the price has moved past the amount", async () => {
      const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });
      const hook = renderHook(
        ({ liveCurrentPrice }) =>
          useClerkBidEntry({ ...largeOptions, liveCurrentPrice, placePaddleBid }),
        { initialProps: { liveCurrentPrice: "100.00" } },
      );
      act(() => {
        hook.result.current.setPaddleNumber("142");
        hook.result.current.setPaddleAmount("56000");
      });
      await press(() => hook.result.current.placePaddleBid());
      expect(hook.result.current.pendingCheck).not.toBeNull();

      hook.rerender({ liveCurrentPrice: "60000.00" });
      await press(() => hook.result.current.confirmCheck());

      expect(placePaddleBid).not.toHaveBeenCalled();
      expect(hook.result.current.pendingCheck).toBeNull();
      expect(notify.error).toHaveBeenCalled();
    });

    /** A send the test answers by hand, so the bid can be caught while it is on its way. */
    function held() {
      const calls: Array<(answer: unknown) => void> = [];
      const fn = vi.fn(
        () =>
          new Promise<ClerkBidActionResult>((resolve) => {
            calls.push(resolve as (answer: unknown) => void);
          }),
      );
      return { fn, answer: (index: number, value: unknown) => calls[index]?.(value) };
    }

    it("sends once when Yes is pressed twice before the answer", async () => {
      const send = held();
      const { result } = setup(send.fn);
      await press(() => result.current.placePaddleBid());

      await press(() => {
        result.current.confirmCheck();
        result.current.confirmCheck();
      });
      expect(send.fn).toHaveBeenCalledTimes(1);
      expect(result.current.pending).toBe(true);
      // And once more, from a later render, while the bid is still on its way.
      await press(() => result.current.confirmCheck());
      expect(send.fn).toHaveBeenCalledTimes(1);

      await press(() => send.answer(0, { ok: true }));
      expect(notify.success).toHaveBeenCalledTimes(1);
    });

    it("places nothing a second time while a bid is on its way", async () => {
      const send = held();
      const { result } = setup(send.fn, { ...baseOptions, estimateHigh: "20000.00" });
      act(() => result.current.setPaddleAmount("15000"));
      await press(() => {
        result.current.placePaddleBid();
        result.current.placePaddleBid();
      });
      expect(send.fn).toHaveBeenCalledTimes(1);
      // Answered, so no send is left hanging for the tests after this one.
      await press(() => send.answer(0, { ok: true }));
    });

    describe("an answer that comes after the lot moved on", () => {
      async function movedOn(answer: unknown, token?: string) {
        const send = held();
        const hook = renderHook(
          ({ currentLotId }) =>
            useClerkBidEntry({ ...largeOptions, currentLotId, placePaddleBid: send.fn }),
          { initialProps: { currentLotId: "lot-1" } },
        );
        act(() => {
          hook.result.current.setPaddleNumber("142");
          hook.result.current.setPaddleAmount("56000");
        });
        await press(() => hook.result.current.placePaddleBid());
        await press(() => hook.result.current.confirmCheck());
        hook.rerender({ currentLotId: "lot-2" });
        await press(() => send.answer(0, answer));
        return { ...hook, send, token };
      }

      it("raises no check on the new lot", async () => {
        const { result } = await movedOn({ ok: false, error: "Confirm", check: ask });
        expect(result.current.pendingCheck).toBeNull();
      });

      it("raises no refusal on the new lot", async () => {
        const { result } = await movedOn({
          ok: false,
          error: "No",
          refusal: { kind: "paddle", limit: "5000.00", available: null },
        });
        expect(result.current.limitRefusal).toBeNull();
        expect(notify.error).not.toHaveBeenCalled();
      });

      it("reports no success and clears nothing on the new lot", async () => {
        const { result } = await movedOn({ ok: true });
        expect(notify.success).not.toHaveBeenCalled();
        act(() => result.current.setPaddleAmount("70"));
        expect(result.current.state.paddleAmount).toBe("70");
      });

      it("does not hand the old lot's token back", async () => {
        const { send } = await movedOn({ ok: false, error: "Confirm", check: ask });
        // The first send only: the answer is about the old lot's bid, so nothing more is sent.
        expect(send.fn).toHaveBeenCalledTimes(1);
      });

      it("drops a yes to a check about another lot", async () => {
        const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });
        const hook = renderHook(
          ({ currentLotId }) => useClerkBidEntry({ ...largeOptions, currentLotId, placePaddleBid }),
          { initialProps: { currentLotId: "lot-1" } },
        );
        act(() => {
          hook.result.current.setPaddleNumber("142");
          hook.result.current.setPaddleAmount("56000");
        });
        await press(() => hook.result.current.placePaddleBid());
        expect(hook.result.current.pendingCheck?.lotId).toBe("lot-1");
        hook.rerender({ currentLotId: "lot-2" });
        act(() => hook.result.current.setPaddleAmount("56000"));
        await press(() => hook.result.current.confirmCheck());
        expect(placePaddleBid).not.toHaveBeenCalled();
      });
    });

    it("does not hand a token back for a different amount than the one the clerk said yes to", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false as const,
          error: "Confirm",
          check: { ...ask, amount: "57000.00", token: "tok-57" },
        })
        .mockResolvedValue({ ok: true as const });
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());
      await press(() => result.current.confirmCheck());

      expect(placePaddleBid).toHaveBeenCalledTimes(1);
      expect(result.current.pendingCheck?.check).toMatchObject({
        amount: "57000.00",
        token: "tok-57",
      });
      expect(notify.success).not.toHaveBeenCalled();
    });

    it("keeps one key per channel: a telephone bid never replays a paddle bid", async () => {
      const lost = { ok: false as const, error: "The saleroom could not be reached." };
      const placePaddleBid = vi.fn().mockResolvedValue(lost);
      const placeTelephoneBid = vi.fn().mockResolvedValue({ ok: true as const });
      let keys = 0;
      const { result } = renderHook(() =>
        useClerkBidEntry({
          ...baseOptions,
          estimateHigh: "20000.00",
          telephoneBookings,
          placePaddleBid,
          placeTelephoneBid,
          newKey: () => `key-${++keys}-000000`,
        }),
      );
      act(() => {
        result.current.setPaddleNumber("142");
        result.current.setPaddleAmount("15000");
        result.current.setBookingId("booking-1");
        result.current.setTelephoneAmount("15000");
      });
      await press(() => result.current.placePaddleBid());
      const paddleKey = placePaddleBid.mock.calls[0]?.[0].idempotencyKey;
      await waitFor(() => expect(result.current.pending).toBe(false));
      await press(() => result.current.placeTelephoneBid());
      const telephoneKey = placeTelephoneBid.mock.calls[0]?.[0].idempotencyKey;
      expect(telephoneKey).not.toBe(paddleKey);

      // The telephone bid landing does not end the paddle bid's attempt, and editing the telephone
      // form does not either: pressing the paddle bid again is the same bid.
      await waitFor(() => expect(result.current.pending).toBe(false));
      act(() => result.current.setTelephoneAmount("16000"));
      await press(() => result.current.placePaddleBid());
      expect(placePaddleBid.mock.calls[1]?.[0].idempotencyKey).toBe(paddleKey);
    });

    it("keeps the key when the same large bid is pressed again after an answer was lost", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValue({ ok: false as const, error: "The saleroom could not be reached." });
      const { result } = setup(placePaddleBid);
      await press(() => result.current.placePaddleBid());
      await press(() => result.current.confirmCheck());
      const firstKey = placePaddleBid.mock.calls[0]?.[0].idempotencyKey;
      await waitFor(() => expect(result.current.pending).toBe(false));

      await press(() => result.current.placePaddleBid());
      expect(result.current.pendingCheck).not.toBeNull();
      await press(() => result.current.confirmCheck());
      expect(placePaddleBid.mock.calls.at(-1)?.[0].idempotencyKey).toBe(firstKey);
    });

    it("tells the console when a bid sent after a yes has settled, and not when a check is asked again", async () => {
      const onConfirmedSettled = vi.fn();
      const placePaddleBid = vi
        .fn()
        .mockResolvedValueOnce({ ok: false as const, error: "Timed out", check: ask })
        .mockResolvedValue({ ok: true as const });
      const { result } = renderHook(() =>
        useClerkBidEntry({ ...largeOptions, placePaddleBid, onConfirmedSettled }),
      );
      act(() => {
        result.current.setPaddleNumber("142");
        result.current.setPaddleAmount("56000");
      });
      await press(() => result.current.placePaddleBid());
      expect(onConfirmedSettled).not.toHaveBeenCalled();
      await press(() => result.current.confirmCheck());
      expect(onConfirmedSettled).toHaveBeenCalledTimes(1);
      expect(onConfirmedSettled).toHaveBeenCalledWith("paddle");
    });

    it("shows a definite refusal such as an unsupported estimate currency as a refusal, not an unknown outcome", async () => {
      const placePaddleBid = vi.fn().mockResolvedValue({
        ok: false as const,
        error: "This lot cannot take bids online because its estimate is not in pounds.",
        definite: true,
      });
      const { result } = setup(placePaddleBid, { ...baseOptions, estimateHigh: "20000.00" });
      act(() => result.current.setPaddleAmount("15000"));
      await press(() => result.current.placePaddleBid());
      expect(result.current.limitRefusal).toMatchObject({
        channel: "paddle",
        message: "This lot cannot take bids online because its estimate is not in pounds.",
      });
      expect(notify.loading).not.toHaveBeenCalled();
      expect(notify.error).not.toHaveBeenCalled();
    });

    it("measures against the server's next bid when it knows the lot's kind", async () => {
      // A sealed lot's next bid is its starting price, whatever the live price reads.
      const placePaddleBid = vi.fn().mockResolvedValue({ ok: true as const });
      const { result } = renderHook(() =>
        useClerkBidEntry({
          ...baseOptions,
          auctionType: "sealed",
          startingPrice: "1000.00",
          liveCurrentPrice: "1000.00",
          estimateHigh: null,
          placePaddleBid,
        }),
      );
      act(() => {
        result.current.setPaddleNumber("142");
        result.current.setPaddleAmount("10500");
      });
      await press(() => result.current.placePaddleBid());
      expect(result.current.pendingCheck?.check).toMatchObject({
        referenceKind: "next_bid",
        reference: "1000.00",
      });
    });
  });

  describe("an amount over the bid ceiling", () => {
    const wire = { kind: "ceiling" as const, limit: "100000000.00", available: "99999000.00" };

    it("keeps the ceiling by the form as a refusal, with no way to confirm past it", async () => {
      const placePaddleBid = vi
        .fn()
        .mockResolvedValue({ ok: false as const, error: "Too high", refusal: wire });
      const { result } = renderHook(() =>
        useClerkBidEntry({ ...baseOptions, estimateHigh: "20000000.00", placePaddleBid }),
      );
      act(() => {
        result.current.setPaddleNumber("142");
        result.current.setPaddleAmount("150000000");
      });
      await act(async () => {
        result.current.placePaddleBid();
        await Promise.resolve();
      });
      expect(result.current.limitRefusal).toEqual({
        channel: "paddle",
        lotId: "lot-1",
        refusal: wire,
        bidder: "Paddle 142",
        amount: 150000000,
      });
      expect(result.current.pendingCheck).toBeNull();
      expect(notify.error).not.toHaveBeenCalled();
    });
  });

  describe("the first commit after the lot changes", () => {
    it("returns no refusal or check left from the last lot", async () => {
      const refusal = { kind: "paddle" as const, limit: "5000.00", available: null };
      const placePaddleBid = vi
        .fn()
        .mockResolvedValue({ ok: false as const, error: "Over", refusal });
      const seen: Array<{ lotId: string; limitRefusal: unknown; pendingCheck: unknown }> = [];
      const hook = renderHook(
        ({ currentLotId }) => {
          const entry = useClerkBidEntry({ ...baseOptions, currentLotId, placePaddleBid });
          seen.push({
            lotId: currentLotId,
            limitRefusal: entry.limitRefusal,
            pendingCheck: entry.pendingCheck,
          });
          return entry;
        },
        { initialProps: { currentLotId: "lot-1" } },
      );
      act(() => {
        hook.result.current.setPaddleNumber("142");
        hook.result.current.setPaddleAmount("6000");
      });
      await act(async () => {
        hook.result.current.placePaddleBid();
        await Promise.resolve();
      });
      expect(hook.result.current.limitRefusal?.lotId).toBe("lot-1");

      seen.length = 0;
      hook.rerender({ currentLotId: "lot-2" });

      // Every render for lot-2, the first one included, is free of lot-1's refusal and check.
      expect(seen[0]?.lotId).toBe("lot-2");
      for (const render of seen) {
        expect(render.limitRefusal).toBeNull();
        expect(render.pendingCheck).toBeNull();
      }
    });

    it("returns no check asked about the last lot", async () => {
      const placePaddleBid = vi.fn();
      const seen: unknown[] = [];
      const hook = renderHook(
        ({ currentLotId }) => {
          const entry = useClerkBidEntry({
            ...baseOptions,
            currentLotId,
            estimateHigh: "1000.00",
            placePaddleBid,
          });
          seen.push(entry.pendingCheck);
          return entry;
        },
        { initialProps: { currentLotId: "lot-1" } },
      );
      act(() => {
        hook.result.current.setPaddleNumber("142");
        hook.result.current.setPaddleAmount("60000");
      });
      act(() => {
        hook.result.current.placePaddleBid();
      });
      expect(hook.result.current.pendingCheck?.lotId).toBe("lot-1");

      seen.length = 0;
      hook.rerender({ currentLotId: "lot-2" });
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every((check) => check === null)).toBe(true);
    });
  });

  describe("a ceiling refusal with no readable ceiling", () => {
    it.each([
      ["bid_above_ceiling", "This amount is over the lot's bid ceiling."],
      ["lot_at_ceiling", "The next bid would be over this lot's bid ceiling."],
    ])("keeps %s by the form as a definite refusal in generic words", async (code, words) => {
      vi.mocked(notify.error).mockClear();
      mocks.clerkPlacePaddleBid.mockResolvedValue({
        ok: false,
        error: "Server words for the bidder",
        errorCode: code,
      });
      const { result } = renderHook(() => useClerkBidEntry({ ...baseOptions }));
      act(() => {
        result.current.setPaddleNumber("142");
        result.current.setPaddleAmount("150");
      });
      await act(async () => {
        result.current.placePaddleBid();
        await Promise.resolve();
      });
      expect(result.current.limitRefusal).toEqual({
        channel: "paddle",
        lotId: "lot-1",
        message: `${words} A sales manager can raise it in the lot's bidding settings.`,
        bidder: "Paddle 142",
        amount: 150,
      });
      expect(result.current.pendingCheck).toBeNull();
      expect(notify.error).not.toHaveBeenCalled();
      expect(notify.loading).not.toHaveBeenCalledWith(expect.stringContaining("Outcome unknown"));
    });
  });
});
