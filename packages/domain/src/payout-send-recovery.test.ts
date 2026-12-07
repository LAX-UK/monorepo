import { describe, expect, it } from "vitest";
import {
  PENDING_STALE_AFTER_MS,
  SEND_STALLED_AFTER_MS,
  UNKNOWN_ALERT_AFTER_MS,
  UNKNOWN_NEEDS_ATTENTION_AFTER_MS,
  judgeUnresolvedTransfer,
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

  it("looks at a pending transfer before it looks at a stalled send", () => {
    expect(PENDING_STALE_AFTER_MS).toBeLessThan(SEND_STALLED_AFTER_MS);
  });
});
