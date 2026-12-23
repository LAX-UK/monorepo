import { describe, expect, it } from "vitest";
import { NO_LOT_VIEWER, parseLotViewerView } from "./lot-viewer";

describe("parseLotViewerView", () => {
  it("reads a bidder's standing, purchase and agent room", () => {
    expect(
      parseLotViewerView({
        lotId: "lot-1",
        registration: "approved",
        registrationRequired: true,
        position: "won",
        myHighestBid: "7000.00",
        myMaxBid: null,
        purchase: { id: "p-1", status: "overdue", dueAt: "2026-11-10T00:00:00.000Z" },
        agentLimitLeft: "1500.00",
        salePaddle: 147,
      }),
    ).toEqual({
      registration: "approved",
      registrationRequired: true,
      position: "won",
      myHighestBid: "7000.00",
      myMaxBid: null,
      purchase: { id: "p-1", status: "overdue", dueAt: "2026-11-10T00:00:00.000Z" },
      agentLimitLeft: "1500.00",
      salePaddle: 147,
      inRoom: null,
    });
  });

  it("reads no sale paddle unless it is a whole positive number", () => {
    for (const salePaddle of [undefined, null, 0, -4, 4.5, "147"]) {
      expect(parseLotViewerView({ salePaddle }).salePaddle).toBeNull();
    }
    expect(NO_LOT_VIEWER.salePaddle).toBeNull();
  });

  it("reads what the viewer has done in an in-room sale", () => {
    const view = parseLotViewerView({
      registration: "approved",
      registrationRequired: true,
      inRoom: {
        identityVerified: true,
        absenteeMax: "3000.00",
        telephone: "booked",
        telephoneBookingId: "book-1",
        paddle: 47,
      },
    });
    expect(view.inRoom).toEqual({
      identityVerified: true,
      absenteeMax: "3000.00",
      telephone: "booked",
      telephoneBookingId: "book-1",
      paddle: 47,
    });
  });

  it("is cautious with a malformed in-room part", () => {
    expect(
      parseLotViewerView({ inRoom: { telephone: "maybe", paddle: "7", absenteeMax: "" } }).inRoom,
    ).toEqual({
      identityVerified: false,
      absenteeMax: null,
      telephone: "none",
      telephoneBookingId: null,
      paddle: null,
    });
    expect(parseLotViewerView({ inRoom: "yes" }).inRoom).toBeNull();
  });

  it("treats unknown values as no standing", () => {
    expect(parseLotViewerView({ registration: "vip", position: "ahead" })).toEqual(NO_LOT_VIEWER);
    expect(parseLotViewerView(undefined)).toEqual(NO_LOT_VIEWER);
  });
});
