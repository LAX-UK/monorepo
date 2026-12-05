import { LotBidHistoryProvider, useLotBidHistory } from "@/lib/context/lot-bid-history-provider";
import {
  OnlineLotLifecycleProvider,
  useOnlineLotLifecycle,
} from "@/lib/context/online-lot-lifecycle";
import {
  encodeLotExtendedRedisMessage,
  lotLiveDeliveries,
  parseLotRealtimeRedisMessage,
} from "@auction/validators";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFetchLotBidSnapshot = vi.fn();
const mockFetchLotBidHistory = vi.fn();

vi.mock("@/lib/bid/fetch-lot-bid-snapshot.client", () => ({
  fetchLotBidSnapshot: (...args: unknown[]) => mockFetchLotBidSnapshot(...args),
}));

vi.mock("@/lib/bid/fetch-lot-bid-history.client", () => ({
  fetchLotBidHistory: (...args: unknown[]) => mockFetchLotBidHistory(...args),
}));

const realtime = vi.hoisted(() => ({
  callbacks: null as null | {
    onLotExtended?: (payload: unknown) => void;
    onLotOpened?: (payload: unknown) => void;
    onLotEnded?: (payload: unknown) => void;
    onLotEvent?: (payload: unknown) => void;
  },
}));

vi.mock("@/hooks/use-lot-realtime", () => ({
  useLotRealtime: (
    _lotId: string,
    callbacks: {
      onLotExtended?: (payload: unknown) => void;
      onLotOpened?: (payload: unknown) => void;
      onLotEnded?: (payload: unknown) => void;
      onLotEvent?: (payload: unknown) => void;
    },
  ) => {
    realtime.callbacks = callbacks;
  },
}));

vi.mock("@/lib/time/browser-clock-sync.client", () => ({
  browserClockSync: () => ({ observeServerNow: () => undefined }),
}));

const NOW = Date.parse("2026-11-01T12:00:00Z");
const HOUR = 60 * 60 * 1000;

/** The catalogue lot the page hands over: its bid fields are neutral placeholders. */
const catalogueLot = {
  id: "lot-1",
  status: "scheduled" as const,
  startTime: new Date(NOW - HOUR),
  endTime: new Date(NOW - HOUR),
  winnerId: null,
  currentPrice: "100.00",
};

function renderLive(currentUserId: string | null = null) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <OnlineLotLifecycleProvider lot={catalogueLot} sale={null}>
          <LotBidHistoryProvider lotId="lot-1" currentUserId={currentUserId}>
            {children}
          </LotBidHistoryProvider>
        </OnlineLotLifecycleProvider>
      </QueryClientProvider>
    );
  }
  return renderHook(() => ({ lifecycle: useOnlineLotLifecycle(), bids: useLotBidHistory() }), {
    wrapper: Wrapper,
  });
}

