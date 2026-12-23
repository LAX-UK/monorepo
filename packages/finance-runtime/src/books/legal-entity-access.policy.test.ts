import type { LegalEntity } from "@auction/accounting-domain";
import { describe, expect, it } from "vitest";
import {
  ALL_LEGAL_ENTITIES,
  STAFF_SURFACES,
  SurfaceLegalEntityAccessPolicy,
  mayAccess,
} from "./legal-entity-access.policy.js";

describe("SurfaceLegalEntityAccessPolicy", () => {
  const policy = new SurfaceLegalEntityAccessPolicy();

  it("gives Bid admin London Auction Xchange and LAX Admin London Art Exchange, and nothing more", () => {
    expect(policy.entitiesFor("bid_admin")).toEqual(["london_auction_xchange"]);
    expect(policy.entitiesFor("lax_admin")).toEqual(["london_art_exchange"]);
  });

  it("splits the companies between the surfaces: none is shared, none is left out", () => {
    const seen = STAFF_SURFACES.flatMap((surface) => [...policy.entitiesFor(surface)]);
    expect([...seen].sort()).toEqual([...ALL_LEGAL_ENTITIES].sort());
  });

  it("answers a question about one company by surface, in both directions", () => {
    expect(mayAccess(policy, "bid_admin", "london_auction_xchange")).toBe(true);
    expect(mayAccess(policy, "bid_admin", "london_art_exchange")).toBe(false);
    expect(mayAccess(policy, "lax_admin", "london_art_exchange")).toBe(true);
    expect(mayAccess(policy, "lax_admin", "london_auction_xchange")).toBe(false);
    expect(mayAccess(policy, "bid_admin", "some_other_company" as LegalEntity)).toBe(false);
  });
});
