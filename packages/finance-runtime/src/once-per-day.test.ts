import { describe, expect, it } from "vitest";
import { OncePerDay } from "./once-per-day.js";

describe("OncePerDay", () => {
  it("lets a key through once, then again after a day", () => {
    let now = 1_000;
    const gate = new OncePerDay(() => now);
    expect(gate.firstToday("lot-1:x")).toBe(true);
    now += 60_000;
    expect(gate.firstToday("lot-1:x")).toBe(false);
    expect(gate.firstToday("lot-2:x")).toBe(true);
    now += 24 * 60 * 60 * 1000;
    expect(gate.firstToday("lot-1:x")).toBe(true);
  });
});
