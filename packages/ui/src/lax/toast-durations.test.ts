import { describe, expect, it } from "vitest";
import { TOAST_DURATION_MS, UNDO_TOAST_DURATION_MS } from "./toast-durations.js";

describe("toast durations", () => {
  it("keeps a plain toast at 5s and gives one with Undo twice that", () => {
    expect(TOAST_DURATION_MS).toBe(5000);
    expect(UNDO_TOAST_DURATION_MS).toBe(10_000);
    expect(UNDO_TOAST_DURATION_MS).toBeGreaterThan(TOAST_DURATION_MS);
  });
});
