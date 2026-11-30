import { LotBidHistoryProvider, useLotBidHistory } from "@/lib/context/lot-bid-history-provider";
import { OnlineLotLifecycleProvider } from "@/lib/context/online-lot-lifecycle";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_LOT_VIEWER } from "./lot-viewer";
import { useLotPageView } from "./use-lot-page-view";

const mockFetchLotBidSnapshot = vi.fn();
const mockFetchLotBidHistory = vi.fn();
vi.mock("@/lib/bid/fetch-lot-bid-snapshot.client", () => ({
  fetchLotBidSnapshot: (...a: unknown[]) => mockFetchLotBidSnapshot(...a),
}));
vi.mock("@/lib/bid/fetch-lot-bid-history.client", () => ({
  fetchLotBidHistory: (...a: unknown[]) => mockFetchLotBidHistory(...a),
}));
vi.mock("@/hooks/use-lot-realtime", () => ({ useLotRealtime: () => undefined }));
vi.mock("@/lib/time/browser-clock-sync.client", () => ({
  browserClockSync: () => ({ observeServerNow: () => undefined }),
}));
vi.mock("@/lib/context/saleroom-live-provider", () => ({ useSaleroomLive: () => null }));

const START = Date.parse("2026-11-25T16:40:00Z");
/** The page's own clock has not reached the start: the server's word is what opens the lot. */
const NOW = START - 500;
vi.mock("@/lib/lot-page/use-lot-page-now", () => ({ useLotPageNow: () => NOW }));
vi.mock("@/lib/lot-page/use-lot-reads", () => ({
  useLotViewer: () => NO_LOT_VIEWER,
  useLotPublicHistory: () => null,
}));

const lot = {
  id: "lot-1",
  auctionType: "english" as const,
  startingPrice: "100.00",
  minBidIncrement: "1.00",
  marketingDetails: {},
  startTime: new Date(START).toISOString(),
};
const sale = { status: "active" as const, deliveryMode: "online" as const };

function render() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const catalogue = {
    id: "lot-1",
    status: "scheduled" as const,
    startTime: new Date(START),
    endTime: new Date(START + 3600_000),
    winnerId: null,
    currentPrice: "100.00",
  };
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <OnlineLotLifecycleProvider lot={catalogue} sale={sale}>
          <LotBidHistoryProvider lotId="lot-1">{children}</LotBidHistoryProvider>
        </OnlineLotLifecycleProvider>
      </QueryClientProvider>
    );
  }
  return renderHook(
    () => ({
      page: useLotPageView({ lot, sale, signedIn: false, initialViewer: null }),
      bids: useLotBidHistory(),
    }),
    { wrapper: Wrapper },
  );
}

describe("lot page view when the lot opens", () => {
  beforeEach(() => {
    mockFetchLotBidSnapshot.mockReset();
    mockFetchLotBidHistory.mockReset();
    mockFetchLotBidHistory.mockResolvedValue([]);
  });

  it("leaves Opening once a read says active", async () => {
    const end = new Date(START + 3600_000);
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime: end,
      status: "scheduled",
      winnerId: null,
    });
    const { result } = render();
    await waitFor(() => expect(result.current.page.live).toBe(true));
    expect(result.current.page.view.lifecycle).toBe("scheduled");
    mockFetchLotBidSnapshot.mockResolvedValue({
      currentPrice: "100.00",
      endTime: end,
      status: "active",
      winnerId: null,
    });
    await act(async () => {
      await result.current.bids.refreshFromServer();
    });
    expect(result.current.page.view.lifecycle).toBe("live");
  });
});
