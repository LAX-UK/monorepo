import type { HomeRefreshResult } from "@/lib/admin/home/home-refresh-result";
import { DEFAULT_HOME_URL_STATE } from "@/lib/admin/home/home-url-state";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routerRefresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: routerRefresh }) }));

import { HomeFreshnessCaption } from "./home-freshness-caption";
import { HomeRefreshZone } from "./home-refresh-zone";

const START = new Date("2026-12-27T14:30:00.000Z");
const MINUTE = 60_000;

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

const ready = (text: string): HomeRefreshResult => ({
  status: "ready",
  node: <p data-testid="figures">{text}</p>,
});

function zone(
  refresh: (id: string, state: unknown) => Promise<HomeRefreshResult>,
  { everyMs = MINUTE, children = <p data-testid="figures">first</p> } = {},
) {
  return (
    <HomeRefreshZone
      blockId="liveStrip"
      state={DEFAULT_HOME_URL_STATE}
      everyMs={everyMs}
      nowMs={START.getTime()}
      refresh={refresh}
    >
      {children}
    </HomeRefreshZone>
  );
}

/** A read that stays in flight until `finish` answers it. */
function pendingRead() {
  const resolvers: Array<(value: HomeRefreshResult) => void> = [];
  const refresh = vi.fn(
    () => new Promise<HomeRefreshResult>((resolve) => void resolvers.push(resolve)),
  );
  const finish = (value: HomeRefreshResult) => {
    for (const resolve of resolvers) resolve(value);
  };
  return { refresh, finish };
}

