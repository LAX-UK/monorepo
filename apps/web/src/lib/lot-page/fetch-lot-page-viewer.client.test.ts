import {
  LOT_PAGE_VIEWER_TIMEOUT_MS,
  fetchLotPageViewer,
} from "@/lib/lot-page/fetch-lot-page-viewer.client";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchLotPageViewer", () => {
  it("gives up on a read that never answers, so the page can go on as signed out", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const outcome = fetchLotPageViewer("lot-1").then(
      () => "answered",
      () => "gave up",
    );
    await vi.advanceTimersByTimeAsync(LOT_PAGE_VIEWER_TIMEOUT_MS + 1);
    await expect(outcome).resolves.toBe("gave up");
  });

  it("returns the viewer from the answer", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ data: { isAuthenticated: true } }));
    await expect(fetchLotPageViewer("lot-1")).resolves.toEqual({ isAuthenticated: true });
  });

  it("returns null when the read is refused", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    await expect(fetchLotPageViewer("lot-1")).resolves.toBeNull();
  });
});
