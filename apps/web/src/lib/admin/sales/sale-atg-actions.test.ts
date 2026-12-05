import { type SaleStaffStateFacts, saleStaffState } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { saleAtgActionFacts } from "./sale-atg-actions";

const NOW = new Date("2026-12-12T10:00:00.000Z");
const LINK = "https://auctions.example/sale/modern-prints";

const owned = (patch: Partial<SaleStaffStateFacts> = {}): SaleStaffStateFacts =>
  ({
    status: "draft",
    startTime: "2026-12-01T10:00:00.000Z",
    endTime: "2026-12-13T19:00:00.000Z",
    atgSyncEnabled: true,
    sellingPlatform: "atg",
    atgRemoteStatus: "published",
    atgLotCount: 265,
    atgEndedLotCount: 0,
    atgPublishedAt: "2026-11-20T10:00:00.000Z",
    atgLastPolledAt: "2026-12-12T09:58:00.000Z",
    ...patch,
  }) as SaleStaffStateFacts;

function factsOf(facts: SaleStaffStateFacts, link: string | null = LINK) {
  return saleAtgActionFacts(saleStaffState(facts, NOW), facts, link, NOW);
}

describe("saleAtgActionFacts", () => {
  it("has nothing for a sale ATG does not own", () => {
    expect(
      factsOf({
        status: "draft",
        startTime: "2026-12-01T10:00:00.000Z",
        endTime: "2026-12-13T19:00:00.000Z",
        atgSyncEnabled: true,
        atgRemoteStatus: "created",
      }),
    ).toBeNull();
  });

  it("gives a live sale the live sentence, a check and the public link, and no close", () => {
    expect(factsOf(owned())).toEqual({
      refusal: "Bidding is open on ATG. Close the ATG auction first.",
      openLots: 265,
      closable: false,
      checkable: true,
      publicUrl: LINK,
    });
  });

  it("offers a close once bidding has finished", () => {
    const finished = factsOf(
      owned({ endTime: "2026-12-12T09:00:00.000Z", atgBiddingClosed: true, atgEndedLotCount: 265 }),
    );
    expect(finished).toMatchObject({
      refusal: "Bidding has finished on ATG. Close the ATG auction first.",
      openLots: 0,
      closable: true,
    });
  });

  it("offers a close when ATG changed the auction, in either way", () => {
    expect(factsOf(owned({ atgRemotePublished: false }))).toMatchObject({
      refusal: expect.stringContaining("no longer shows this auction as published"),
      closable: true,
    });
    expect(factsOf(owned({ atgRemoteMissingAt: "2026-12-12T09:58:00.000Z" }))).toMatchObject({
      refusal: expect.stringContaining("no longer has this auction"),
      closable: true,
    });
  });

  it("offers no close after the auction is closed, and says to settle by hand", () => {
    expect(
      factsOf(
        owned({
          atgRemoteStatus: "closed",
          atgSoldLotCount: 212,
          atgClosedAt: "2026-12-12T09:30:00.000Z",
        }),
      ),
    ).toMatchObject({ refusal: expect.stringContaining("Settle it by hand"), closable: false });
  });

  it("offers no fresh check where the sync is off, and has no link until staff enter one", () => {
    expect(factsOf(owned({ atgSyncEnabled: false }), null)).toMatchObject({
      checkable: false,
      publicUrl: null,
    });
    expect(factsOf(owned(), "")).toMatchObject({ publicUrl: null });
  });

  it("offers a check only while the sync still polls the auction", () => {
    const closed = (closedAt: string) =>
      factsOf(owned({ atgRemoteStatus: "closed", atgSoldLotCount: 3, atgClosedAt: closedAt }));
    expect(closed("2026-12-10T10:00:00.000Z")?.checkable).toBe(true);
    expect(closed("2026-11-01T10:00:00.000Z")?.checkable).toBe(false);
  });
});
