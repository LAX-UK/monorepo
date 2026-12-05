import type { SaleStaffRead } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { saleSearchHint } from "./sale-search-hint";

const NOW = new Date("2026-12-12T10:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const sale = (status: "draft" | "scheduled" | "active" | "ended" | "cancelled") => ({
  status,
  startTime: "2026-12-01T10:00:00.000Z",
  endTime: "2026-12-20T10:00:00.000Z",
});

const onAtg = (patch: Record<string, unknown> = {}): SaleStaffRead => ({
  atgAuctionType: "Timed",
  state: {
    status: "draft",
    startTime: "2026-12-01T10:00:00.000Z",
    endTime: "2026-12-20T10:00:00.000Z",
    atgSyncEnabled: true,
    sellingPlatform: "atg",
    atgRemoteStatus: "published",
    atgLotCount: 265,
    atgEndedLotCount: 0,
    atgLastPolledAt: minutesAgo(2),
    ...patch,
  } as SaleStaffRead["state"],
});

describe("saleSearchHint", () => {
  it("names the state a sale that LAX runs is in", () => {
    expect(saleSearchHint({ sale: sale("active") }, NOW)).toBe("Sale · Live");
    expect(saleSearchHint({ sale: sale("scheduled") }, NOW)).toBe("Sale · Upcoming");
    expect(saleSearchHint({ sale: sale("draft") }, NOW)).toBe("Sale · Draft");
    expect(saleSearchHint({ sale: sale("ended") }, NOW)).toBe("Sale · Ended");
  });

  it("reads a draft that is live on ATG as Live on ATG, never as a draft", () => {
    expect(saleSearchHint({ sale: sale("draft"), staff: onAtg() }, NOW)).toBe("Sale · Live on ATG");
  });

  it("says Not confirmed when the last ATG check is old", () => {
    const stale = onAtg({ atgLastPolledAt: minutesAgo(180) });
    expect(saleSearchHint({ sale: sale("draft"), staff: stale }, NOW)).toBe(
      "Sale · Not confirmed on ATG",
    );
  });

  it("reads a sale without staff facts as LAX stores it", () => {
    expect(saleSearchHint({ sale: { ...sale("draft"), endTime: null } }, NOW)).toBe("Sale · Draft");
  });
});
