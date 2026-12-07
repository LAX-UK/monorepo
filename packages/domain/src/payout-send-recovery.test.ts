import { describe, expect, it } from "vitest";
import {
  PENDING_STALE_AFTER_MS,
  SEND_STALLED_AFTER_MS,
  UNKNOWN_ALERT_AFTER_MS,
  UNKNOWN_EXPIRES_AFTER_MS,
  judgeUnresolvedTransfer,
  sendHasStalled,
} from "./payout-send-recovery.js";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe("judgeUnresolvedTransfer", () => {
  it("adopts a transfer Stripe holds, however old", () => {
    expect(
      judgeUnresolvedTransfer({
        status: "outcome_unknown",
        unresolvedSince: ago(UNKNOWN_EXPIRES_AFTER_MS * 3),
        lookup: "found",
        now: NOW,
      }),
    ).toEqual({ adopt: true, expire: false, alert: false });
  });

  it("does nothing, and says nothing, about a young transfer Stripe does not show yet", () => {
    expect(
      judgeUnresolvedTransfer({
        status: "outcome_unknown",
        unresolvedSince: ago(UNKNOWN_ALERT_AFTER_MS - 1),
        lookup: "not_found",
        now: NOW,
      }),
    ).toEqual({ adopt: false, expire: false, alert: false });
  });

  it("raises an unknown transfer after an hour", () => {
    expect(
      judgeUnresolvedTransfer({
        status: "outcome_unknown",
        unresolvedSince: ago(UNKNOWN_ALERT_AFTER_MS),
        lookup: "not_found",
        now: NOW,
      }),
    ).toEqual({ adopt: false, expire: false, alert: true });
  });

  it("gives up only after a full period of Stripe showing nothing", () => {
    const base = { status: "outcome_unknown", lookup: "not_found", now: NOW } as const;
    expect(
      judgeUnresolvedTransfer({ ...base, unresolvedSince: ago(UNKNOWN_EXPIRES_AFTER_MS - 1) })
        .expire,
    ).toBe(false);
    expect(
      judgeUnresolvedTransfer({ ...base, unresolvedSince: ago(UNKNOWN_EXPIRES_AFTER_MS) }),
    ).toEqual({
      adopt: false,
      expire: true,
      alert: false,
    });
  });

  it.each(["blocked", "lookup_failed"] as const)(
    "never gives up on a transfer whose lookup was %s",
    (lookup) => {
      const out = judgeUnresolvedTransfer({
        status: "outcome_unknown",
        unresolvedSince: ago(UNKNOWN_EXPIRES_AFTER_MS * 5),
        lookup,
        now: NOW,
      });
      expect(out).toEqual({ adopt: false, expire: false, alert: true });
    },
  );

  it("never gives up on a transfer that is still pending: its own key resumes it", () => {
    expect(
      judgeUnresolvedTransfer({
        status: "pending",
        unresolvedSince: ago(UNKNOWN_EXPIRES_AFTER_MS * 5),
        lookup: "not_found",
        now: NOW,
      }).expire,
    ).toBe(false);
  });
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
