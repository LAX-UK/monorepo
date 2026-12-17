import { lotAuctionTypes } from "@auction/types";
import { Gavel, Lock, Tag, TrendingDown } from "lucide-react";
import { describe, expect, it } from "vitest";
import { LOT_AUCTION_TYPE_REGISTRY, lotAuctionTypeLabel } from "./lot-auction-type-registry";
import { resolveLotAuctionTypePresentation } from "./resolve-lot-auction-type";

describe("lot-auction-type registry", () => {
  it("maps each type to its staff label, one neutral tone and a kind icon", () => {
    expect(LOT_AUCTION_TYPE_REGISTRY.english).toEqual({
      label: "English",
      tone: "neutral",
      icon: Gavel,
    });
    expect(LOT_AUCTION_TYPE_REGISTRY.dutch).toEqual({
      label: "Dutch",
      tone: "neutral",
      icon: TrendingDown,
    });
    expect(LOT_AUCTION_TYPE_REGISTRY.sealed).toEqual({
      label: "Sealed bid",
      tone: "neutral",
      icon: Lock,
    });
    expect(LOT_AUCTION_TYPE_REGISTRY.buy_it_now).toEqual({
      label: "Buy it now",
      tone: "neutral",
      icon: Tag,
    });
  });

  it("covers every LotAuctionType from domain (OCP guard)", () => {
    for (const type of lotAuctionTypes) {
      expect(LOT_AUCTION_TYPE_REGISTRY[type]).toBeDefined();
      expect(LOT_AUCTION_TYPE_REGISTRY[type].label.length).toBeGreaterThan(0);
    }
    expect(Object.keys(LOT_AUCTION_TYPE_REGISTRY)).toHaveLength(lotAuctionTypes.length);
  });

  it("lotAuctionTypeLabel delegates to registry", () => {
    expect(lotAuctionTypeLabel("english")).toBe("English");
    expect(lotAuctionTypeLabel("buy_it_now")).toBe("Buy it now");
  });

  it("resolveLotAuctionTypePresentation returns registry entry", () => {
    expect(resolveLotAuctionTypePresentation("sealed")).toBe(LOT_AUCTION_TYPE_REGISTRY.sealed);
  });
});
