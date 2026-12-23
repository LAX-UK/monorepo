import type { BidAuthorityDecision } from "@auction/domain";
import type { LotViewerFactsQuery, LotViewerRawFacts } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { LotViewerActor } from "../interfaces/lot-viewer-state.js";
import { LotViewerStateService } from "./lot-viewer-state.service.js";

const NOW = new Date("2026-11-05T12:00:00.000Z");
const owner: LotViewerActor = { userId: "u1", legalEntityId: "e1", memberRole: "owner" };
const agent: LotViewerActor = { ...owner, memberRole: "buyer_agent" };

function facts(over: Partial<LotViewerRawFacts> = {}): LotViewerRawFacts {
  return {
    lotId: "lot-1",
    saleId: "sale-1",
    saleDeliveryMode: "online",
    lotStatus: "active",
    auctionType: "english",
    currentPrice: "7000.00",
    startingPrice: "4200.00",
    minBidIncrement: "250.00",
    registration: null,
    registrationOrigin: null,
    paddleNumber: null,
    identityVerified: false,
    absenteeMax: null,
    telephone: "none",
    telephoneBookingId: null,
    leading: false,
    won: false,
    hasBid: false,
    highestBid: null,
    maxBid: null,
    payment: null,
    ...over,
  };
}

function service(rows: LotViewerRawFacts[], available: number | null = null) {
  const load = vi.fn(async (_query: LotViewerFactsQuery) => rows);
  const resolve = vi.fn(
    async (): Promise<BidAuthorityDecision> => ({
      allowed: true,
      role: "buyer_agent",
      viaAuthorisation: true,
      bidLimit: null,
      totalLimit: null,
    }),
  );
  const room = vi.fn(async () =>
    available === null
      ? null
      : { kind: "authorisation_total" as const, limit: 10_000, exposure: 0, available },
  );
  return {
    load,
    resolve,
    room,
    svc: new LotViewerStateService({
      facts: { load },
      bidAuthority: { resolve },
      limitGate: { room },
      now: () => NOW,
    }),
  };
}