describe("LotBidHistoryProvider takes the lot's state only from the live read (CO-7)", () => {
  beforeEach(() => {
    mockFetchLotBidSnapshot.mockReset();
    mockFetchLotBidHistory.mockReset();
  });

  it("applies nothing until the live read lands", () => {
    // A read that never answers: the page stays on its placeholder.
    mockFetchLotBidSnapshot.mockReturnValue(new Promise(() => {}));
    mockFetchLotBidHistory.mockReturnValue(new Promise(() => {}));
    const { result } = renderLive();
    expect(result.current.bids.live).toBe(false);
    expect(result.current.bids.entries).toEqual([]);
    expect(result.current.bids.leadingBidderId).toBeNull();
    expect(result.current.lifecycle?.liveLotStatus).toBeNull();
    expect(result.current.lifecycle?.liveEndTimeMs).toBeNull();
  });

  it("stays pending when the live read fails", async () => {
    mockFetchLotBidSnapshot.mockResolvedValue(null);
    mockFetchLotBidHistory.mockResolvedValue(null);
    const { result } = renderLive();
    await waitFor(() => expect(mockFetchLotBidSnapshot).toHaveBeenCalled());
    expect(result.current.bids.live).toBe(false);
    expect(result.current.lifecycle?.liveLotStatus).toBeNull();
  });

  it("takes status, close and winner from the live read, and the first close is no extension", async () => {
    const endTime = new Date(NOW + 48 * HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime,
      status: "active",
      winnerId: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([
      { id: "b1", bidderId: "leader-1", amount: "4000.00", at: NOW },
    ]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    expect(result.current.bids.currentPrice).toBe("4000.00");
    expect(result.current.bids.leadingBidderId).toBe("leader-1");
    expect(result.current.lifecycle?.liveLotStatus).toBe("active");
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(endTime.getTime());
    expect(result.current.lifecycle?.extensionCount).toBe(0);
  });

  it("carries an ended lot's winner from the live read", async () => {
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "95000.00",
      endTime: new Date(NOW - HOUR),
      status: "ended",
      winnerId: "buyer-1",
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.lifecycle?.liveLotStatus).toBe("ended"));
    expect(result.current.lifecycle?.liveWinnerId).toBe("buyer-1");
  });

  it("reads a sold lot as sold for a reader who is not told who bought it", async () => {
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "95000.00",
      endTime: new Date(NOW - HOUR),
      status: "ended",
      winnerId: null,
      hasWinner: true,
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.lifecycle?.liveLotStatus).toBe("ended"));
    expect(result.current.lifecycle?.liveHasWinner).toBe(true);
    expect(result.current.lifecycle?.liveWinnerId).toBeNull();
  });

  it("reads a lot the room is told sold as sold, though the frame names no buyer", async () => {
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: new Date(NOW + HOUR),
      status: "active",
      winnerId: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    act(() => {
      realtime.callbacks?.onLotEnded?.({
        type: "lot_ended",
        lotId: "lot-1",
        currentPrice: "4200.00",
        status: "ended",
        outcome: "sold",
      });
    });
    await waitFor(() => expect(result.current.lifecycle?.liveLotStatus).toBe("ended"));
    expect(result.current.lifecycle?.liveHasWinner).toBe(true);
    expect(result.current.bids.snapshot.hasWinner).toBe(true);
  });

  it("asks the signed-in read who won when the leader is told a lot sold and not named", async () => {
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: new Date(NOW + HOUR),
      status: "active",
      winnerId: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([
      { id: "b1", bidderId: "me", amount: "4000.00", at: NOW },
    ]);
    const { result } = renderLive("me");
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    const reads = mockFetchLotBidSnapshot.mock.calls.length;
    act(() => {
      realtime.callbacks?.onLotEnded?.({
        type: "lot_ended",
        lotId: "lot-1",
        currentPrice: "4000.00",
        status: "ended",
        outcome: "sold",
      });
    });
    await waitFor(() => expect(mockFetchLotBidSnapshot.mock.calls.length).toBeGreaterThan(reads));
  });

  it("does not read again when a lot someone else leads is told sold", async () => {
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: new Date(NOW + HOUR),
      status: "active",
      winnerId: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([
      { id: "b1", bidderId: "someone-else", amount: "4000.00", at: NOW },
    ]);
    const { result } = renderLive("me");
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    const reads = mockFetchLotBidSnapshot.mock.calls.length;
    act(() => {
      realtime.callbacks?.onLotEnded?.({
        type: "lot_ended",
        lotId: "lot-1",
        currentPrice: "4000.00",
        status: "ended",
        outcome: "sold",
      });
    });
    await waitFor(() => expect(result.current.lifecycle?.liveLotStatus).toBe("ended"));
    expect(mockFetchLotBidSnapshot.mock.calls.length).toBe(reads);
  });

  it("a lot a late bid had already extended reads as extended from the first live read", async () => {
    const endTime = new Date(NOW + 20_000);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime,
      status: "active",
      winnerId: null,
      extendedUntil: endTime.toISOString(),
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    expect(result.current.lifecycle?.seededExtended).toBe(true);
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(endTime.getTime());
    // It is a reading of the lot, not a new late bid: nothing to tint.
    expect(result.current.lifecycle?.extensionCount).toBe(0);
  });

  it("a lot that keeps its scheduled end is not seeded as extended", async () => {
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: new Date(NOW + HOUR),
      status: "active",
      winnerId: null,
      extendedUntil: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    expect(result.current.lifecycle?.seededExtended).toBe(false);
  });

  it("an earlier close in the close-time event moves a live lot's close forward", async () => {
    const endTime = new Date(NOW + HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime,
      status: "active",
      winnerId: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    const shortened = new Date(NOW + 10 * 60_000);
    act(() => {
      realtime.callbacks?.onLotExtended?.({
        extendedUntil: shortened.toISOString(),
        serverNow: new Date(NOW).toISOString(),
      });
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(shortened.getTime());
    expect(result.current.bids.snapshot.endTime).toEqual(shortened);
    // Moving the close earlier is not a late bid.
    expect(result.current.lifecycle?.extensionCount).toBe(0);
    // The second name of the same event changes nothing.
    act(() => {
      realtime.callbacks?.onLotExtended?.({ newEndTime: shortened.toISOString() });
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(shortened.getTime());
  });

  /** What the gateway sends the room when the server publishes a close change (staff or bid). */
  function closeTimeEvent(endTime: Date, changedAt: Date, serverNow: Date) {
    const message = parseLotRealtimeRedisMessage(
      JSON.parse(
        encodeLotExtendedRedisMessage({
          lotId: "lot-1",
          newEndTime: endTime.toISOString(),
          changedAt: changedAt.toISOString(),
        }),
      ),
    );
    if (!message) throw new Error("expected a lot message");
    const [delivery] = lotLiveDeliveries(message, serverNow);
    return delivery?.payload;
  }

  it("staff shortening a close: the published event moves the countdown, and a read from before it cannot undo it", async () => {
    const scheduledEnd = new Date(NOW + HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: scheduledEnd,
      status: "active",
      winnerId: null,
      asOf: new Date(NOW - 5_000).toISOString(),
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    const shortened = new Date(NOW + 10 * 60_000);
    act(() => {
      realtime.callbacks?.onLotExtended?.(
        closeTimeEvent(shortened, new Date(NOW), new Date(NOW + 20)),
      );
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(shortened.getTime());
    expect(result.current.lifecycle?.extensionCount).toBe(0);
    // A read that began before the change (a reconnect's, say) still has the old, later close.
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: scheduledEnd,
      status: "active",
      winnerId: null,
      asOf: new Date(NOW - 1_000).toISOString(),
    });
    await act(async () => {
      await result.current.bids.refreshFromServer();
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(shortened.getTime());
    expect(result.current.bids.snapshot.endTime).toEqual(shortened);
    expect(result.current.lifecycle?.extensionCount).toBe(0);
  });

  it("a read taken after staff shortened the close wins over the later close the page had", async () => {
    const scheduledEnd = new Date(NOW + HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: scheduledEnd,
      status: "active",
      winnerId: null,
      asOf: new Date(NOW - 5_000).toISOString(),
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    // The page missed the event (offline); its next read is newer and carries the earlier close.
    const shortened = new Date(NOW + 10 * 60_000);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: shortened,
      status: "active",
      winnerId: null,
      asOf: new Date(NOW).toISOString(),
    });
    await act(async () => {
      await result.current.bids.refreshFromServer();
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(shortened.getTime());
    expect(result.current.bids.snapshot.endTime).toEqual(shortened);
  });

  it("an event older than the read the page has changes neither the countdown nor the close shown", async () => {
    const readEnd = new Date(NOW + 10 * 60_000);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: readEnd,
      status: "active",
      winnerId: null,
      asOf: new Date(NOW).toISOString(),
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    act(() => {
      realtime.callbacks?.onLotExtended?.(
        closeTimeEvent(new Date(NOW + HOUR), new Date(NOW - 1_000), new Date(NOW + 50)),
      );
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(readEnd.getTime());
    expect(result.current.bids.snapshot.endTime).toEqual(readEnd);
    expect(result.current.lifecycle?.extensionCount).toBe(0);
  });

  it("a read without a stamp still never moves a live lot's close back", async () => {
    const extendedEnd = new Date(NOW + HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: extendedEnd,
      status: "active",
      winnerId: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: new Date(NOW + 10 * 60_000),
      status: "active",
      winnerId: null,
    });
    await act(async () => {
      await result.current.bids.refreshFromServer();
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(extendedEnd.getTime());
    expect(result.current.bids.snapshot.endTime).toEqual(extendedEnd);
  });

  it("staff moving an upcoming lot's close later is not a late-bid extension", async () => {
    const scheduledEnd = new Date(NOW + 2 * HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "4000.00",
      endTime: scheduledEnd,
      status: "scheduled",
      winnerId: null,
      asOf: new Date(NOW - 5_000).toISOString(),
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.bids.live).toBe(true));
    const later = new Date(NOW + 3 * HOUR);
    act(() => {
      realtime.callbacks?.onLotExtended?.(closeTimeEvent(later, new Date(NOW), new Date(NOW)));
    });
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(later.getTime());
    expect(result.current.lifecycle?.extensionCount).toBe(0);
  });

  it("an upcoming lot that a later read finds open moves to active", async () => {
    const endTime = new Date(NOW + HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime,
      status: "scheduled",
      winnerId: null,
      asOf: new Date(NOW - 5_000).toISOString(),
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const { result } = renderLive();
    await waitFor(() => expect(result.current.lifecycle?.liveLotStatus).toBe("scheduled"));
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime,
      status: "active",
      winnerId: null,
      asOf: new Date(NOW).toISOString(),
    });
    await act(async () => {
      await result.current.bids.refreshFromServer();
    });
    expect(result.current.bids.snapshot.status).toBe("active");
    expect(result.current.lifecycle?.liveLotStatus).toBe("active");
  });

  async function renderUpcoming() {
    const endTime = new Date(NOW + HOUR);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime,
      status: "scheduled",
      winnerId: null,
    });
    mockFetchLotBidHistory.mockResolvedValue([]);
    const rendered = renderLive();
    await waitFor(() => expect(rendered.result.current.lifecycle?.liveLotStatus).toBe("scheduled"));
    mockFetchLotBidSnapshot.mockClear();
    return { ...rendered, endTime };
  }

  it("the lot-opened event opens an upcoming lot with its close, and asks the server for nothing", async () => {
    const { result, endTime } = await renderUpcoming();
    act(() => {
      realtime.callbacks?.onLotOpened?.({
        lotId: "lot-1",
        endTime: endTime.toISOString(),
        serverNow: new Date(NOW).toISOString(),
        openedAt: new Date(NOW).toISOString(),
      });
    });
    expect(result.current.lifecycle?.liveLotStatus).toBe("active");
    expect(result.current.bids.snapshot.status).toBe("active");
    expect(result.current.lifecycle?.liveEndTimeMs).toBe(endTime.getTime());
    expect(result.current.lifecycle?.extensionCount).toBe(0);
    expect(mockFetchLotBidSnapshot).not.toHaveBeenCalled();
  });

  it("a lot-opened event from a publisher that names no close reads the lot once", async () => {
    const { result, endTime } = await renderUpcoming();
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime,
      status: "active",
      winnerId: null,
    });
    act(() => {
      realtime.callbacks?.onLotOpened?.({ lotId: "lot-1" });
    });
    await waitFor(() => expect(result.current.lifecycle?.liveLotStatus).toBe("active"));
    expect(mockFetchLotBidSnapshot).toHaveBeenCalledTimes(1);
  });

  it("a lot-opened event never moves a lot that has already ended back to active", async () => {
    const { result, endTime } = await renderUpcoming();
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime: new Date(NOW - 1),
      status: "ended",
      winnerId: null,
    });
    await act(async () => {
      await result.current.bids.refreshFromServer();
    });
    expect(result.current.lifecycle?.liveLotStatus).toBe("ended");
    act(() => {
      realtime.callbacks?.onLotOpened?.({ lotId: "lot-1", endTime: endTime.toISOString() });
    });
    expect(result.current.lifecycle?.liveLotStatus).toBe("ended");
  });

  it("refreshFromServer is the same function after the lifecycle moves", async () => {
    const { result } = await renderUpcoming();
    const before = result.current.bids.refreshFromServer;
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime: new Date(NOW + HOUR),
      status: "active",
      winnerId: null,
    });
    await act(async () => {
      await result.current.bids.refreshFromServer();
    });
    expect(result.current.lifecycle?.liveLotStatus).toBe("active");
    expect(result.current.bids.refreshFromServer).toBe(before);
  });
});

describe("LotBidHistoryProvider hears that the lot's history changed", () => {
  beforeEach(() => {
    realtime.callbacks = null;
    mockFetchLotBidSnapshot.mockReset();
    mockFetchLotBidHistory.mockReset();
  });

  it("moves its history epoch for this lot's frame, and for no other", async () => {
    const { result } = renderLive();
    await waitFor(() => expect(realtime.callbacks).not.toBeNull());
    expect(result.current.bids.historyEpoch).toBe(0);

    act(() => realtime.callbacks?.onLotEvent?.({ type: "lot_history_changed", lotId: "lot-2" }));
    act(() => realtime.callbacks?.onLotEvent?.({ type: "something_else", lotId: "lot-1" }));
    expect(result.current.bids.historyEpoch).toBe(0);

    act(() => realtime.callbacks?.onLotEvent?.({ type: "lot_history_changed", lotId: "lot-1" }));
    expect(result.current.bids.historyEpoch).toBe(1);
    act(() => realtime.callbacks?.onLotEvent?.({ type: "lot_history_changed", lotId: "lot-1" }));
    expect(result.current.bids.historyEpoch).toBe(2);
  });
});
