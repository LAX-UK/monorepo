import { describe, expect, it } from "vitest";
import {
  ROOM_SALE_HAMMER_ONLY_MESSAGE,
  lotFormatChangeViolation,
  saleModeAllowsAuctionType,
  saleModeAuctionTypeViolation,
  saleModeChangeViolation,
} from "./sale-lot-format-policy.js";

describe("room sales sell at the hammer", () => {
  it("refuses Buy now and Dutch lots in onsite and hybrid sales only", () => {
    for (const mode of ["onsite", "hybrid"] as const) {
      expect(saleModeAllowsAuctionType(mode, "buy_it_now")).toBe(false);
      expect(saleModeAllowsAuctionType(mode, "dutch")).toBe(false);
      expect(saleModeAllowsAuctionType(mode, "english")).toBe(true);
      expect(saleModeAllowsAuctionType(mode, "sealed")).toBe(true);
    }
    for (const type of ["english", "sealed", "buy_it_now", "dutch"] as const) {
      expect(saleModeAllowsAuctionType("online", type)).toBe(true);
    }
  });

  it("gives the field error only for a refused type", () => {
    expect(saleModeAuctionTypeViolation("hybrid", "dutch")).toBe(ROOM_SALE_HAMMER_ONLY_MESSAGE);
    expect(saleModeAuctionTypeViolation("hybrid", "english")).toBeNull();
    expect(saleModeAuctionTypeViolation("online", "buy_it_now")).toBeNull();
  });

  it("names how many lots block a switch to a room sale", () => {
    const lots = [
      { auctionType: "english" },
      { auctionType: "buy_it_now" },
      { auctionType: "dutch" },
    ] as const;
    expect(saleModeChangeViolation("hybrid", lots)).toContain(
      "2 lots are Buy now or Dutch. Onsite and hybrid sales sell at the hammer, so change those lots to English or sealed first.",
    );
    expect(saleModeChangeViolation("onsite", [lots[1]])).toContain(
      "1 lot is Buy now or Dutch. Onsite and hybrid sales sell at the hammer, so change that lot to English or sealed first.",
    );
    expect(saleModeChangeViolation("hybrid", [lots[0]])).toBeNull();
    expect(saleModeChangeViolation("online", lots)).toBeNull();
  });

  describe("lotFormatChangeViolation", () => {
    const wrong = { auctionType: "buy_it_now", saleId: "s1" } as const;

    it("refuses a new lot, or a changed type or sale, in the wrong format", () => {
      expect(lotFormatChangeViolation({ mode: "hybrid", before: null, next: wrong })).toBe(
        ROOM_SALE_HAMMER_ONLY_MESSAGE,
      );
      expect(
        lotFormatChangeViolation({
          mode: "hybrid",
          before: { auctionType: "english", saleId: "s1" },
          next: wrong,
        }),
      ).toBe(ROOM_SALE_HAMMER_ONLY_MESSAGE);
      expect(
        lotFormatChangeViolation({
          mode: "hybrid",
          before: { auctionType: "buy_it_now", saleId: null },
          next: wrong,
        }),
      ).toBe(ROOM_SALE_HAMMER_ONLY_MESSAGE);
    });

    it("lets a lot that is already in the wrong format be edited otherwise", () => {
      expect(lotFormatChangeViolation({ mode: "hybrid", before: wrong, next: wrong })).toBeNull();
    });

    it("allows any change into an allowed format", () => {
      expect(
        lotFormatChangeViolation({
          mode: "hybrid",
          before: wrong,
          next: { auctionType: "english", saleId: "s1" },
        }),
      ).toBeNull();
    });
  });
});
