import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveWithin } from "./resolve-within";

afterEach(() => {
  vi.useRealTimers();
});

describe("resolveWithin", () => {
  it("returns the result when it arrives in time", async () => {
    expect(await resolveWithin(Promise.resolve("done"), 50, "late")).toBe("done");
  });

  it("returns the fallback when the work rejects", async () => {
    expect(await resolveWithin(Promise.reject(new Error("down")), 50, "late")).toBe("late");
  });

  it("returns the fallback at the deadline and lets the work finish", async () => {
    vi.useFakeTimers();
    let finish: (value: string) => void = () => {};
    const work = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const pending = resolveWithin(work, 1200, "late");
    await vi.advanceTimersByTimeAsync(1200);
    expect(await pending).toBe("late");
    finish("done");
    expect(await work).toBe("done");
  });
});
