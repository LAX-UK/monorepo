import { LotSalePaddle } from "@/components/lot-page/lot-sale-paddle";
import { isLotHistoryChanged } from "@/lib/context/lot-bid-history-provider";
import { NO_LOT_VIEWER, parseLotViewerView } from "@/lib/lot-page/lot-viewer";
import { lotPageRevision } from "@/lib/lot-page/use-lot-page-view";
import { useLotViewer } from "@/lib/lot-page/use-lot-reads";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({ fetchLotViewer: vi.fn(), fetchPublicBidHistory: vi.fn() }));
vi.mock("@/lib/lot-page/lot-page-reads.client", () => reads);

let current = NO_LOT_VIEWER;
vi.mock("@/components/lot-page/lot-page-view-context", () => ({
  useLotPageViewContext: () => ({ viewer: current }),
}));

let sendFrame: (frame: unknown) => void = () => {};

/** The lot page's wiring, reduced: the history epoch moves with the realtime frame, the revision
 * carries it, and the viewer read is keyed on that revision. */
function Page() {
  const [epoch, setEpoch] = useState(0);
  sendFrame = (frame) => {
    if (isLotHistoryChanged(frame, "lot-1")) setEpoch((n) => n + 1);
  };
  const revision = lotPageRevision({
    currentPrice: "4000.00",
    lifecycleKind: "live",
    entryCount: 1,
    historyEpoch: epoch,
  });
  current = useLotViewer({ lotId: "lot-1", signedIn: true, revision, initial: null });
  return <LotSalePaddle />;
}

beforeEach(() => {
  vi.clearAllMocks();
  current = NO_LOT_VIEWER;
});

describe("a bidder's first bid on an online lot", () => {
  it("brings the paddle line without a reload once the history-changed frame arrives", async () => {
    reads.fetchLotViewer.mockResolvedValueOnce(parseLotViewerView({ registration: "approved" }));
    reads.fetchLotViewer.mockResolvedValue(
      parseLotViewerView({ registration: "approved", salePaddle: 147 }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(reads.fetchLotViewer).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Your paddle for this sale/)).not.toBeInTheDocument();

    // The bid is saved; the paddle is given just after it, then the server says the history changed.
    act(() => sendFrame({ type: "lot_history_changed", lotId: "lot-1" }));

    expect(await screen.findByText("147")).toBeInTheDocument();
    expect(screen.getByText(/Your paddle for this sale/)).toBeInTheDocument();
    expect(reads.fetchLotViewer).toHaveBeenCalledTimes(2);
  });

  it("does not read the viewer again for a frame about another lot", async () => {
    reads.fetchLotViewer.mockResolvedValue(parseLotViewerView({ registration: "approved" }));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(reads.fetchLotViewer).toHaveBeenCalledTimes(1));
    act(() => sendFrame({ type: "lot_history_changed", lotId: "lot-2" }));
    expect(reads.fetchLotViewer).toHaveBeenCalledTimes(1);
  });
});
