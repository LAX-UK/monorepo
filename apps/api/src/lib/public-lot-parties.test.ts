import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  ANONYMOUS_LOT_VIEWER,
  LOT_FIELD_AUDIENCE,
  LOT_PARTY_KEYS,
  type LotViewer,
  lotForViewer,
} from "./public-lot-parties.js";

const SENTINEL = {
  winnerId: "sentinel-buyer-user",
  buyerLegalEntityId: "sentinel-buyer-account",
  sellerLegalEntityId: "sentinel-seller-account",
  sellerId: "sentinel-seller-user",
  deletedByUserId: "sentinel-staff-user",
} as const;

const soldLot = (over: Partial<Lot> = {}): Lot =>
  ({
    id: "lot-1",
    status: "ended",
    title: "Harbour lights",
    currentPrice: "500.00",
    ...SENTINEL,
    ...over,
  }) as Lot;

const viewer = (userId: string | null, ...accountIds: string[]): LotViewer => ({
  userId,
  accountIds: new Set(accountIds),
});

describe("the party fields of a lot", () => {
  it("are exactly the ids that name who bought, consigned or removed it", () => {
    expect([...LOT_PARTY_KEYS].sort()).toEqual(
      [
        "buyerLegalEntityId",
        "deletedByUserId",
        "sellerId",
        "sellerLegalEntityId",
        "winnerId",
      ].sort(),
    );
  });

  it("are all classified, and each one is a field of the lot", () => {
    expect(Object.keys(LOT_FIELD_AUDIENCE)).toEqual(expect.arrayContaining([...LOT_PARTY_KEYS]));
    for (const key of Object.keys(SENTINEL)) {
      expect(LOT_FIELD_AUDIENCE[key as keyof typeof LOT_FIELD_AUDIENCE]).toBe("party");
    }
  });
});

describe("lotForViewer", () => {
  it("leaves every party id off a lot read by nobody signed in", () => {
    const shown = lotForViewer(soldLot(), ANONYMOUS_LOT_VIEWER);
    for (const key of LOT_PARTY_KEYS) expect(shown).not.toHaveProperty(key);
    const json = JSON.stringify(shown);
    for (const value of Object.values(SENTINEL)) expect(json).not.toContain(value);
  });

  it("keeps whether the lot sold, so a page can say Sold", () => {
    expect(lotForViewer(soldLot(), ANONYMOUS_LOT_VIEWER)).toMatchObject({ hasWinner: true });
    expect(lotForViewer(soldLot({ winnerId: null }), ANONYMOUS_LOT_VIEWER)).toMatchObject({
      hasWinner: false,
    });
  });

  it("does not call a lot sold while its result is open", () => {
    const open = soldLot({ winnerId: null, resultPending: true, hasWinner: true });
    expect(lotForViewer(open, ANONYMOUS_LOT_VIEWER)).toMatchObject({ hasWinner: false });
  });

  it("leaves a lot that is not over without a hasWinner", () => {
    const live = lotForViewer(soldLot({ status: "active", winnerId: null }), ANONYMOUS_LOT_VIEWER);
    expect(live).not.toHaveProperty("hasWinner");
  });

  it("does the same for a different signed-in reader", () => {
    const shown = lotForViewer(soldLot(), viewer("another-buyer", "another-account"));
    const json = JSON.stringify(shown);
    for (const value of Object.values(SENTINEL)) expect(json).not.toContain(value);
  });

  it("shows the winner their own win but not the consignor", () => {
    const shown = lotForViewer(soldLot(), viewer(SENTINEL.winnerId));
    expect(shown).toMatchObject({
      winnerId: SENTINEL.winnerId,
      buyerLegalEntityId: SENTINEL.buyerLegalEntityId,
    });
    expect(shown).not.toHaveProperty("sellerLegalEntityId");
    expect(shown).not.toHaveProperty("sellerId");
  });

  it("shows a member of the winning account its win", () => {
    const shown = lotForViewer(soldLot(), viewer("colleague", SENTINEL.buyerLegalEntityId));
    expect(shown).toMatchObject({ buyerLegalEntityId: SENTINEL.buyerLegalEntityId });
  });

  it("shows a member of the consigning account its consignment but not the buyer", () => {
    const shown = lotForViewer(soldLot(), viewer("member", SENTINEL.sellerLegalEntityId));
    expect(shown).toMatchObject({ sellerLegalEntityId: SENTINEL.sellerLegalEntityId });
    expect(shown).not.toHaveProperty("winnerId");
    expect(shown).not.toHaveProperty("buyerLegalEntityId");
  });

  it("never shows who removed a lot", () => {
    const shown = lotForViewer(soldLot(), viewer(SENTINEL.winnerId, SENTINEL.sellerLegalEntityId));
    expect(shown).not.toHaveProperty("deletedByUserId");
  });

  it("returns a lot that carries no party id as it is", () => {
    const bare = { id: "lot-2", status: "active", title: "Bare" } as Lot;
    expect(lotForViewer(bare, ANONYMOUS_LOT_VIEWER)).toBe(bare);
  });

  it("keeps everything else on the lot, including fields the lot type does not list", () => {
    const withZone = soldLot({ marketingDetails: {} }) as Lot & { timeZone: string };
    withZone.timeZone = "Europe/London";
    const shown = lotForViewer(withZone, ANONYMOUS_LOT_VIEWER);
    expect(shown).toMatchObject({
      id: "lot-1",
      title: "Harbour lights",
      currentPrice: "500.00",
      timeZone: "Europe/London",
    });
  });
});
