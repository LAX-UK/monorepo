import { createClockSource, createClockStore, replaceDefaultClockStore } from "@auction/ui/clock";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveSaleStatus, LiveStripClock } from "./live-strip-clock";
import { liveStatus } from "./live-strip-status";

vi.mock("@/lib/time/browser-clock-sync.client", () => ({
  ensureServerClockSync: () => undefined,
  browserClockSync: () => ({
    observeServerNow: () => undefined,
    notifyReconnected: () => undefined,
  }),
}));

const START = Date.parse("2026-12-21T17:00:00.000Z");
const iso = (offsetMs: number) => new Date(START + offsetMs).toISOString();
const MIN = 60_000;

let hidden = false;
const listeners = new Set<() => void>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  hidden = false;
  listeners.clear();
  replaceDefaultClockStore(
    createClockStore({
      source: createClockSource({ wallNow: () => Date.now(), monotonicNow: () => Date.now() }),
      visibility: {
        isVisible: () => !hidden,
        onChange(callback) {
          listeners.add(callback);
          return () => listeners.delete(callback);
        },
      },
    }),
  );
});
afterEach(() => {
  replaceDefaultClockStore(null);
  vi.useRealTimers();
});

function strip(rows: { closesAt?: string; lot?: { number: number; of: number } }[]) {
  const closesAt = rows.flatMap((row) => (row.closesAt && !row.lot ? [row.closesAt] : []));
  return render(
    <LiveStripClock serverNowMs={START} closesAt={closesAt}>
      {rows.map((row, i) => (
        <p key={row.closesAt ?? i} data-testid={`row-${i}`}>
          <LiveSaleStatus lot={row.lot} firstLotClosesAt={row.closesAt} closesFrom="18:00 GMT" />
        </p>
      ))}
    </LiveStripClock>,
  );
}

describe("liveStatus", () => {
  const input = (offsetMs: number) => ({
    firstLotClosesAt: iso(offsetMs),
    closesFrom: "18:00 GMT",
  });
  it("counts minutes above an hour and seconds through the final hour, always with the time", () => {
    expect(liveStatus(input(3 * 3_600_000 + 28 * MIN), START).text).toBe(
      "First lot closes in 3h 28m · 18:00 GMT",
    );
    expect(liveStatus(input(42 * MIN + 8_000), START).text).toBe(
      "First lot closes in 42m 08s · 18:00 GMT",
    );
    expect(liveStatus(input(59 * MIN + 59_000), START).text).toContain("59m 59s");
    expect(liveStatus(input(60 * MIN), START).text).toContain("1h 00m");
  });
  it("gives the date beyond seven days and a count from seven", () => {
    expect(liveStatus(input(8 * 86_400_000), START).text).toBe("First lot closes 18:00 GMT");
    expect(liveStatus(input(7 * 86_400_000), START).text).toContain("7d 00h 00m");
  });
  it("says closing now at zero and for a lot in progress", () => {
    expect(liveStatus(input(0), START)).toMatchObject({
      text: "First lot closing now",
      announce: true,
    });
    expect(liveStatus({ lot: { number: 17, of: 180 } }, START)).toMatchObject({
      text: "Lot 17 of 180 · closing now",
      announce: true,
    });
  });
});

describe("the live strip clock", () => {
  it("ticks each second in the final hour", () => {
    strip([{ closesAt: iso(42 * MIN + 8_000) }]);
    expect(screen.getByTestId("row-0")).toHaveTextContent(
      "First lot closes in 42m 08s · 18:00 GMT",
    );
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("42m 07s");
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("42m 02s");
  });

  it("changes by the minute above an hour, then switches to seconds", () => {
    strip([{ closesAt: iso(62 * MIN + 30_000) }]);
    expect(screen.getByTestId("row-0")).toHaveTextContent("1h 02m");
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("1h 02m");
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("1h 01m");
    act(() => {
      vi.advanceTimersByTime(MIN + 1_000);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("1h 00m");
    act(() => {
      vi.advanceTimersByTime(2 * MIN);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("58m 58s");
  });

  it("uses one timer for every row", () => {
    strip([{ closesAt: iso(10 * MIN) }, { closesAt: iso(20 * MIN) }, { closesAt: iso(30 * MIN) }]);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("holds no timer while the tab is hidden and catches up when it returns", () => {
    strip([{ closesAt: iso(10 * MIN) }]);
    act(() => {
      hidden = true;
      for (const callback of listeners) callback();
    });
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("10m 00s");
    act(() => {
      hidden = false;
      for (const callback of listeners) callback();
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("9m 30s");
    expect(vi.getTimerCount()).toBe(1);
  });

  it("clears its timer on unmount", () => {
    const { unmount } = strip([{ closesAt: iso(10 * MIN) }]);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("switches to closing now at zero and announces only that", () => {
    strip([{ closesAt: iso(3_000) }]);
    const status = () => screen.getByRole("status");
    expect(status()).toBeEmptyDOMElement();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(status()).toBeEmptyDOMElement();
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByTestId("row-0")).toHaveTextContent("First lot closing now");
    expect(status()).toHaveTextContent("First lot closing now");
  });

  it("keeps the ticking text out of any live region and the time with its zone", () => {
    const { container } = strip([{ closesAt: iso(42 * MIN) }]);
    const live = container.querySelector("[data-live-status]");
    expect(live).toHaveClass("tabular-nums");
    expect(live?.closest("[aria-live]")).toBeNull();
    expect(screen.getByText("· 18:00 GMT")).toHaveClass("whitespace-nowrap");
  });

  it("shows a lot closing now without a countdown", () => {
    strip([{ lot: { number: 17, of: 180 } }]);
    expect(screen.getByTestId("row-0")).toHaveTextContent("Lot 17 of 180 · closing now");
    expect(vi.getTimerCount()).toBe(0);
  });
});
