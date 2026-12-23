import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  classifyLotLifecycle,
  lifecycleBadge,
  saleroomOnBlockBadge,
  saleroomOnBlockRingClass,
} from "./lot-lifecycle";

const hour = 60 * 60 * 1000;

function lotBase(status: Lot["status"], over: Partial<Lot> = {}): Lot {
  const now = Date.now();
  return {
    id: "lot-1",
    saleId: "sale-1",
    lotNumber: 1,
    sellerLegalEntityId: "le-1",
    title: "Test lot",
    description: null,
    medium: null,
    dimensions: null,
    images: [],
    categoryId: "cat",
    auctionType: "english",
    startingPrice: "100",
    reservePrice: null,
    buyNowPrice: null,
    currentPrice: "100",
    buyerPremiumRate: "0.25",
    minBidIncrement: "10",
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 0,
    dutchLastDecrementAt: null,
    startTime: new Date(now + hour),
    endTime: new Date(now + 2 * hour),
    status,
    winnerId: null,
    createdAt: new Date(now),
    updatedAt: new Date(now),
    marketingDetails: {},
    ...over,
  } as Lot;
}

const onlineSale = { status: "scheduled" as const, deliveryMode: "online" as const };
const draftSale = { status: "draft" as const, deliveryMode: "online" as const };

