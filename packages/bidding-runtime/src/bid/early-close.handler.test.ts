import type { Database } from "@auction/db";
import type { ILotRepository } from "@auction/persistence/interfaces";
import type { ISaleModeLookup } from "@auction/persistence/interfaces";
import type { Bid, Lot, SaleDeliveryMode } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import type { ILotEarlyCloseLifecycleRecorder, ILotStrategy } from "../ports.js";
import { EarlyCloseHandler } from "./early-close.handler.js";

const CAT = "c1000001-0000-4000-8000-000000000001";

function mkLot(overrides: Partial<Lot> = {}): Lot {
  const now = new Date();
  return {
    id: "lot-1",
    saleId: null,
    lotNumber: null,
    sellerId: "seller-1",
    sellerLegalEntityId: "seller-le",
    title: "Lot",
    description: null,
    medium: null,
    dimensions: null,
    images: [],
    categoryId: CAT,
    auctionType: "buy_it_now",
    startingPrice: "100.00",
    reservePrice: null,
    buyNowPrice: "500.00",
    currentPrice: "100.00",
    buyerPremiumRate: "0.25",
    minBidIncrement: "1.00",
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 60_000,
    dutchLastDecrementAt: null,
    startTime: now,
    endTime: new Date(now.getTime() + 86_400_000),
    status: "active",
    winnerId: null,
    voidedReason: null,
    archivedSeller: false,
    createdAt: now,
    updatedAt: now,
    marketingDetails: {},
    ...overrides,
  };
}

function mkBid(overrides: Partial<Bid> = {}): Bid {
  const now = new Date();
  return {
    id: "bid-1",
    lotId: "lot-1",
    bidderId: "buyer-1",
    placedByUserId: "buyer-1",
    buyerLegalEntityId: "buyer-le",
    amount: "500.00",
    isWinning: false,
    isAutoBid: false,
    maxAutoBidAmount: null,
    createdAt: now,
    ...overrides,
  };
}

