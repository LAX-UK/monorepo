import { describe, expect, it } from "vitest";
import {
  PROFILE_QUEUE_DOMAINS,
  STAFF_ROLE_PROFILE,
  queueDomainsForStaffRoles,
  workDomainAllowed,
} from "./admin-works-scope.js";

describe("the areas a person's work covers", () => {
  it("gives a single role its profile's areas", () => {
    expect(queueDomainsForStaffRoles(["finance"] as never)).toEqual(PROFILE_QUEUE_DOMAINS.finance);
    expect(queueDomainsForStaffRoles(["administrator"] as never)).toEqual(
      PROFILE_QUEUE_DOMAINS.oversight,
    );
  });

  it("gives several roles the union, each area once", () => {
    const areas = queueDomainsForStaffRoles(["finance", "fulfilment"] as never);
    expect(new Set(areas).size).toBe(areas.length);
    expect(areas).toEqual(
      expect.arrayContaining(["Finance", "Compliance", "Operations", "People"]),
    );
  });

  it("falls back to the saleroom profile for someone with no role, as the Works screen does", () => {
    expect(queueDomainsForStaffRoles([] as never)).toEqual(
      PROFILE_QUEUE_DOMAINS.auction_operations,
    );
  });

  it("maps every staff role to a profile", () => {
    for (const profile of Object.values(STAFF_ROLE_PROFILE)) {
      expect(PROFILE_QUEUE_DOMAINS[profile]).toBeDefined();
    }
  });

  it("allows an item when its area is the person's, or when it has no area", () => {
    expect(workDomainAllowed("finance", ["Finance"])).toBe(true);
    expect(workDomainAllowed("compliance", ["Finance"])).toBe(false);
    expect(workDomainAllowed("saleroom", ["Operations"])).toBe(true);
    expect(workDomainAllowed("fulfilment", ["Operations"])).toBe(true);
    expect(workDomainAllowed("clients", ["Catalog"])).toBe(false);
    expect(workDomainAllowed("something_new", [])).toBe(true);
  });
});
