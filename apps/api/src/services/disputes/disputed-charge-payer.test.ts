import type { Database } from "@auction/db";
import type { IDisputePayerReader } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { DisputedChargePayerResolver } from "./disputed-charge-payer.js";

const tx = {} as Database;
const charge = { chargeId: "ch_1", paymentIntentId: "pi_1" };

function setup(opts: {
  group?: string | null;
  customer?: unknown;
  entityOfCustomer?: string | null;
  stripeFails?: boolean;
}) {
  const reader: IDisputePayerReader = {
    buyerOfGroupChargeInTransaction: vi.fn(async () => opts.group ?? null),
    legalEntityOfStripeCustomerInTransaction: vi.fn(async () => opts.entityOfCustomer ?? null),
  };
  const retrieveCharge = vi.fn(async () => {
    if (opts.stripeFails) throw new Error("stripe down");
    return { customer: opts.customer ?? null } as never;
  });
  return {
    reader,
    retrieveCharge,
    resolver: new DisputedChargePayerResolver(reader, { retrieveCharge }),
  };
}

describe("DisputedChargePayerResolver", () => {
  it("answers the account of the Pay several group the charge settled, without asking Stripe", async () => {
    const { resolver, retrieveCharge } = setup({ group: "buyer-group" });
    expect(await resolver.legalEntityIdOf(tx, charge)).toBe("buyer-group");
    expect(retrieveCharge).not.toHaveBeenCalled();
  });

  it("falls back to the account behind the charge's Stripe customer", async () => {
    const { resolver, reader } = setup({ customer: "cus_1", entityOfCustomer: "buyer-1" });
    expect(await resolver.legalEntityIdOf(tx, charge)).toBe("buyer-1");
    expect(reader.legalEntityOfStripeCustomerInTransaction).toHaveBeenCalledWith(tx, "cus_1");
  });

  it("reads an expanded customer too", async () => {
    const { resolver } = setup({ customer: { id: "cus_2" }, entityOfCustomer: "buyer-2" });
    expect(await resolver.legalEntityIdOf(tx, charge)).toBe("buyer-2");
  });

  it("is unknown when the charge names no customer or the customer belongs to no account", async () => {
    expect(await setup({}).resolver.legalEntityIdOf(tx, charge)).toBeNull();
    expect(
      await setup({ customer: "cus_x", entityOfCustomer: null }).resolver.legalEntityIdOf(
        tx,
        charge,
      ),
    ).toBeNull();
  });

  it("is unknown, not a guess, when Stripe cannot be asked", async () => {
    const { resolver } = setup({ stripeFails: true });
    expect(await resolver.legalEntityIdOf(tx, charge)).toBeNull();
  });
});
