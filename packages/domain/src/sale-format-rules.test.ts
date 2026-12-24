import { saleDeliveryModes } from "@auction/types";
import { describe, expect, it } from "vitest";
import { publicDeliveryMode, saleOffersHowToBid } from "./sale-format-rules.js";
import { HOW_TO_BID_OPTIONS } from "./sale-how-to-bid.js";

const PLATFORMS = ["atg", "lax", "free", undefined] as const;

describe("publicDeliveryMode", () => {
  it("shows a sale on ATG as online whatever format it carries", () => {
    for (const deliveryMode of saleDeliveryModes) {
      expect(publicDeliveryMode({ deliveryMode, sellingPlatform: "atg" })).toBe("online");
    }
    expect(publicDeliveryMode({ sellingPlatform: "atg" })).toBe("online");
  });

  it("keeps the format of any other sale, and reads no format as in the room", () => {
    for (const deliveryMode of saleDeliveryModes) {
      expect(publicDeliveryMode({ deliveryMode, sellingPlatform: "lax" })).toBe(deliveryMode);
    }
    expect(publicDeliveryMode({})).toBe("onsite");
  });
});

describe("saleOffersHowToBid", () => {
  it("puts a hybrid sale under both options", () => {
    expect(saleOffersHowToBid({ deliveryMode: "hybrid" }, "online")).toBe(true);
    expect(saleOffersHowToBid({ deliveryMode: "hybrid" }, "onsite")).toBe(true);
  });

  it("puts a hybrid sale on ATG under online only", () => {
    const sale = { deliveryMode: "hybrid", sellingPlatform: "atg" } as const;
    expect(saleOffersHowToBid(sale, "online")).toBe(true);
    expect(saleOffersHowToBid(sale, "onsite")).toBe(false);
  });

  it("keeps an online sale and a room sale apart", () => {
    expect(saleOffersHowToBid({ deliveryMode: "online" }, "onsite")).toBe(false);
    expect(saleOffersHowToBid({ deliveryMode: "onsite" }, "online")).toBe(false);
  });

  it("puts a sale on ATG under online only, whatever its format", () => {
    for (const deliveryMode of saleDeliveryModes) {
      const sale = { deliveryMode, sellingPlatform: "atg" };
      expect(saleOffersHowToBid(sale, "online"), deliveryMode).toBe(true);
      expect(saleOffersHowToBid(sale, "onsite"), deliveryMode).toBe(false);
    }
  });

  it("counts every sale under at least one option", () => {
    for (const deliveryMode of [...saleDeliveryModes, undefined]) {
      for (const sellingPlatform of PLATFORMS) {
        const sale = { deliveryMode, sellingPlatform };
        const ways = HOW_TO_BID_OPTIONS.filter((way) => saleOffersHowToBid(sale, way));
        expect(ways.length, `${deliveryMode} on ${sellingPlatform}`).toBeGreaterThan(0);
      }
    }
  });

  it("counts a sale with no format under in the room, as its label reads", () => {
    expect(saleOffersHowToBid({}, "onsite")).toBe(true);
    expect(saleOffersHowToBid({}, "online")).toBe(false);
  });
});
