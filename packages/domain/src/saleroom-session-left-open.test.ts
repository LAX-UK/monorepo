import { describe, expect, it } from "vitest";
import {
  SALEROOM_SESSION_IDLE_MS,
  isSaleroomSessionLeftOpen,
  saleroomSessionAlertDay,
  saleroomSessionLeftOpen,
} from "./saleroom-session-left-open.js";

const at = (iso: string) => new Date(iso);
const NOW = at("2026-12-07T12:00:00Z");
const END_PASSED = at("2026-12-07T09:00:00Z");

const facts = (over: Partial<Parameters<typeof isSaleroomSessionLeftOpen>[0]> = {}) => ({
  status: "live" as const,
  lastActivityAt: at("2026-12-07T08:00:00Z"),
  saleEndTime: END_PASSED,
  now: NOW,
  ...over,
});

describe("isSaleroomSessionLeftOpen", () => {
  it("is true for a live session, past its planned end, quiet for hours", () => {
    expect(isSaleroomSessionLeftOpen(facts())).toBe(true);
  });

  it("treats a paused session the same as a live one", () => {
    expect(isSaleroomSessionLeftOpen(facts({ status: "paused" }))).toBe(true);
  });

  it.each(["pending", "ended"] as const)("is never true for a %s session", (status) => {
    expect(isSaleroomSessionLeftOpen(facts({ status }))).toBe(false);
  });

  it("is false while the sale's planned end has not passed", () => {
    expect(isSaleroomSessionLeftOpen(facts({ saleEndTime: at("2026-12-07T12:00:01Z") }))).toBe(
      false,
    );
  });

  it("counts a planned end of exactly now as passed", () => {
    expect(isSaleroomSessionLeftOpen(facts({ saleEndTime: NOW }))).toBe(true);
  });

  it("needs the room to have been quiet for exactly 2 hours or more", () => {
    const exactly = new Date(NOW.getTime() - SALEROOM_SESSION_IDLE_MS);
    const justUnder = new Date(NOW.getTime() - SALEROOM_SESSION_IDLE_MS + 1);
    expect(isSaleroomSessionLeftOpen(facts({ lastActivityAt: exactly }))).toBe(true);
    expect(isSaleroomSessionLeftOpen(facts({ lastActivityAt: justUnder }))).toBe(false);
  });

  it("is false when something happened a moment ago", () => {
    expect(isSaleroomSessionLeftOpen(facts({ lastActivityAt: at("2026-12-07T11:59:00Z") }))).toBe(
      false,
    );
  });
});

describe("saleroomSessionLeftOpen", () => {
  it("states whole hours of quiet and the planned end", () => {
    expect(saleroomSessionLeftOpen(facts({ lastActivityAt: at("2026-12-07T08:30:00Z") }))).toEqual({
      idleHours: 3,
      saleEndTime: END_PASSED,
    });
  });

  it("is null when the session is not left open", () => {
    expect(saleroomSessionLeftOpen(facts({ status: "ended" }))).toBeNull();
  });
});

describe("saleroomSessionAlertDay", () => {
  it("is the UTC calendar day", () => {
    expect(saleroomSessionAlertDay(at("2026-12-07T23:59:59Z"))).toBe("2026-12-07");
    expect(saleroomSessionAlertDay(at("2026-12-08T00:00:00Z"))).toBe("2026-12-08");
  });
});