describe("EarlyCloseHandler", () => {
  it("ends buy-it-now lot early and records lifecycle", async () => {
    const lotRow = mkLot();
    const lastBid = mkBid();
    const setWinner = vi.fn();
    const updateStatus = vi.fn();
    const recordEnded = vi.fn();
    const lots = { setWinner, updateStatus } as unknown as ILotRepository;
    const recording = { recordEnded } as unknown as ILotEarlyCloseLifecycleRecorder;
    const handler = new EarlyCloseHandler(recording);
    const strategy = {
      resolveEarlyClose: () => ({
        endedEarly: true as const,
        winnerUserId: "buyer-1",
        winnerLegalEntityId: "buyer-le",
        hammerPrice: "500.00",
      }),
    } as unknown as ILotStrategy;

    const result = await handler.tryEarlyClose({
      strategy,
      lots,
      lotRow,
      lastBid,
      buyerLegalEntityId: "buyer-le",
      placedByUserId: "buyer-1",
      tx: {} as Database,
    });

    expect(result).toEqual({
      endedEarly: true,
      winnerUserId: "buyer-1",
      winnerLegalEntityId: "buyer-le",
      hammerPrice: "500.00",
    });
    expect(setWinner).toHaveBeenCalledWith("lot-1", "buyer-1", "buyer-le");
    expect(updateStatus).toHaveBeenCalledWith("lot-1", "ended");
    expect(recordEnded).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: expect.objectContaining({ trigger: "early_close", outcome: "sold" }),
      }),
    );
  });

  it("returns null when strategy does not resolve early close", async () => {
    const lotRow = mkLot({ auctionType: "dutch", currentPrice: "150.00", buyNowPrice: null });
    const lastBid = mkBid({ amount: "150.00" });
    const setWinner = vi.fn();
    const updateStatus = vi.fn();
    const lots = { setWinner, updateStatus } as unknown as ILotRepository;
    const handler = new EarlyCloseHandler(null);
    const strategy = { resolveEarlyClose: () => null } as unknown as ILotStrategy;

    const result = await handler.tryEarlyClose({
      strategy,
      lots,
      lotRow,
      lastBid,
      buyerLegalEntityId: "buyer-le",
      placedByUserId: "buyer-1",
      tx: {} as Database,
    });

    expect(result).toBeNull();
    expect(setWinner).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
  });

  describe("sale delivery mode", () => {
    const strategy = {
      resolveEarlyClose: () => ({
        endedEarly: true as const,
        winnerUserId: "buyer-1",
        winnerLegalEntityId: "buyer-le",
        hammerPrice: "500.00",
      }),
    } as unknown as ILotStrategy;

    async function tryClose(mode: SaleDeliveryMode | null, auctionType: Lot["auctionType"]) {
      const setWinner = vi.fn();
      const updateStatus = vi.fn();
      const lots = { setWinner, updateStatus } as unknown as ILotRepository;
      const lookup: ISaleModeLookup = { findSaleModeForLot: vi.fn().mockResolvedValue(mode) };
      const result = await new EarlyCloseHandler(null, lookup).tryEarlyClose({
        strategy,
        lots,
        lotRow: mkLot({ auctionType, saleId: mode === null ? null : "sale-1" }),
        lastBid: mkBid(),
        buyerLegalEntityId: "buyer-le",
        placedByUserId: "buyer-1",
        tx: {} as Database,
      });
      return { result, updateStatus };
    }

    it.each([
      ["hybrid", "buy_it_now"],
      ["onsite", "buy_it_now"],
      ["hybrid", "dutch"],
    ] as const)("never closes a %s %s lot early", async (mode, auctionType) => {
      const { result, updateStatus } = await tryClose(mode, auctionType);
      expect(result).toBeNull();
      expect(updateStatus).not.toHaveBeenCalled();
    });

    it("still closes an online buy-it-now lot early", async () => {
      const { result, updateStatus } = await tryClose("online", "buy_it_now");
      expect(result).toMatchObject({ endedEarly: true, hammerPrice: "500.00" });
      expect(updateStatus).toHaveBeenCalledWith("lot-1", "ended");
    });

    it("still closes a standalone buy-it-now lot early", async () => {
      const { result } = await tryClose(null, "buy_it_now");
      expect(result).not.toBeNull();
    });

    it("looks the sale up on the bid transaction, only for a bid that would close the lot", async () => {
      const lookup = { findSaleModeForLot: vi.fn().mockResolvedValue("online") };
      const tx = {} as Database;
      const lots = { setWinner: vi.fn(), updateStatus: vi.fn() } as unknown as ILotRepository;
      const handler = new EarlyCloseHandler(null, lookup);
      const base = {
        lots,
        lastBid: mkBid(),
        buyerLegalEntityId: "buyer-le",
        placedByUserId: "buyer-1",
        tx,
      };
      await handler.tryEarlyClose({
        ...base,
        strategy: { resolveEarlyClose: () => null } as unknown as ILotStrategy,
        lotRow: mkLot({ saleId: "sale-1", auctionType: "english" }),
      });
      expect(lookup.findSaleModeForLot).not.toHaveBeenCalled();

      await handler.tryEarlyClose({
        ...base,
        strategy,
        lotRow: mkLot({ saleId: "sale-1" }),
      });
      expect(lookup.findSaleModeForLot).toHaveBeenCalledWith("lot-1", tx);
    });

    it("does not look anything up for a standalone lot", async () => {
      const lookup = { findSaleModeForLot: vi.fn() };
      const lots = { setWinner: vi.fn(), updateStatus: vi.fn() } as unknown as ILotRepository;
      await new EarlyCloseHandler(null, lookup).tryEarlyClose({
        strategy,
        lots,
        lotRow: mkLot({ saleId: null }),
        lastBid: mkBid(),
        buyerLegalEntityId: "buyer-le",
        placedByUserId: "buyer-1",
        tx: {} as Database,
      });
      expect(lookup.findSaleModeForLot).not.toHaveBeenCalled();
    });

    it("lets a failing lookup fail only a bid that would close the lot", async () => {
      const lookup = { findSaleModeForLot: vi.fn().mockRejectedValue(new Error("db down")) };
      const lots = { setWinner: vi.fn(), updateStatus: vi.fn() } as unknown as ILotRepository;
      const handler = new EarlyCloseHandler(null, lookup);
      const base = {
        lots,
        lastBid: mkBid(),
        buyerLegalEntityId: "buyer-le",
        placedByUserId: "buyer-1",
        tx: {} as Database,
      };
      await expect(
        handler.tryEarlyClose({
          ...base,
          strategy: { resolveEarlyClose: () => null } as unknown as ILotStrategy,
          lotRow: mkLot({ saleId: "sale-1", auctionType: "english" }),
        }),
      ).resolves.toBeNull();
      await expect(
        handler.tryEarlyClose({ ...base, strategy, lotRow: mkLot({ saleId: "sale-1" }) }),
      ).rejects.toThrow("db down");
    });
  });
});
