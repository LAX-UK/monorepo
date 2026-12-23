import { staffReply } from "@/components/admin/enquiries/enquiry.fixture";
import { describe, expect, it } from "vitest";
import {
  awaitingOutboxKey,
  isAwaitingOutbox,
  nextRefreshDelay,
} from "./enquiry-reply-refresh-schedule";

describe("the refresh schedule", () => {
  it("asks every 5 seconds for the first 30 seconds", () => {
    expect(nextRefreshDelay(0)).toBe(5_000);
    expect(nextRefreshDelay(29_999)).toBe(5_000);
  });

  it("then every 15 seconds", () => {
    expect(nextRefreshDelay(30_000)).toBe(15_000);
    expect(nextRefreshDelay(299_999)).toBe(15_000);
  });

  it("gives up after 5 minutes", () => {
    expect(nextRefreshDelay(300_000)).toBeNull();
    expect(nextRefreshDelay(900_000)).toBeNull();
  });
});

describe("which replies are waiting", () => {
  it("counts Sending only", () => {
    expect(isAwaitingOutbox({ status: "sending" })).toBe(true);
    for (const status of [
      "sent",
      "delivered",
      "delayed",
      "bounced",
      "blocked",
      "not_sent",
    ] as const) {
      expect(isAwaitingOutbox({ status })).toBe(false);
    }
  });

  it("keys on the waiting ids, whatever the order", () => {
    const replies = [
      staffReply({ id: "b", status: "sending" }),
      staffReply({ id: "c", status: "sent" }),
      staffReply({ id: "a", status: "sending" }),
    ];
    expect(awaitingOutboxKey(replies)).toBe("a,b");
    expect(awaitingOutboxKey([staffReply({ id: "a", status: "delivered" })])).toBe("");
  });
});
