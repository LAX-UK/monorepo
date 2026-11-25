import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { DashboardQueryService } from "./dashboard-query.service.js";

describe("DashboardQueryService.listBidsWithLotsForBidder", () => {
  it("loads lots in a single findByIds call", async () => {
    const findByIds = vi.fn().mockResolvedValue([{ id: "lot-1" } as Lot]);
    const listForBidder = vi
      .fn()
      .mockResolvedValue([
        { id: "bid-1", lotId: "lot-1" } as Bid,
        { id: "bid-2", lotId: "lot-1" } as Bid,
      ]);
    const repos: IRepositoryFactory = {
      root: {
        bid: { listForBidder },
        lot: { findByIds },
      },
    } as unknown as IRepositoryFactory;

    const service = new DashboardQueryService(repos, {} as never);
    const rows = await service.listBidsWithLotsForBidder("bidder-1");

    expect(findByIds).toHaveBeenCalledTimes(1);
    expect(findByIds).toHaveBeenCalledWith(["lot-1"]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.lot?.id).toBe("lot-1");
  });
});

describe("DashboardQueryService scheduled maximums", () => {
  it("joins each waiting maximum to its lot in one lookup", async () => {
    const findByIds = vi.fn().mockResolvedValue([{ id: "lot-1" } as Lot]);
    const listScheduledForBidder = vi.fn().mockResolvedValue([
      {
        id: "max-1",
        lotId: "lot-1",
        userId: "bidder-1",
        buyerLegalEntityId: "acct-1",
        maxAmount: "900.00",
        placedAt: new Date("2026-11-25T10:00:00Z"),
        status: "scheduled",
      },
    ]);
    const repos = { root: { lot: { findByIds } } } as unknown as IRepositoryFactory;
    const service = new DashboardQueryService(repos, { listScheduledForBidder } as never);

    const rows = await service.listScheduledMaximumsWithLotsForBidder("bidder-1");

    expect(findByIds).toHaveBeenCalledWith(["lot-1"]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.maximum).toMatchObject({ id: "max-1", maxAmount: "900.00" });
    expect(rows[0]?.lot?.id).toBe("lot-1");
  });
});
