import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NO_LOT_VIEWER } from "./lot-viewer";
import type { RoomContext } from "./room-strip";
import { useLotPageView } from "./use-lot-page-view";

const NOW = Date.parse("2026-11-15T18:00:00.000Z");
const END = NOW + 3 * 86_400_000;

const room = vi.hoisted(() => ({ currentLotId: "lot-9" as string | null }));

vi.mock("@/lib/context/online-lot-lifecycle", () => ({ useOnlineLotLifecycle: () => null }));
vi.mock("@/lib/context/lot-bid-history-provider", () => ({
  useLotBidHistory: () => ({
    live: true,
    snapshot: {
      currentPrice: "2600.00",
      endTime: new Date(END),
      status: "active",
      winnerId: null,
      serverNow: new Date(NOW).toISOString(),
    },
    currentPrice: "2600.00",
    entries: [],
    latestSnapshotReserveMet: undefined,
  }),
}));
vi.mock("@/lib/context/saleroom-live-provider", () => ({
  useSaleroomLive: () => ({
    status: "live",
    isSessionLive: true,
    currentLotId: room.currentLotId,
    isLotOnBlock: (id: string) => id === room.currentLotId,
  }),
}));
vi.mock("@/lib/lot-page/use-lot-page-now", () => ({ useLotPageNow: () => NOW }));
vi.mock("@/lib/lot-page/use-lot-reads", async () => ({
  useLotViewer: () => NO_LOT_VIEWER,
  useLotPublicHistory: () => ({ total: 8, entries: [] }),
}));

const ROOM: RoomContext = {
  lots: [
    { id: "lot-9", lotNumber: 9, title: "Harbour", status: "active" },
    { id: "lot-10", lotNumber: 10, title: "Estuary", status: "active" },
    { id: "lot-11", lotNumber: 11, title: "Dune", status: "active" },
  ],
  watchHref: null,
  orderOfSaleHref: null,
};

const source = (id: string) => ({
  lot: {
    id,
    auctionType: "english" as const,
    startingPrice: "1000.00",
    minBidIncrement: "100.00",
    marketingDetails: {},
    startTime: new Date(NOW - 86_400_000).toISOString(),
  },
  sale: { status: "active" as const, deliveryMode: "hybrid" as const },
  signedIn: false,
  initialViewer: null,
  room: ROOM,
});

describe("a live hybrid lot's price line", () => {
  it("stays the bid line while the strip says how far away the lot is", () => {
    const { result } = renderHook(() => useLotPageView(source("lot-11") as never));
    expect(result.current.view.roomStrip).toMatchObject({ lotsAway: 2 });
    expect(result.current.view.price.subLine).not.toMatch(/away|block/i);
    expect(result.current.view.price.subLine).toMatch(/bid/i);
  });

  it("stays the bid line on the lot on the block, which the strip says", () => {
    const { result } = renderHook(() => useLotPageView(source("lot-9") as never));
    expect(result.current.view.roomStrip?.onBlock).toBe(true);
    expect(result.current.view.price.subLine).not.toMatch(/block/i);
  });
});
