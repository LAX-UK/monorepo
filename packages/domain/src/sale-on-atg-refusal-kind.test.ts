import { describe, expect, it } from "vitest";
import { saleOnAtgRefusalKindOf } from "./sale-on-atg-refusal-kind.js";
import { type SaleStaffStateFacts, saleStaffState } from "./sale-staff-state.js";

const NOW = new Date("2026-12-12T10:00:00Z");
const POLLED = "2026-12-12T09:58:00Z";

function atgSale(overrides: Partial<SaleStaffStateFacts> = {}): SaleStaffStateFacts {
  return {
    status: "draft",
    startTime: "2026-12-10T10:00:00Z",
    endTime: "2026-12-13T19:00:00Z",
    sellingPlatform: "atg",
    atgRemoteStatus: "published",
    atgLinked: true,
    atgLotCount: 10,
    atgEndedLotCount: 0,
    atgSoldLotCount: 0,
    atgSyncEnabled: true,
    atgLastPolledAt: POLLED,
    ...overrides,
  } as SaleStaffStateFacts;
}

function kindOf(facts: SaleStaffStateFacts) {
  return saleOnAtgRefusalKindOf(saleStaffState(facts, NOW), facts);
}

describe("saleOnAtgRefusalKindOf", () => {
  it("names the sentence for each phase of a sale ATG owns", () => {
    expect(
      kindOf(atgSale({ startTime: "2026-12-14T10:00:00Z", endTime: "2026-12-15T10:00:00Z" })),
    ).toBe("upcoming");
    expect(kindOf(atgSale())).toBe("live");
    expect(kindOf(atgSale({ endTime: "2026-12-12T09:00:00Z" }))).toBe("live");
    expect(
      kindOf(
        atgSale({ endTime: "2026-12-12T09:00:00Z", atgBiddingClosed: true, atgEndedLotCount: 10 }),
      ),
    ).toBe("bidding_closed");
    expect(
      kindOf(
        atgSale({
          atgRemoteStatus: "closed",
          atgSoldLotCount: 3,
          atgClosedAt: "2026-12-12T09:30:00Z",
        }),
      ),
    ).toBe("ended");
  });

  it("puts a change made on ATG before the phase, and tells missing from unpublished", () => {
    expect(kindOf(atgSale({ atgRemotePublished: false }))).toBe("changed");
    expect(kindOf(atgSale({ atgRemoteMissingAt: "2026-12-12T09:58:00Z" }))).toBe("not_found");
  });

  it("keeps the phase sentence for a sale that is only not confirmed", () => {
    expect(kindOf(atgSale({ atgLastPolledAt: "2026-12-12T07:00:00Z" }))).toBe("live");
  });

  it("refuses nothing for a sale ATG does not own", () => {
    expect(
      kindOf({
        status: "draft",
        startTime: "2026-12-10T10:00:00Z",
        endTime: "2026-12-13T19:00:00Z",
        atgSyncEnabled: true,
      }),
    ).toBeNull();
  });
});
