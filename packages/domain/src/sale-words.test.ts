import { saleDeliveryModes } from "@auction/types";
import { describe, expect, it } from "vitest";
import { SALE_FORMAT_STAFF_WORDS } from "./sale-staff-words.js";
import { SALE_FORMAT_WORDS, isPartnerBiddingPlatform, saleFormatHomeLine } from "./sale-words.js";

describe("SALE_FORMAT_WORDS", () => {
  it("has an entry with every role filled for each delivery mode", () => {
    for (const mode of saleDeliveryModes) {
      for (const [role, words] of Object.entries(SALE_FORMAT_WORDS[mode])) {
        expect(words, `${mode}.${role}`).toBeTruthy();
      }
    }
  });

  it("keeps the three formats distinguishable in every role", () => {
    const roles = Object.keys(SALE_FORMAT_WORDS.online) as Array<
      keyof typeof SALE_FORMAT_WORDS.online
    >;
    for (const role of roles) {
      if (role === "icon") continue;
      const words = saleDeliveryModes.map((mode) => SALE_FORMAT_WORDS[mode][role]);
      expect(new Set(words).size, role).toBe(saleDeliveryModes.length);
    }
  });
});

describe("saleFormatHomeLine", () => {
  it("names an online sale without a place", () => {
    expect(saleFormatHomeLine("online", "London")).toBe("Online");
  });

  it("names a room sale with its place when it has one", () => {
    expect(saleFormatHomeLine("onsite", " London ")).toBe("In the room, London");
    expect(saleFormatHomeLine("onsite", "  ")).toBe("In the room");
    expect(saleFormatHomeLine("onsite", null)).toBe("In the room");
  });

  it("names a hybrid sale as online and in the room", () => {
    expect(saleFormatHomeLine("hybrid", "London")).toBe("Online and in the room");
  });
});

describe("bidding platforms", () => {
  it("treats only the partner platform as a partner", () => {
    expect(isPartnerBiddingPlatform("atg")).toBe(true);
    expect(isPartnerBiddingPlatform("lax")).toBe(false);
    expect(isPartnerBiddingPlatform(undefined)).toBe(false);
  });
});

describe("SALE_FORMAT_STAFF_WORDS", () => {
  it("has every role filled and distinct for each delivery mode", () => {
    for (const role of ["staff", "staffOption", "staffSetup"] as const) {
      const words = saleDeliveryModes.map((mode) => SALE_FORMAT_STAFF_WORDS[mode][role]);
      expect(new Set(words).size, role).toBe(saleDeliveryModes.length);
      for (const word of words) expect(word).toBeTruthy();
    }
  });
});