describe("LotViewerStateService.forLot", () => {
  it("is null for a lot that does not exist", async () => {
    expect(await service([]).svc.forLot({ actor: owner, lotId: "x" })).toBeNull();
  });

  it("reads position, maximum and registration through the domain reader", async () => {
    const { svc } = service([
      facts({
        hasBid: true,
        leading: true,
        highestBid: "7000.00",
        maxBid: "9000.00",
        registration: "approved",
      }),
    ]);
    expect(await svc.forLot({ actor: owner, lotId: "lot-1" })).toMatchObject({
      registration: "approved",
      position: "leading",
      myHighestBid: "7000.00",
      myMaxBid: "9000.00",
      purchase: null,
    });
  });

  describe("a registration made for a bidder who needed none", () => {
    const automatic = facts({
      registration: "approved",
      registrationOrigin: "automatic",
      paddleNumber: 147,
    });

    it("still reads as approved for a collector, who needs no registration", async () => {
      const { svc } = service([automatic]);
      expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.registration).toBe("approved");
    });

    it("is no approval once the person must register: the page offers Register", async () => {
      const { svc } = service([automatic]);
      const view = await svc.forLot({ actor: agent, lotId: "lot-1" });
      expect(view?.registration).toBe("none");
      expect(view?.registrationRequired).toBe(true);
    });

    it("leaves an approval staff gave an agent alone", async () => {
      const { svc } = service([
        facts({ registration: "approved", registrationOrigin: "requested", paddleNumber: 150 }),
      ]);
      expect((await svc.forLot({ actor: agent, lotId: "lot-1" }))?.registration).toBe("approved");
    });
  });

  it("buyer agents must register for a sale; other members need not", async () => {
    const { svc } = service([facts()]);
    expect((await svc.forLot({ actor: agent, lotId: "lot-1" }))?.registrationRequired).toBe(true);
    expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.registrationRequired).toBe(false);
    const noSale = service([facts({ saleId: null })]).svc;
    expect((await noSale.forLot({ actor: agent, lotId: "lot-1" }))?.registrationRequired).toBe(
      false,
    );
  });

  it("reports an agent's room under their limits, and reads it only for agents", async () => {
    const withLimit = service([facts()], 1500);
    expect((await withLimit.svc.forLot({ actor: agent, lotId: "lot-1" }))?.agentLimitLeft).toBe(
      "1500.00",
    );
    expect(withLimit.room).toHaveBeenCalledWith(
      expect.objectContaining({ lotId: "lot-1", saleId: "sale-1", legalEntityId: "e1" }),
    );

    const forOwner = service([facts()], 1500);
    expect(
      (await forOwner.svc.forLot({ actor: owner, lotId: "lot-1" }))?.agentLimitLeft,
    ).toBeNull();
    expect(forOwner.room).not.toHaveBeenCalled();

    const unlimited = service([facts()], null);
    expect(
      (await unlimited.svc.forLot({ actor: agent, lotId: "lot-1" }))?.agentLimitLeft,
    ).toBeNull();
  });

  it("names the invoice behind a win with its state and due date", async () => {
    const raisedAt = new Date("2026-11-01T12:00:00.000Z");
    const { svc } = service([
      facts({
        lotStatus: "ended",
        won: true,
        hasBid: true,
        payment: { id: "pay-1", status: "pending", raisedAt, dueAt: null },
      }),
    ]);
    const view = await svc.forLot({ actor: owner, lotId: "lot-1" });
    expect(view?.position).toBe("won");
    expect(view?.purchase).toMatchObject({ id: "pay-1", status: "due" });
    // Due at the end of the seventh London day after it was raised.
    expect(view?.purchase?.dueAt).toBe("2026-11-08T23:59:59.999Z");
  });

  it("reads the due date stored on the invoice, not one worked out from when it was raised", async () => {
    const raisedAt = new Date("2026-11-01T12:00:00.000Z");
    const storedDueAt = new Date("2026-11-20T23:59:59.999Z");
    const { svc } = service([
      facts({
        lotStatus: "ended",
        won: true,
        hasBid: true,
        payment: { id: "pay-1", status: "pending", raisedAt, dueAt: storedDueAt },
      }),
    ]);
    const view = await svc.forLot({ actor: owner, lotId: "lot-1" });
    expect(view?.purchase?.dueAt).toBe("2026-11-20T23:59:59.999Z");
  });

  it("leaves the purchase out for a lot the account did not win", async () => {
    const { svc } = service([
      facts({
        lotStatus: "ended",
        won: false,
        hasBid: true,
        payment: { id: "pay-1", status: "pending", raisedAt: NOW, dueAt: null },
      }),
    ]);
    expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.purchase).toBeNull();
  });
});

describe("LotViewerStateService.forLots", () => {
  it("lists only lots the account has bid on, with the next bid for open lots", async () => {
    const { svc } = service([
      facts({ lotId: "a", hasBid: true, leading: false }),
      facts({ lotId: "b" }),
      facts({ lotId: "c", lotStatus: "ended", hasBid: true, won: true }),
    ]);
    expect(await svc.forLots({ actor: owner, lotIds: ["a", "b", "c"] })).toEqual([
      { lotId: "a", position: "outbid", nextBidAmount: "7250.00" },
      { lotId: "c", position: "won", nextBidAmount: null },
    ]);
  });

  it("asks for at most 60 lots, in one read", async () => {
    const { svc, load } = service([]);
    const ids = Array.from({ length: 80 }, (_, i) => `lot-${i}`);
    await svc.forLots({ actor: owner, lotIds: ids });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]?.[0].lotIds).toHaveLength(60);
  });

  it("leaves the in-room reads out for lot cards", async () => {
    const { svc, load } = service([]);
    await svc.forLots({ actor: owner, lotIds: ["a"] });
    expect(load.mock.calls[0]?.[0].includeInRoom).toBeUndefined();
  });
});

