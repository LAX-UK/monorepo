import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { homeLotCard } from "./lot-card";

const now = new Date("2026-12-01T12:00:00Z");
const lot = (over: Partial<Lot> = {}) =>
  ({
    id: "l1",
    title: "Screenprint",
    lotNumber: 1,
    images: [],
    status: "active",
    startingPrice: "4500.00",
    currentPrice: "4500.00",
    startTime: new Date("2026-11-29T18:00:00Z"),
    endTime: new Date("2026-12-13T19:00:00Z"),
    auctionType: "english",
    winnerId: null,
    buyerPremiumRate: "0.25",
    marketingDetails: {},
    ...over,
  }) as unknown as Lot;

describe("homeLotCard", () => {
  it("carries the first picture's preview and colour for the card to draw while it loads", () => {
    const card = homeLotCard(
      lot({
        images: ["a.jpg"],
        imageAssets: [
          { src: "a.jpg", blurDataURL: "data:image/jpeg;base64,AA", dominantHex: "#112233" },
        ],
      }),
      null,
      {},
      now,
    );
    expect(card.image).toEqual({
      src: "a.jpg",
      blurDataURL: "data:image/jpeg;base64,AA",
      plate: "#112233",
    });
  });

  it("carries neither for a lot whose pictures have no stored preview", () => {
    const card = homeLotCard(lot({ images: ["a.jpg"] }), null, {}, now);
    expect(card.image).toEqual({ src: "a.jpg" });
  });

  it("lets a lot LAX runs be watched", () => {
    expect(homeLotCard(lot(), null, {}, now).watchable).toBe(true);
  });

  it.each([
    ["before bidding opens", "scheduled"],
    ["live or closing", "active"],
  ] as const)("lets a lot run on ATG be watched %s, with its line, no LAX price", (_, status) => {
    const card = homeLotCard(
      lot({ status, atgSaleState: "live", atgClosed: false }),
      null,
      {},
      now,
    );
    expect(card.watchable).toBe(true);
    expect(card.line).toMatchObject({ value: "On ATG", external: true });
  });

  it("offers no watch on a lot run on ATG once bidding has closed", () => {
    const card = homeLotCard(
      lot({ status: "ended", atgSaleState: "live", atgClosed: true }),
      null,
      {},
      now,
    );
    expect(card.watchable).toBe(false);
  });

  it("never ticks a clock on a lot run on ATG", () => {
    const card = homeLotCard(lot({ atgSaleState: "live", atgClosed: false }), null, {}, now);
    expect(card.line).toMatchObject({ time: "none", startsAt: null, endsAt: null });
  });

  it("carries the in-room tag, so the card offers no web bid, as on the sale page", () => {
    expect(homeLotCard(lot({ inRoomOnly: true }), null, {}, now).inRoomOnly).toBe(true);
  });

  it("gives an open in-room lot a room line and no clock", () => {
    const card = homeLotCard(lot({ inRoomOnly: true, status: "scheduled" }), null, {}, now);
    expect(card.inRoomLine).toMatch(/^In the room · /);
    expect(card.line).toMatchObject({ time: "none", startsAt: null, endsAt: null });
  });

  it("gives an ended in-room lot its result and no room line", () => {
    const card = homeLotCard(lot({ inRoomOnly: true, status: "ended" }), null, {}, now);
    expect(card.inRoomOnly).toBe(true);
    expect(card.inRoomLine).toBeUndefined();
  });

  it("leaves a lot run on ATG with only its ATG line", () => {
    const card = homeLotCard(
      lot({ inRoomOnly: true, atgSaleState: "live", atgClosed: false }),
      null,
      {},
      now,
    );
    expect(card.inRoomLine).toBeUndefined();
    expect(card.line).toMatchObject({ value: "On ATG", external: true });
  });
});