const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  setHidden(false);
  routerRefresh.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a block keeping itself fresh", () => {
  it("draws what the page drew and asks nothing at first", async () => {
    const refresh = vi.fn(async () => ready("second"));
    render(zone(refresh));
    expect(screen.getByTestId("figures")).toHaveTextContent("first");
    await advance(MINUTE - 1000);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("asks once a minute for the live strip and puts the new figures in place", async () => {
    const refresh = vi.fn(async () => ready("second"));
    render(zone(refresh));
    await advance(MINUTE);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith("liveStrip", DEFAULT_HOME_URL_STATE);
    expect(screen.getByTestId("figures")).toHaveTextContent("second");
    await advance(MINUTE);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("asks every five minutes for the KPIs, not before", async () => {
    const refresh = vi.fn(async () => ready("second"));
    render(zone(refresh, { everyMs: 5 * MINUTE }));
    await advance(4 * MINUTE + 45_000);
    expect(refresh).not.toHaveBeenCalled();
    await advance(15_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("never asks while the tab is hidden, and stops its timer", async () => {
    const refresh = vi.fn(async () => ready("second"));
    render(zone(refresh));
    act(() => setHidden(true));
    expect(vi.getTimerCount()).toBe(0);
    await advance(10 * MINUTE);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("asks at once when the tab comes back after a while, then carries on", async () => {
    const refresh = vi.fn(async () => ready("second"));
    render(zone(refresh));
    act(() => setHidden(true));
    await advance(10 * MINUTE);
    await act(async () => setHidden(false));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    await advance(MINUTE);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("does not ask again when the tab comes back straight after a refresh", async () => {
    const refresh = vi.fn(async () => ready("second"));
    render(zone(refresh));
    await advance(MINUTE);
    act(() => setHidden(true));
    await act(async () => setHidden(false));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("asks when the window is focused after a while", async () => {
    const refresh = vi.fn(async () => ready("second"));
    render(zone(refresh, { everyMs: 5 * MINUTE }));
    await advance(2 * MINUTE);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("makes one read at a time when a focus lands on a read in flight", async () => {
    const { refresh, finish } = pendingRead();
    render(zone(refresh));
    await advance(MINUTE);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => finish(ready("second")));
    expect(screen.getByTestId("figures")).toHaveTextContent("second");
  });

  it("clears its timer and its listeners when it goes away", async () => {
    const refresh = vi.fn(async () => ready("second"));
    const { unmount } = render(zone(refresh));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      setHidden(false);
    });
    await advance(10 * MINUTE);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps the figures when a read fails, and asks again a cadence later", async () => {
    const refresh = vi
      .fn<(id: string, state: unknown) => Promise<HomeRefreshResult>>()
      .mockResolvedValueOnce({ status: "failed" })
      .mockResolvedValueOnce(ready("second"));
    render(zone(refresh));
    await advance(MINUTE);
    expect(screen.getByTestId("figures")).toHaveTextContent("first");
    await advance(MINUTE);
    expect(screen.getByTestId("figures")).toHaveTextContent("second");
  });

  it("keeps the figures when the call itself throws", async () => {
    const refresh = vi.fn().mockRejectedValue(new Error("offline"));
    render(zone(refresh));
    await advance(MINUTE);
    expect(screen.getByTestId("figures")).toHaveTextContent("first");
  });

  it("sends a signed-out person to sign in", async () => {
    const refresh = vi.fn(async (): Promise<HomeRefreshResult> => ({ status: "signedOut" }));
    render(zone(refresh));
    await advance(MINUTE);
    expect(routerRefresh).toHaveBeenCalledTimes(1);
  });

  it("drops a refreshed block when the page draws it again, for a new period", async () => {
    const refresh = vi.fn(async () => ready("second"));
    const { rerender } = render(zone(refresh));
    await advance(MINUTE);
    expect(screen.getByTestId("figures")).toHaveTextContent("second");
    rerender(zone(refresh, { children: <p data-testid="figures">new period</p> }));
    expect(screen.getByTestId("figures")).toHaveTextContent("new period");
  });

  it("ignores a read that finishes after the page drew the block again", async () => {
    const { refresh, finish } = pendingRead();
    const { rerender } = render(zone(refresh));
    await advance(MINUTE);
    rerender(zone(refresh, { children: <p data-testid="figures">new period</p> }));
    await act(async () => finish(ready("stale answer")));
    expect(screen.getByTestId("figures")).toHaveTextContent("new period");
  });
});

describe("the caption of a refreshing block", () => {
  const caption = (generatedAt: string) => (
    <HomeFreshnessCaption caption="Last 30 days" generatedAt={generatedAt} retry={null} />
  );

  it("says nothing while the figures are under a minute old", () => {
    render(zone(vi.fn(), { children: caption("2026-12-27T14:29:30.000Z") }));
    expect(screen.queryByText(/updated/)).not.toBeInTheDocument();
  });

  it("says when the figures were taken once they are more than a minute old", async () => {
    render(zone(vi.fn(), { everyMs: 10 * MINUTE, children: caption(START.toISOString()) }));
    expect(screen.queryByText(/updated/)).not.toBeInTheDocument();
    await advance(MINUTE + 15_000);
    expect(screen.getByText(/Last 30 days · updated/)).toBeInTheDocument();
  });

  it("says a refresh failed, with the time shown and Try again that asks again", async () => {
    const refresh = vi
      .fn<(id: string, state: unknown) => Promise<HomeRefreshResult>>()
      .mockResolvedValueOnce({ status: "failed" })
      .mockResolvedValueOnce({ status: "ready", node: caption(START.toISOString()) });
    render(zone(refresh, { children: caption(START.toISOString()) }));
    await advance(MINUTE);
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent(/Couldn't refresh · showing \d\d:\d\d · Try again/);
    await act(async () => screen.getByRole("button", { name: "Try again" }).click());
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Couldn't refresh/)).not.toBeInTheDocument();
  });

  it("says refreshing only when a read is slow", async () => {
    const { refresh, finish } = pendingRead();
    render(zone(refresh, { children: caption(START.toISOString()) }));
    await advance(MINUTE);
    expect(screen.queryByText(/refreshing/)).not.toBeInTheDocument();
    await advance(1000);
    expect(screen.getByText(/refreshing/)).toBeInTheDocument();
    await act(async () => finish({ status: "ready", node: caption(new Date().toISOString()) }));
    expect(screen.queryByText(/refreshing/)).not.toBeInTheDocument();
  });
});

describe("a caption outside a refreshing block", () => {
  it("uses the clock it is given", () => {
    render(
      <HomeFreshnessCaption
        caption="Last 30 days"
        generatedAt="2026-12-27T14:00:00.000Z"
        now={START}
        retry={<a href="/admin">Try again</a>}
      />,
    );
    expect(screen.getByText(/Last 30 days · updated/)).toBeInTheDocument();
  });

  it("offers the page's own Try again when told a refresh failed", () => {
    render(
      <HomeFreshnessCaption
        caption="Last 30 days"
        refreshFailed={{ shown: "14:25" }}
        retry={<a href="/admin">Try again</a>}
      />,
    );
    expect(screen.getByRole("link", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't refresh · showing 14:25");
  });
});