describe("LotViewerStateService.forLot in an in-room sale", () => {
  const inRoom = (over: Partial<LotViewerRawFacts> = {}) =>
    facts({ saleDeliveryMode: "onsite", lotStatus: "scheduled", ...over });

  it("asks every member who may register for the sale to register, as the sale page does", async () => {
    const { svc } = service([inRoom()]);
    expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.registrationRequired).toBe(true);
    expect((await svc.forLot({ actor: agent, lotId: "lot-1" }))?.registrationRequired).toBe(true);
    const viewer: LotViewerActor = { ...owner, memberRole: "viewer" };
    expect((await svc.forLot({ actor: viewer, lotId: "lot-1" }))?.registrationRequired).toBe(false);
  });

  it("returns identity, absentee maximum, telephone line and paddle for the lines under the buttons", async () => {
    const { svc } = service([
      inRoom({
        registration: "approved",
        paddleNumber: 47,
        identityVerified: true,
        absenteeMax: "3000.00",
        telephone: "booked",
        telephoneBookingId: "book-1",
      }),
    ]);
    const view = await svc.forLot({ actor: owner, lotId: "lot-1" });
    expect(view?.registration).toBe("approved");
    expect(view?.inRoom).toEqual({
      identityVerified: true,
      absenteeMax: "3000.00",
      telephone: "booked",
      telephoneBookingId: "book-1",
      paddle: 47,
    });
  });

  it("returns the acting account's paddle for the sale on any kind of sale", async () => {
    const { svc } = service([facts({ registration: "approved", paddleNumber: 147 })]);
    expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.salePaddle).toBe(147);
  });

  it("returns no sale paddle before approval or when the account holds none", async () => {
    const pending = service([facts({ registration: "pending", paddleNumber: 147 })]);
    expect((await pending.svc.forLot({ actor: owner, lotId: "lot-1" }))?.salePaddle).toBeNull();
    const none = service([facts()]);
    expect((await none.svc.forLot({ actor: owner, lotId: "lot-1" }))?.salePaddle).toBeNull();
  });

  it("gives no paddle until the registration is approved", async () => {
    const { svc } = service([inRoom({ registration: "pending", paddleNumber: 47 })]);
    expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.inRoom?.paddle).toBeNull();
  });

  it("reads only the acting person's and account's facts, so nobody else's data comes back", async () => {
    const { svc, load } = service([inRoom()]);
    await svc.forLot({
      actor: { userId: "u9", legalEntityId: "e9", memberRole: "owner" },
      lotId: "lot-1",
    });
    expect(load).toHaveBeenCalledWith({
      lotIds: ["lot-1"],
      userId: "u9",
      legalEntityId: "e9",
      includeInRoom: true,
    });
  });

  it("still returns a buyer agent's limit left, as an absentee bid books against it", async () => {
    const { svc, room } = service([inRoom()], 1500);
    expect((await svc.forLot({ actor: agent, lotId: "lot-1" }))?.agentLimitLeft).toBe("1500.00");
    expect(room).toHaveBeenCalledOnce();
  });

  it("returns no limit for an owner of an in-room sale", async () => {
    const { svc, room } = service([inRoom()], 1500);
    expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.agentLimitLeft).toBeNull();
    expect(room).not.toHaveBeenCalled();
  });

  it("leaves the in-room part out of online lots", async () => {
    const { svc } = service([facts({ saleDeliveryMode: "online" })]);
    const view = await svc.forLot({ actor: owner, lotId: "lot-1" });
    expect(view).not.toHaveProperty("inRoom");
  });

  it("returns the telephone line of a hybrid lot, read for the acting person and account only", async () => {
    const { svc, load } = service([
      facts({
        saleDeliveryMode: "hybrid",
        registration: "approved",
        identityVerified: true,
        telephone: "requested",
        telephoneBookingId: "book-2",
      }),
    ]);
    const view = await svc.forLot({
      actor: { userId: "u9", legalEntityId: "e9", memberRole: "owner" },
      lotId: "lot-1",
    });
    expect(view?.inRoom).toMatchObject({ telephone: "requested", telephoneBookingId: "book-2" });
    expect(load).toHaveBeenCalledWith({
      lotIds: ["lot-1"],
      userId: "u9",
      legalEntityId: "e9",
      includeInRoom: true,
    });
  });

  it("keeps online registration to buyer agents", async () => {
    const { svc } = service([facts({ saleDeliveryMode: "online" })]);
    expect((await svc.forLot({ actor: owner, lotId: "lot-1" }))?.registrationRequired).toBe(false);
    expect((await svc.forLot({ actor: agent, lotId: "lot-1" }))?.registrationRequired).toBe(true);
  });
});
