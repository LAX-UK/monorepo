import { describe, expect, it } from "vitest";
import {
  ROOM_SALE_HAMMER_ONLY_MESSAGE,
  getSaleModeCapabilities,
  isSaleroomDeliveryMode,
  isSaleroomGatedForOnlineBids,
  lotFormatChangeViolation,
  saleModeAllowsAuctionType,
  saleModeAllowsBidding,
  saleModeAllowsOperatorBidding,
  saleModeAuctionTypeViolation,
  saleModeBidChannels,
  saleModeChangeViolation,
  saleModeEndsManually,
  saleModeInheritsLotTiming,
} from "./sale-mode-policy.js";

describe("sale-mode-policy", () => {
  it("allows web bidding for online and hybrid", () => {
    expect(saleModeAllowsBidding("online")).toBe(true);
    expect(saleModeAllowsBidding("hybrid")).toBe(true);
    expect(saleModeAllowsBidding("onsite")).toBe(false);
  });

  it("allows operator bidding for onsite and hybrid", () => {
    expect(saleModeAllowsOperatorBidding("online")).toBe(true);
    expect(saleModeAllowsOperatorBidding("hybrid")).toBe(true);
    expect(saleModeAllowsOperatorBidding("onsite")).toBe(true);
  });

  it("hybrid inherits lot timing and saleroom capabilities", () => {
    const hybrid = getSaleModeCapabilities("hybrid");
    expect(hybrid.inheritsLotTiming).toBe(true);
    expect(hybrid.allowsStreamUrl).toBe(true);
    expect(hybrid.allowsLocation).toBe(true);
    expect(saleModeInheritsLotTiming("hybrid")).toBe(true);
    expect(isSaleroomDeliveryMode("hybrid")).toBe(true);
  });

  it("online does not inherit lot timing or saleroom delivery", () => {
    const online = getSaleModeCapabilities("online");
    expect(online.allowsStreamUrl).toBe(false);
    expect(saleModeInheritsLotTiming("online")).toBe(false);
    expect(isSaleroomDeliveryMode("online")).toBe(false);
  });

  it("gates hybrid online bids by default and allows opt-out", () => {
    expect(
      isSaleroomGatedForOnlineBids({ deliveryMode: "hybrid", allowOnlineBidsBeforeGoLive: false }),
    ).toBe(true);
    expect(
      isSaleroomGatedForOnlineBids({ deliveryMode: "hybrid", allowOnlineBidsBeforeGoLive: true }),
    ).toBe(false);
    expect(isSaleroomGatedForOnlineBids({ deliveryMode: "online" })).toBe(false);
  });

  it("exposes bid channel visibility per delivery mode", () => {
    expect(saleModeBidChannels("online")).toEqual({ online: true, room: false, phone: false });
    expect(saleModeBidChannels("onsite")).toEqual({ online: false, room: true, phone: true });
    expect(saleModeBidChannels("hybrid")).toEqual({ online: true, room: true, phone: true });
    expect(getSaleModeCapabilities("online").bidChannels.online).toBe(true);
  });

  it("lets staff end every saleroom sale, hybrid included, and no online sale", () => {
    expect(saleModeEndsManually("onsite")).toBe(true);
    expect(saleModeEndsManually("hybrid")).toBe(true);
    expect(saleModeEndsManually("online")).toBe(false);
    for (const mode of ["online", "onsite", "hybrid"] as const) {
      expect(saleModeEndsManually(mode)).toBe(isSaleroomDeliveryMode(mode));
    }
  });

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
});
