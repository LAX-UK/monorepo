import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LotTimeEffects } from "./lot-time-effects";

const CLOSE = Date.parse("2026-11-15T18:00:00.000Z");
const start = vi.hoisted(() => vi.fn(() => () => undefined));
const refreshFromServer = vi.fn();
const page = vi.hoisted(() => ({ lifecycle: "closing" as string }));
const feedback = vi.hoisted(() => vi.fn());
const who = vi.hoisted(() => ({ viewer: null as string | null, leader: null as string | null }));

vi.mock("@/components/lot-page/use-lot-feedback", () => ({ useLotFeedback: feedback }));
vi.mock("@/lib/lot-page/lot-page-viewer-context", () => ({
  useLotPageViewerOptional: () => (who.viewer ? { currentUserId: who.viewer } : null),
}));

vi.mock("@/lib/lot-page/closing-result-fallback", () => ({ startClosingFetches: start }));
vi.mock("@/components/lot-page/lot-announcer", () => ({ useAnnounce: () => () => undefined }));
vi.mock("@/lib/context/lot-bid-history-provider", () => ({
  useLotBidHistory: () => ({ refreshFromServer, leadingBidderId: who.leader }),
}));
vi.mock("@/components/lot-page/lot-page-view-context", () => ({
  useLotPageViewContext: () => ({
    live: true,
    currentPrice: "7000.00",
    view: {
      lifecycle: page.lifecycle,
      msLeft: 0,
      rows: [{ countdown: { kind: "closes", targetMs: CLOSE, extensions: 0 } }],
    },
  }),
}));

describe("LotTimeEffects", () => {
  it("at the close it starts the bounded result asks, measured from the close on the server clock", () => {
    const { unmount } = render(<LotTimeEffects />);
    expect(start).toHaveBeenCalledTimes(1);
    const [ask, closedAtMs, now] = start.mock.calls[0] as unknown as [
      () => unknown,
      number,
      () => number,
    ];
    expect(closedAtMs).toBe(CLOSE);
    expect(typeof now()).toBe("number");
    ask();
    expect(refreshFromServer).toHaveBeenCalledWith({ silent: true });
    unmount();
  });

  it("does not start the asks over when the page re-renders with nothing changed", () => {
    start.mockClear();
    page.lifecycle = "closing";
    const { rerender, unmount } = render(<LotTimeEffects />);
    rerender(<LotTimeEffects />);
    rerender(<LotTimeEffects />);
    expect(start).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("asks nothing while the lot is live", () => {
    start.mockClear();
    page.lifecycle = "live";
    render(<LotTimeEffects />);
    expect(start).not.toHaveBeenCalled();
  });

  it("hands the lot page's quiet cues the price, the lifecycle and whether the viewer leads", () => {
    page.lifecycle = "live";
    who.viewer = "user-1";
    who.leader = "user-2";
    const { rerender } = render(<LotTimeEffects />);
    expect(feedback).toHaveBeenLastCalledWith({
      live: true,
      lifecycle: "live",
      price: "7000.00",
      leading: false,
      extensions: 0,
    });
    who.leader = "user-1";
    rerender(<LotTimeEffects />);
    expect(feedback).toHaveBeenLastCalledWith(expect.objectContaining({ leading: true }));
    // Nobody signed in leads nothing, even on a lot whose leader is unnamed.
    who.viewer = null;
    who.leader = null;
    rerender(<LotTimeEffects />);
    expect(feedback).toHaveBeenLastCalledWith(expect.objectContaining({ leading: false }));
  });
});
