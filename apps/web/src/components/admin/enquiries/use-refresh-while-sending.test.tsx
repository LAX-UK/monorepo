import type { EnquiryStaffReply } from "@/lib/data/http/admin-enquiries.schema";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { staffReply } from "./enquiry.fixture";
import { useRefreshWhileSending } from "./use-refresh-while-sending";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}));

const sending = [staffReply({ id: "s1", status: "sending" })];
const sent = [staffReply({ id: "s1", status: "sent" })];

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** In one-second steps, each flushed by React, as a real clock would let renders settle between ticks. */
async function advance(ms: number) {
  for (let left = ms; left > 0; left -= 1_000) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(1_000, left)));
  }
}

describe("useRefreshWhileSending", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockReset();
    setVisibility("visible");
  });
  afterEach(() => vi.useRealTimers());

  it("refreshes every 5s for 30s, then every 15s, while a reply is sending", async () => {
    renderHook(() => useRefreshWhileSending(sending));
    await advance(4_999);
    expect(refresh).not.toHaveBeenCalled();
    await advance(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(25_000);
    expect(refresh).toHaveBeenCalledTimes(6);
    await advance(14_999);
    expect(refresh).toHaveBeenCalledTimes(6);
    await advance(1);
    expect(refresh).toHaveBeenCalledTimes(7);
  });

  it("stops as soon as nothing is sending", async () => {
    const { rerender } = renderHook(({ replies }) => useRefreshWhileSending(replies), {
      initialProps: { replies: sending as EnquiryStaffReply[] },
    });
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender({ replies: sent });
    await advance(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("gives up after 5 minutes", async () => {
    renderHook(() => useRefreshWhileSending(sending));
    await advance(5 * 60_000);
    const calls = refresh.mock.calls.length;
    expect(calls).toBe(6 + 18);
    await advance(10 * 60_000);
    expect(refresh).toHaveBeenCalledTimes(calls);
  });

  it("pauses while the tab is hidden and picks up when it is visible", async () => {
    renderHook(() => useRefreshWhileSending(sending));
    setVisibility("hidden");
    await advance(60_000);
    expect(refresh).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(15_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("does not refresh when nothing is sending", async () => {
    renderHook(() => useRefreshWhileSending(sent));
    await advance(60_000);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("does not refresh for a delayed reply", async () => {
    renderHook(() => useRefreshWhileSending([staffReply({ id: "s1", status: "delayed" })]));
    await advance(60_000);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("clears its timer on unmount", async () => {
    const { unmount } = renderHook(() => useRefreshWhileSending(sending));
    unmount();
    await advance(60_000);
    expect(refresh).not.toHaveBeenCalled();
  });
});
