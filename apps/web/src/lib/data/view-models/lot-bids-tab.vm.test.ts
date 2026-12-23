import type { Bid } from "@auction/types";
import { describe, expect, it } from "vitest";
import { buildLotBidsTableRows, buildScheduledMaximumRows } from "./lot-bids-tab.vm";

function bid(id: string, amount: string, createdAt: string, isWinning = false): Bid {
  return {
    id,
    lotId: "lot_1",
    bidderId: "user-seed-estate-owner",
    bidderName: "Estate Owner",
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
      true,
    );
    expect(rows.map((row) => row.id)).toEqual(["a", "b", "d", "e", "c"]);
    expect(rows[0]?.isWinning).toBe(true);
  });

  it("shows the bidder's name, and never a cut-off id when the name is missing", () => {
    const named = buildLotBidsTableRows([bid("a", "100", "2026-11-25T10:00:00Z")], true);
    expect(named[0]?.bidderLabel).toBe("Estate Owner");
    const { bidderName: _name, ...nameless } = bid("a", "100", "2026-11-25T10:00:00Z");
    const unnamed = buildLotBidsTableRows([nameless], true);
    expect(unnamed[0]?.bidderLabel).toBe("Unknown bidder");
    expect(unnamed[0]?.bidderId).toBe("user-seed-estate-owner");
  });

  it("links the client record only for a viewer who can open Clients", () => {
    const bids = [bid("a", "100", "2026-11-25T10:00:00Z")];
    expect(buildLotBidsTableRows(bids, true)[0]?.clientHref).toBe(
      "/admin/clients/user-seed-estate-owner",
    );
    const plain = buildLotBidsTableRows(bids, false)[0];
    expect(plain?.clientHref).toBeNull();
    expect(plain?.bidderLabel).toBe("Estate Owner");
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
      buildScheduledMaximumRows([{ ...maximum, bidderName: "Estate Owner" }], true)[0]?.bidderLabel,
    ).toBe("Estate Owner");
    expect(buildScheduledMaximumRows([maximum], true)[0]?.bidderLabel).toBe("Unknown bidder");
    expect(buildScheduledMaximumRows([maximum], false)[0]?.clientHref).toBeNull();
  });
});
