import { saleDeliveryModes } from "@auction/types";
import { describe, expect, it } from "vitest";
import { SALE_FORMAT_STAFF_WORDS } from "./sale-staff-words.js";
import {
  SALE_FORMAT_WORDS,
  SALE_PLATFORM_WORDS,
  isPartnerBiddingPlatform,
  saleFormatHomeLine,
  salePlatformWords,
} from "./sale-words.js";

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

  it("names a hybrid sale as in the room and online", () => {
    expect(saleFormatHomeLine("hybrid", "London")).toBe("In the room and online");
  });
});

describe("format vocabulary", () => {
  it("words each format once, the same on the label, the cover and the home rows", () => {
    expect(SALE_FORMAT_WORDS.onsite.label).toBe("In the room");
    expect(SALE_FORMAT_WORDS.hybrid.label).toBe("In the room and online");
    for (const mode of ["onsite", "hybrid"] as const) {
      expect(SALE_FORMAT_WORDS[mode].cover).toBe(SALE_FORMAT_WORDS[mode].label);
      expect(SALE_FORMAT_WORDS[mode].home).toBe(SALE_FORMAT_WORDS[mode].label);
    }
  });

  it("shows a map pin for every format that has a room", () => {
    expect(SALE_FORMAT_WORDS.online.icon).toBe("Laptop");
    expect(SALE_FORMAT_WORDS.onsite.icon).toBe("MapPin");
    expect(SALE_FORMAT_WORDS.hybrid.icon).toBe("MapPin");
  });
});

describe("SALE_PLATFORM_WORDS", () => {
  it("has every role filled for the partner platform", () => {
    for (const [role, words] of Object.entries(SALE_PLATFORM_WORDS.atg)) {
      expect(words, role).toBeTruthy();
    }
  });

  it("names ATG in text and sends the bidder to the partner site", () => {
    const atg = SALE_PLATFORM_WORDS.atg;
    expect(atg.live).toBe("Live on ATG");
    expect(atg.bid).toBe("Bid on ATG");
    expect(atg.firstMention).toBe("ATG, our partner auction platform");
    expect(atg.address).toContain("auctions.lax.bid");
  });

  it("leaves LAX's own bidding unlabelled", () => {
    expect(salePlatformWords("lax")).toBeNull();
    expect(salePlatformWords(undefined)).toBeNull();
    expect(salePlatformWords("atg")).toBe(SALE_PLATFORM_WORDS.atg);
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
