import type {
  CreateNotificationRow,
  INotificationWriteRepository,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { INotificationFanoutReader } from "../../interfaces/notification-fanout.reader.js";
import {
  amountCappedRow,
  fanoutAmountCappedAtCeiling,
  formatCappedMoney,
} from "./amount-capped-fanout.js";
import type { AmountCappedAtCeilingPayload } from "./notification-fanout-helpers.js";

const payload: AmountCappedAtCeilingPayload = {
  channel: "auto_bid",
  amount: "250000000.00",
  ceiling: "100000000.00",
  lot_id: "lot-1",
  bidder_user_id: "user-1",
};

/** A write repository that skips a row whose dedupe key it has seen, as the real one does. */
function fakeWriter() {
  const stored: CreateNotificationRow[] = [];
  const seen = new Set<string>();
  const repo: INotificationWriteRepository = {
    createMany: vi.fn(async (rows: CreateNotificationRow[]) => {
      for (const row of rows) {
        if (row.dedupeKey && seen.has(`${row.userId}:${row.dedupeKey}`)) continue;
        if (row.dedupeKey) seen.add(`${row.userId}:${row.dedupeKey}`);
        stored.push(row);
      }
      return [];
    }),
  };
  return { repo, stored };
}

const reader = (lotNumber: number | null) =>
  ({ getLotNumber: vi.fn(async () => lotNumber) }) as unknown as INotificationFanoutReader;

describe("formatCappedMoney", () => {
  it("prints whole pounds without pence, as the lot page does", () => {
    expect(formatCappedMoney("100000000.00")).toBe("£100,000,000");
    expect(formatCappedMoney("99999999.50")).toBe("£99,999,999.50");
  });
});

describe("amountCappedRow", () => {
  it("builds the in-app row with the design's copy, the lot and the account", () => {
    expect(amountCappedRow({ payload, lotNumber: 12, legalEntityId: "le-1" })).toMatchObject({
      userId: "user-1",
      type: "bid_amount_capped",
      title: "Your maximum on lot 12 was lowered",
      message:
        "Your maximum was above £100,000,000, the most lax bid accepts on this lot, so we bid up to £100,000,000 for you.",
      lotId: "lot-1",
      legalEntityId: "le-1",
    });
  });
});

describe("fanoutAmountCappedAtCeiling", () => {
  it("tells the bidder once per maximum, however many times it is capped", async () => {
    const { repo, stored } = fakeWriter();
    const args = {
      notificationFanoutReader: reader(12),
      notificationWriteRepo: repo,
      legalEntityId: null,
      payload,
    };
    await fanoutAmountCappedAtCeiling(args);
    await fanoutAmountCappedAtCeiling(args); // a replay, or another proxy step, records it again
    expect(stored).toHaveLength(1);
  });

  it("tells the bidder again for a different maximum on the same lot", async () => {
    const { repo, stored } = fakeWriter();
    const base = {
      notificationFanoutReader: reader(12),
      notificationWriteRepo: repo,
      legalEntityId: null,
    };
    await fanoutAmountCappedAtCeiling({ ...base, payload });
    await fanoutAmountCappedAtCeiling({ ...base, payload: { ...payload, amount: "300000000.00" } });
    expect(stored).toHaveLength(2);
  });

  it("writes nothing for an event that names no bidder or lot", async () => {
    const { repo, stored } = fakeWriter();
    const base = {
      notificationFanoutReader: reader(12),
      notificationWriteRepo: repo,
      legalEntityId: null,
    };
    await fanoutAmountCappedAtCeiling({ ...base, payload: { ...payload, bidder_user_id: "" } });
    await fanoutAmountCappedAtCeiling({ ...base, payload: { ...payload, lot_id: "" } });
    expect(stored).toHaveLength(0);
  });

  it("still tells the bidder when the lot has no number", async () => {
    const { repo, stored } = fakeWriter();
    await fanoutAmountCappedAtCeiling({
      notificationFanoutReader: reader(null),
      notificationWriteRepo: repo,
      legalEntityId: null,
      payload,
    });
    expect(stored[0]?.title).toBe("Your maximum on this lot was lowered");
  });
});
