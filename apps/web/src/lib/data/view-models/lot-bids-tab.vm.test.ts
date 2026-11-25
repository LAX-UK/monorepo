import type { Bid } from "@auction/types";
import { describe, expect, it } from "vitest";
import { buildLotBidsTableRows, buildScheduledMaximumRows } from "./lot-bids-tab.vm";

function bid(id: string, amount: string, createdAt: string, isWinning = false): Bid {
  return {
    id,
    lotId: "lot_1",
    bidderId: "user-seed-estate-owner",
    amount,
    isWinning,
    isAutoBid: false,
    maxAutoBidAmount: null,
    createdAt: new Date(createdAt),
  };
}

describe("buildLotBidsTableRows", () => {
  it("lists the newest bid first, and bids placed at the same moment by amount then id", () => {
    const rows = buildLotBidsTableRows(
      [
        bid("b", "105", "2026-11-25T10:00:30Z"),
        bid("a", "151", "2026-11-25T10:00:30Z", true),
        bid("c", "103", "2026-11-25T10:00:10Z"),
        bid("d", "104", "2026-11-25T10:00:10Z"),
        bid("e", "104", "2026-11-25T10:00:10Z"),
      ],
      {},
    );
    expect(rows.map((row) => row.id)).toEqual(["a", "b", "d", "e", "c"]);
    expect(rows[0]?.isWinning).toBe(true);
  });

  it("shows the bidder's name, and never a cut-off id when the name is missing", () => {
    const named = buildLotBidsTableRows([bid("a", "100", "2026-11-25T10:00:00Z")], {
      "user-seed-estate-owner": "Estate Owner",
    });
    expect(named[0]?.bidderLabel).toBe("Estate Owner");
    const unnamed = buildLotBidsTableRows([bid("a", "100", "2026-11-25T10:00:00Z")], {});
    expect(unnamed[0]?.bidderLabel).toBe("Unknown bidder");
    expect(unnamed[0]?.bidderId).toBe("user-seed-estate-owner");
  });

  it("labels scheduled maximums with the same name, or the same fallback, as the bids", () => {
    const maximum = {
      id: "max_1",
      lotId: "lot_1",
      userId: "user-seed-estate-owner",
      buyerLegalEntityId: "acct",
      maxAmount: "500.00",
      placedAt: new Date("2026-11-24T10:00:00Z"),
    };
    expect(
      buildScheduledMaximumRows([maximum], { "user-seed-estate-owner": "Estate Owner" })[0]
        ?.bidderLabel,
    ).toBe("Estate Owner");
    expect(buildScheduledMaximumRows([maximum], {})[0]?.bidderLabel).toBe("Unknown bidder");
  });
});
