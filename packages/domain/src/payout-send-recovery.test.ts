import { describe, expect, it } from "vitest";
import {
  LONGEST_TRANSFER_STEP_MS,
  PENDING_STALE_AFTER_MS,
  SEND_STALLED_AFTER_MS,
  STRIPE_TRANSFER_REQUEST_TIMEOUT_MS,
  UNKNOWN_ALERT_AFTER_MS,
  UNKNOWN_NEEDS_ATTENTION_AFTER_MS,
  judgeUnresolvedTransfer,
  requeueDue,
  sendHasStalled,
} from "./payout-send-recovery.js";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe("judgeUnresolvedTransfer", () => {
  it("adopts a transfer Stripe holds, however old", () => {
    expect(
      judgeUnresolvedTransfer({
        unresolvedSince: ago(UNKNOWN_NEEDS_ATTENTION_AFTER_MS * 3),
        lookup: "found",
        now: NOW,
      }),
    ).toEqual({ adopt: true, alert: false, needsAttention: false });
  });

  it("says nothing about a young transfer Stripe does not show yet", () => {
    expect(
      judgeUnresolvedTransfer({
        unresolvedSince: ago(UNKNOWN_ALERT_AFTER_MS - 1),
        lookup: "not_found",
        now: NOW,
      }),
    ).toEqual({ adopt: false, alert: false, needsAttention: false });
  });

  it("raises an unknown transfer after an hour", () => {
    expect(
      judgeUnresolvedTransfer({
        unresolvedSince: ago(UNKNOWN_ALERT_AFTER_MS),
        lookup: "not_found",
        now: NOW,
      }),
    ).toEqual({ adopt: false, alert: true, needsAttention: false });
  });

  it("marks the payout as needing attention after a day, and still never gives up on the transfer", () => {
    const base = { lookup: "not_found", now: NOW } as const;
    expect(
      judgeUnresolvedTransfer({
        ...base,
        unresolvedSince: ago(UNKNOWN_NEEDS_ATTENTION_AFTER_MS - 1),
      }).needsAttention,
    ).toBe(false);
    const day = judgeUnresolvedTransfer({
      ...base,
      unresolvedSince: ago(UNKNOWN_NEEDS_ATTENTION_AFTER_MS * 10),
    });
    expect(day).toEqual({ adopt: false, alert: true, needsAttention: true });
    expect(day).not.toHaveProperty("expire");
  });

  it.each(["blocked", "lookup_failed"] as const)(
    "treats a %s lookup like one that found nothing",
    (lookup) => {
      expect(
        judgeUnresolvedTransfer({ unresolvedSince: ago(UNKNOWN_ALERT_AFTER_MS), lookup, now: NOW }),
      ).toEqual({ adopt: false, alert: true, needsAttention: false });
    },
  );
});

describe("sendHasStalled", () => {
  it("is stalled from fifteen minutes", () => {
    expect(sendHasStalled(ago(SEND_STALLED_AFTER_MS - 1), NOW)).toBe(false);
    expect(sendHasStalled(ago(SEND_STALLED_AFTER_MS), NOW)).toBe(true);
  });

  it("looks at a pending transfer no later than it looks at a stalled send", () => {
    expect(PENDING_STALE_AFTER_MS).toBeLessThanOrEqual(SEND_STALLED_AFTER_MS);
  });

  it("calls a pending transfer stale only well beyond the longest its request can take", () => {
    expect(LONGEST_TRANSFER_STEP_MS).toBe(2 * (3 * STRIPE_TRANSFER_REQUEST_TIMEOUT_MS + 6_000));
    expect(PENDING_STALE_AFTER_MS).toBeGreaterThanOrEqual(5 * LONGEST_TRANSFER_STEP_MS);
  });
});

describe("requeueDue", () => {
  const due = (requeueCount: number, minutes: number) =>
    requeueDue({ lastActivityAt: ago(minutes * 60_000), requeueCount, now: NOW });

  it("queues a stalled send again after fifteen minutes, then waits twice as long each time", () => {
    expect(due(0, 14)).toBe(false);
    expect(due(0, 15)).toBe(true);
    expect(due(1, 29)).toBe(false);
    expect(due(1, 30)).toBe(true);
    expect(due(2, 59)).toBe(false);
    expect(due(2, 60)).toBe(true);
  });

  it("never stops, waiting at most six hours between times", () => {
    expect(due(50, 359)).toBe(false);
    expect(due(50, 360)).toBe(true);
  });
});
