import { lotCardGridAction } from "@/components/lot-card/lot-card-action";
import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { buildLotPoolSection } from "@/lib/home-sections/lot-pool-section";
import { saleListRow } from "@/lib/sale-list-row";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

const now = new Date("2026-12-09T12:00:00.000Z");
const SALE_DAY = new Date("2026-12-12T18:00:00.000Z");

function poolOf(kind: "bidNow" | "highlights", sale: Sale, lots: Lot[]) {
  return buildLotPoolSection({
    kind,
    lots,
    rows: [saleListRow(sale, lots, lots.length)],
    liveSaleIds: sale.status === "active" ? [sale.id] : [],
    artistNames: {},
    now,
    treatments: {},
  });
}

const lotOf = (saleId: string, over: Partial<Lot> = {}) =>
  hangLot({ id: `${saleId}-1`, saleId, status: "scheduled", startTime: SALE_DAY, ...over });

describe("buildLotPoolSection in-room line", () => {
  it("shows a coming in-room sale's lot with its day and no countdown", () => {
    const sale = hangSale({
      id: "room",
      deliveryMode: "onsite",
      status: "scheduled",
      startTime: SALE_DAY,
    });
    const card = poolOf("highlights", sale, [lotOf("room")])?.lots[0];
    expect(card?.inRoomLine).toBe("In the room · Sat 12 Dec");
    expect(card?.line).toMatchObject({ time: "none", startsAt: null, endsAt: null });
  });

  it("says 'In the room', not 'now', for an active room sale before its session starts", () => {
    const sale = hangSale({ id: "room", deliveryMode: "onsite", status: "active" });
    const card = poolOf("bidNow", sale, [lotOf("room", { status: "active" })])?.lots[0];
    expect(card?.inRoomLine).toMatch(/^In the room · /);
    expect(card?.inRoomLine).not.toContain("now");
  });

  it("says 'In the room now' once the sale's room session is live", () => {
    const sale = hangSale({
      id: "room",
      deliveryMode: "onsite",
      status: "active",
      inRoomNow: true,
    });
    const card = poolOf("bidNow", sale, [lotOf("room", { status: "active" })])?.lots[0];
    expect(card?.inRoomLine).toBe("In the room now");
  });

  it("keeps a hybrid sale's Bid button and its clock", () => {
    const sale = hangSale({ id: "mix", deliveryMode: "hybrid", status: "active" });
    const card = poolOf("bidNow", sale, [lotOf("mix", { status: "active" })])?.lots[0];
    expect(card?.inRoomOnly).toBeUndefined();
    expect(card?.inRoomLine).toBeUndefined();
    expect(card?.line.time).not.toBe("none");
    expect(lotCardGridAction(card as NonNullable<typeof card>, true)).not.toBeNull();
  });
});
