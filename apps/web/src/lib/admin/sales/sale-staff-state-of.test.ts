import type { SaleStaffRead } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { saleHeaderStatus, staffSaleStateOf } from "./sale-staff-state-of";
import { toSalesStaffRows } from "./sales-staff-list.vm";

const NOW = new Date("2026-12-12T10:00:00.000Z");

const atgLive: SaleStaffRead = {
  atgAuctionType: "Timed",
  state: {
    status: "draft",
    startTime: "2026-11-29T18:00:00.000Z",
    endTime: "2026-12-13T19:00:00.000Z",
    atgSyncEnabled: true,
    sellingPlatform: "atg",
    atgRemoteStatus: "published",
    atgLotCount: 265,
    atgEndedLotCount: 0,
    atgLastPolledAt: "2026-12-12T09:58:00.000Z",
  },
};

const stored = (status: "draft" | "ended" | "cancelled") => ({
  status,
  startTimeIso: "2026-11-29T18:00:00.000Z",
  endTimeIso: "2026-12-13T19:00:00.000Z" as string | null,
});

describe("sale header status", () => {
  it("shows the state of a sale ATG owns, not LAX's draft", () => {
    expect(saleHeaderStatus(atgLive, stored("draft"), NOW)).toEqual({
      label: "Live",
      tone: "live",
      live: true,
    });
  });

  it("reads a sale with no facts as LAX stores it, keeping its shape", () => {
    expect(saleHeaderStatus(undefined, stored("cancelled"), NOW)).toEqual({
      label: "Cancelled",
      tone: "neutral",
      shape: "alert",
    });
    expect(saleHeaderStatus(undefined, stored("ended"), NOW).shape).toBe("check");
  });

  it("agrees with the Sales list row for the same sale", () => {
    const [row] = toSalesStaffRows(
      [
        {
          saleId: "sale_1",
          title: "Prints",
          status: "draft",
          lotCount: 265,
          coverImageUrl: null,
          deliveryMode: "online",
          typeLabel: "Online",
          startTimeIso: "2026-11-29T18:00:00.000Z",
          startTimeLabel: "",
          endTimeIso: "2026-12-13T19:00:00.000Z",
          endTimeLabel: "",
          sparklineValues: [],
          canDelete: false,
          createdAtIso: "2026-10-01T09:00:00.000Z",
          staff: atgLive,
        },
      ],
      { now: NOW },
    );
    expect(row?.status).toEqual(saleHeaderStatus(atgLive, stored("draft"), NOW));
  });

  it("returns the facts it read next to the state", () => {
    const { facts, state } = staffSaleStateOf(atgLive, stored("draft"), NOW);
    expect(facts.sellingPlatform).toBe("atg");
    expect(state.runsOn).toBe("atg");
  });
});