describe("classifyLotLifecycle", () => {
  it("returns preLaunch for draft lot", () => {
    const l = lotBase("draft");
    expect(classifyLotLifecycle(l, onlineSale, Date.now()).kind).toBe("preLaunch");
  });

  it("returns preLaunch when sale is draft and lot is scheduled", () => {
    const l = lotBase("scheduled");
    expect(classifyLotLifecycle(l, draftSale, Date.now()).kind).toBe("preLaunch");
  });

  it("returns scheduled before start", () => {
    const t = Date.now();
    const l = lotBase("scheduled", {
      startTime: new Date(t + 2 * hour),
      endTime: new Date(t + 4 * hour),
    });
    const r = classifyLotLifecycle(l, onlineSale, t);
    expect(r.kind).toBe("scheduled");
    expect(r.msLeft).toBeGreaterThan(0);
  });

  it("returns live when active and between start and end", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - hour),
      endTime: new Date(t + hour),
    });
    const r = classifyLotLifecycle(l, onlineSale, t);
    expect(r.kind).toBe("live");
    expect(r.msLeft).toBeGreaterThan(0);
  });

  describe("when the clock reaches zero", () => {
    const t = Date.now();
    const pastEnd = lotBase("active", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - 1000),
    });

    it("the lot page waits for the server: closing, never a result from the device clock", () => {
      expect(classifyLotLifecycle(pastEnd, onlineSale, t, { confirmClose: true })).toEqual({
        kind: "closing",
        msLeft: 0,
      });
    });

    it("a lot still stored as scheduled is held the same way, not declared from the device clock", () => {
      const stale = lotBase("scheduled", {
        startTime: new Date(t - 2 * hour),
        endTime: new Date(t - 1000),
      });
      expect(classifyLotLifecycle(stale, onlineSale, t, { confirmClose: true }).kind).toBe(
        "closing",
      );
    });

    it("every other surface still reads the end time, as before", () => {
      expect(classifyLotLifecycle(pastEnd, onlineSale, t).kind).toBe("endedNoSale");
    });

    it("an extension that moves the close forward brings the lot straight back", () => {
      const extended = lotBase("active", {
        startTime: new Date(t - 2 * hour),
        endTime: new Date(t + 30_000),
      });
      expect(
        classifyLotLifecycle(extended, onlineSale, t, {
          confirmClose: true,
          recentlyExtended: true,
        }).kind,
      ).toBe("extended");
    });

    it("the server's word wins: an ended lot is ended, not closing", () => {
      const ended = lotBase("ended", { winnerId: "u1", endTime: new Date(t - 1000) });
      expect(classifyLotLifecycle(ended, onlineSale, t, { confirmClose: true }).kind).toBe(
        "endedSold",
      );
    });
  });

  it("returns extended when recentlyExtended opt is true", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - hour),
      endTime: new Date(t + hour),
    });
    const r = classifyLotLifecycle(l, onlineSale, t, { recentlyExtended: true });
    expect(r.kind).toBe("extended");
  });

  it("returns saleroomPaused when saleroom session is paused on hybrid sale", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - hour),
      endTime: new Date(t + hour),
    });
    const hybridSale = { status: "active" as const, deliveryMode: "hybrid" as const };
    const r = classifyLotLifecycle(l, hybridSale, t, { saleroomSessionPaused: true });
    expect(r.kind).toBe("saleroomPaused");
    expect(r.msLeft).toBeNull();
  });

  it("returns liveSaleroom when saleroom session is live on hybrid sale", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - hour),
      endTime: new Date(t + hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: false,
    };
    const r = classifyLotLifecycle(l, hybridSale, t, { saleroomSessionActive: true });
    expect(r.kind).toBe("liveSaleroom");
    expect(r.msLeft).toBeNull();
  });

  it("returns liveSaleroom for gated hybrid before Go Live", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - hour),
      endTime: new Date(t + hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: false,
    };
    const r = classifyLotLifecycle(l, hybridSale, t);
    expect(r.kind).toBe("liveSaleroom");
  });

  it("returns live for open hybrid before Go Live", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - hour),
      endTime: new Date(t + hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: true,
    };
    const r = classifyLotLifecycle(l, hybridSale, t);
    expect(r.kind).toBe("live");
  });

  it("keeps active lot liveSaleroom past endTime while session is live", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: true,
    };
    const r = classifyLotLifecycle(l, hybridSale, t, { saleroomSessionActive: true });
    expect(r.kind).toBe("liveSaleroom");
    expect(r.msLeft).toBeNull();
  });

  it("keeps active lot saleroomPaused past endTime while session is paused", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: true,
    };
    const r = classifyLotLifecycle(l, hybridSale, t, { saleroomSessionPaused: true });
    expect(r.kind).toBe("saleroomPaused");
  });

  it("closes active lot past endTime when no saleroom session is running", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: true,
    };
    const r = classifyLotLifecycle(l, hybridSale, t);
    expect(r.kind).toBe("endedNoSale");
  });

  it("closes online lot past endTime even if saleroom opts leak in", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
      winnerId: "u1",
    });
    const r = classifyLotLifecycle(l, onlineSale, t, { saleroomSessionActive: true });
    expect(r.kind).toBe("endedSold");
  });

  it("does not force liveSaleroom on a live online lot even if session opts leak in", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - hour),
      endTime: new Date(t + hour),
    });
    const r = classifyLotLifecycle(l, onlineSale, t, { saleroomSessionActive: true });
    expect(r.kind).toBe("live");
  });

  it("keeps an in-room-only lot in the room past endTime while session is live", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
    });
    const onsiteSale = { status: "active" as const, deliveryMode: "onsite" as const };
    const r = classifyLotLifecycle(l, onsiteSale, t, { saleroomSessionActive: true });
    expect(r.kind).toBe("inRoomLive");
  });

  it("trusts the session signal past endTime when the sale is unknown", () => {
    const t = Date.now();
    const l = lotBase("active", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
    });
    const r = classifyLotLifecycle(l, null, t, { saleroomSessionActive: true });
    expect(r.kind).toBe("liveSaleroom");
  });

  it("keeps scheduled queue lot liveSaleroom past endTime while session is live", () => {
    const t = Date.now();
    const l = lotBase("scheduled", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: true,
    };
    const r = classifyLotLifecycle(l, hybridSale, t, { saleroomSessionActive: true });
    expect(r.kind).toBe("liveSaleroom");
  });

  it("keeps scheduled queue lot saleroomPaused past endTime while session is paused", () => {
    const t = Date.now();
    const l = lotBase("scheduled", {
      startTime: new Date(t - 2 * hour),
      endTime: new Date(t - hour),
    });
    const hybridSale = {
      status: "active" as const,
      deliveryMode: "hybrid" as const,
      allowOnlineBidsBeforeGoLive: true,
    };
    const r = classifyLotLifecycle(l, hybridSale, t, { saleroomSessionPaused: true });
    expect(r.kind).toBe("saleroomPaused");
  });

  it("returns endedSold when ended with winner", () => {
    const l = lotBase("ended", { winnerId: "u1" });
    expect(classifyLotLifecycle(l, onlineSale, Date.now()).kind).toBe("endedSold");
  });

  it("returns endedNoSale when ended without winner", () => {
    const l = lotBase("ended", { winnerId: null });
    expect(classifyLotLifecycle(l, onlineSale, Date.now()).kind).toBe("endedNoSale");
  });

  it("returns cancelled", () => {
    const l = lotBase("cancelled");
    expect(classifyLotLifecycle(l, onlineSale, Date.now()).kind).toBe("cancelled");
  });

  it("reads a public ended lot as sold from hasWinner when the buyer id is hidden", () => {
    const sold = { ...lotBase("ended", { winnerId: null }), hasWinner: true };
    expect(classifyLotLifecycle(sold, onlineSale, Date.now()).kind).toBe("endedSold");
    const unsold = { ...lotBase("ended", { winnerId: null }), hasWinner: false };
    expect(classifyLotLifecycle(unsold, onlineSale, Date.now()).kind).toBe("endedNoSale");
  });

  it("reads an ended lot whose result is still open as ended, never sold or not sold", () => {
    const open = { ...lotBase("ended", { winnerId: null }), resultPending: true };
    expect(classifyLotLifecycle(open, onlineSale, Date.now()).kind).toBe("endedPending");
    expect(lifecycleBadge({ kind: "endedPending", msLeft: null }).label).toBe("Ended");
    // Even if a buyer were on the payload, an open result is not a sale.
    const withBuyer = { ...lotBase("ended", { winnerId: "u1" }), resultPending: true };
    expect(classifyLotLifecycle(withBuyer, onlineSale, Date.now()).kind).toBe("endedPending");
  });

  it("returns withdrawn for voided", () => {
    const l = lotBase("voided");
    expect(classifyLotLifecycle(l, onlineSale, Date.now()).kind).toBe("withdrawn");
  });
});

describe("lifecycleBadge", () => {
  it("maps live to pulsing live tone", () => {
    const b = lifecycleBadge({ kind: "live", msLeft: 1000 });
    expect(b.label).toMatch(/live/i);
    expect(b.pulse).toBe(true);
    expect(b.tone).toBe("live");
  });
});

describe("saleroomOnBlockBadge", () => {
  it("returns live tone with pulse dot", () => {
    expect(saleroomOnBlockBadge()).toEqual({
      label: "On the block",
      tone: "live",
      pulse: true,
    });
  });
});

describe("saleroomOnBlockRingClass", () => {
  it("uses live-red ring accent", () => {
    expect(saleroomOnBlockRingClass).toContain("ring-live-red");
  });
});
