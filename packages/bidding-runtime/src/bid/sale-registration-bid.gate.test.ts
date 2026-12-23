import type { ISaleRegistrationBidReader } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import { SaleRegistrationBidGate } from "./sale-registration-bid.gate.js";

function gateWith(
  registration: {
    status: string;
    bidLimit?: string | null;
    origin?: "requested" | "desk" | "automatic";
  } | null,
) {
  const reader = {
    findRegistration: async () => registration,
  } as unknown as ISaleRegistrationBidReader;
  return new SaleRegistrationBidGate(reader);
}

const input = {
  saleId: "sale-1",
  placedByUserId: "u1",
  buyerLegalEntityId: "le-1",
  memberRole: "buyer_agent" as const,
  effectiveAmount: 500,
  operatorBypass: false,
};

describe("SaleRegistrationBidGate refusals", () => {
  it("asks an unregistered agent to register", async () => {
    const r = await gateWith(null).assertCanBid(input);
    expect(r._unsafeUnwrapErr()).toMatchObject({ code: "sale_registration_required" });
  });

  it("tells an agent whose registration is pending to wait", async () => {
    const r = await gateWith({ status: "pending" }).assertCanBid(input);
    expect(r._unsafeUnwrapErr()).toMatchObject({ code: "sale_registration_pending" });
  });

  it("asks a declined agent to register again, carrying the status", async () => {
    const r = await gateWith({ status: "declined" }).assertCanBid(input);
    expect(r._unsafeUnwrapErr()).toMatchObject({
      code: "sale_registration_required",
      details: { registration: "declined" },
    });
  });

  it("names the room under the registration limit", async () => {
    const r = await gateWith({ status: "approved", bidLimit: "300.00" }).assertCanBid(input);
    expect(r._unsafeUnwrapErr()).toMatchObject({
      code: "bid_limit_exceeded",
      details: { available: "300.00" },
    });
  });
});

describe("SaleRegistrationBidGate with an automatic registration", () => {
  const collector = { ...input, memberRole: "owner" as const };

  it("lets a bidder who needs no registration bid, with no limit to enforce", async () => {
    const r = await gateWith({
      status: "approved",
      bidLimit: null,
      origin: "automatic",
    }).assertCanBid({ ...collector, effectiveAmount: 5_000_000 });
    expect(r.isOk()).toBe(true);
  });

  it("still enforces a limit the desk set on the row at check-in", async () => {
    const r = await gateWith({
      status: "approved",
      bidLimit: "300.00",
      origin: "automatic",
    }).assertCanBid(collector);
    expect(r._unsafeUnwrapErr()).toMatchObject({ code: "bid_limit_exceeded" });
  });

  it("is not an approval for a role that must register: a buyer agent still needs a decision", async () => {
    const r = await gateWith({
      status: "approved",
      bidLimit: null,
      origin: "automatic",
    }).assertCanBid(input);
    expect(r._unsafeUnwrapErr()).toMatchObject({ code: "sale_registration_required" });
  });

  it("accepts a buyer agent approved by staff", async () => {
    const r = await gateWith({
      status: "approved",
      bidLimit: null,
      origin: "requested",
    }).assertCanBid(input);
    expect(r.isOk()).toBe(true);
  });
});
