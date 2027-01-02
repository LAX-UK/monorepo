import { describe, expect, it } from "vitest";
import { eventCompanyOf, eventNamespacesHiddenFrom } from "./event-company.js";
import { ALL_LIVE_DOMAIN_EVENT_TYPES, DOMAIN_EVENT_REGISTRY } from "./registry.js";

describe("event company", () => {
  it("places every catalogued event", () => {
    const unplaced = ALL_LIVE_DOMAIN_EVENT_TYPES.filter((type) => !eventCompanyOf(type));
    expect(unplaced).toEqual([]);
  });

  it("gives every event only Shop writes to London Art Exchange", () => {
    const shopOnly = ALL_LIVE_DOMAIN_EVENT_TYPES.filter((type) =>
      DOMAIN_EVENT_REGISTRY[type].producers.every((producer) => producer === "shop-api"),
    );
    expect(shopOnly.length).toBeGreaterThan(0);
    for (const type of shopOnly) expect(eventCompanyOf(type), type).toBe("london_art_exchange");
  });

  it("hides Shop events from London Auction Xchange and keeps Bid and shared ones", () => {
    const hidden = eventNamespacesHiddenFrom(["london_auction_xchange"]);
    expect(hidden.sort()).toEqual(["alert", "shop"]);
    expect(eventCompanyOf("payment.captured")).toBe("london_auction_xchange");
    expect(eventCompanyOf("user.registered")).toBe("platform");
  });

  it("leaves an unknown namespace unplaced", () => {
    expect(eventCompanyOf("unheard_of.happened")).toBeUndefined();
    expect(eventCompanyOf("constructor.happened")).toBeUndefined();
  });
});
