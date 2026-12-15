import { afterEach, describe, expect, it, vi } from "vitest";
import { MENU_TILES_TIMEOUT_MS, loadMenuTiles } from "./load-menu-asides.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("loadMenuTiles", () => {
  it("returns each adapter's tiles under its section id", async () => {
    const result = await loadMenuTiles({
      auctions: async () => [{ id: "a" }],
      results: async () => [{ id: "r1" }, { id: "r2" }],
    });
    expect(result.auctions).toEqual([{ id: "a" }]);
    expect(result.results).toEqual([{ id: "r1" }, { id: "r2" }]);
  });

  it("caps the wait at 1.2 seconds by default", () => {
    expect(MENU_TILES_TIMEOUT_MS).toBe(1200);
  });

  it("returns null for an empty read, so the caller shows the plain list", async () => {
    expect((await loadMenuTiles({ a: async () => [] })).a).toBeNull();
  });

  it("returns null for a rejected read, and for a synchronous throw", async () => {
    const result = await loadMenuTiles({
      rejects: async () => {
        throw new Error("down");
      },
      throws: () => {
        throw new Error("sync");
      },
    });
    expect(result).toEqual({ rejects: null, throws: null });
  });

  it("returns null for a read slower than the cap and tiles for one inside it", async () => {
    vi.useFakeTimers();
    const pending = loadMenuTiles(
      { slow: () => new Promise<string[]>(() => {}), quick: async () => ["x"] },
      1200,
    );
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(1199);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ slow: null, quick: ["x"] });
  });

  it("runs the adapters in parallel, so one slow menu does not delay the others", async () => {
    vi.useFakeTimers();
    const started: string[] = [];
    const adapter = (id: string) => () => {
      started.push(id);
      return new Promise<string[]>(() => {});
    };
    void loadMenuTiles({ a: adapter("a"), b: adapter("b") }, 1200);
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual(["a", "b"]);
  });

  it("leaves a slow read running so it can still fill a cache", async () => {
    vi.useFakeTimers();
    let finished = false;
    const slow = () =>
      new Promise<string[]>((resolve) => {
        setTimeout(() => {
          finished = true;
          resolve(["late"]);
        }, 3000);
      });
    const pending = loadMenuTiles({ slow }, 1200);
    await vi.advanceTimersByTimeAsync(1200);
    expect((await pending).slow).toBeNull();
    await vi.advanceTimersByTimeAsync(2000);
    expect(finished).toBe(true);
  });

  it("returns an empty record for no adapters", async () => {
    expect(await loadMenuTiles({})).toEqual({});
  });
});
