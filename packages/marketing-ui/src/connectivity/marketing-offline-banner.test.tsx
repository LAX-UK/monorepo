import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MARKETING_OFFLINE_BANNER_MESSAGE,
  MarketingOfflineBanner,
} from "./marketing-offline-banner.js";
import { useBrowserOnline } from "./use-browser-online.js";

let serverUp = true;
const fetchMock = vi.fn(async () => {
  if (!serverUp) throw new TypeError("Failed to fetch");
  return new Response("{}");
});

let probeCount = 0;
/** Ports are shared per path for the page's life, so each test takes its own path. */
function freshProbePath() {
  probeCount += 1;
  return `/health/live?test=${probeCount}`;
}

async function goOffline() {
  serverUp = false;
  await act(async () => {
    window.dispatchEvent(new Event("offline"));
    await vi.advanceTimersByTimeAsync(2_500);
  });
}

async function comeBack() {
  serverUp = true;
  await act(async () => {
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  serverUp = true;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useBrowserOnline", () => {
  it("starts online and makes no check while the browser is online", () => {
    const { result } = renderHook(() => useBrowserOnline(freshProbePath()));
    expect(result.current).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("turns offline once the product's health route cannot be reached, and back online", async () => {
    const probePath = freshProbePath();
    const { result } = renderHook(() => useBrowserOnline(probePath));

    await goOffline();
    expect(fetchMock).toHaveBeenCalledWith(
      probePath,
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(result.current).toBe(false);

    await comeBack();
    expect(result.current).toBe(true);
  });

  it("stays online when the browser reports offline but the server still answers", async () => {
    const { result } = renderHook(() => useBrowserOnline(freshProbePath()));
    await act(async () => {
      window.dispatchEvent(new Event("offline"));
      await vi.advanceTimersByTimeAsync(2_500);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(true);
  });
});

describe("MarketingOfflineBanner", () => {
  it("renders nothing while online", () => {
    const { container } = render(<MarketingOfflineBanner probePath={freshProbePath()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("announces Bid's offline wording politely as a status while offline", async () => {
    render(<MarketingOfflineBanner probePath={freshProbePath()} />);
    await goOffline();

    const banner = screen.getByRole("status");
    expect(banner).toHaveAttribute("aria-live", "polite");
    expect(banner).toHaveAttribute("data-testid", "browser-offline-banner");
    expect(banner).toHaveTextContent(
      "You are offline. Some features may be unavailable until your connection returns.",
    );
    expect(MARKETING_OFFLINE_BANNER_MESSAGE).toBe(
      "You are offline. Some features may be unavailable until your connection returns.",
    );

    await comeBack();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("has no axe violations while shown", async () => {
    const { container } = render(<MarketingOfflineBanner probePath={freshProbePath()} />);
    await goOffline();
    vi.useRealTimers();
    const axe = (await import("axe-core")).default;
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
