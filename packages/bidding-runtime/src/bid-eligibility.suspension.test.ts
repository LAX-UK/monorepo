import type { IUserSuspensionChecker } from "@auction/persistence/interfaces";
import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { createBidEligibilityContext, createBidEligibilityRules } from "./bid-eligibility.rules.js";
import type { BidEligibilityRuleDeps } from "./bid-eligibility.rules.js";
import { BidderSuspensionGate } from "./bid/bidder-suspension.gate.js";
import { PerLotBiddingLimitGate } from "./bid/bidding-limit.gate.js";
import type { BidEligibilityCheckInput } from "./ports.js";

const SUSPENDED = "suspended-1";
const ACTIVE = "active-1";

const suspensions: IUserSuspensionChecker = {
  isSuspended: async (userId) => userId === SUSPENDED,
};

function rules(identity = vi.fn(async () => ok(undefined))) {
  const pass = { assertCanBid: async () => ok(undefined) };
  const deps = {
    identityEligibilityGate: {
      assertSelfServiceEligible: identity,
      assertValidatedOperatorEligible: identity,
    },
    amlGate: pass,
    lotRulesReader: {
      findLotBidRules: async () => ({
        saleId: "sale-1",
        autoBidEnabled: true,
        minBidIncrement: "10",
        autoBidStepMin: null,
        autoBidStepMax: null,
        autoBidStepPresets: null,
      }),
    },
    bidAuthority: { resolve: async () => ({ allowed: true, role: "owner" }) },
    operatorPolicy: {
      isActiveTelephoneBooking: async () => true,
      resolveOperatorCap: async () => null,
      assertCapNotExceeded: () => undefined,
    },
    saleRegistrationGate: pass,
    bidderRoleGate: pass,
    bidderSuspensionGate: new BidderSuspensionGate(suspensions),
    biddingLimitGate: new PerLotBiddingLimitGate(),
  } as unknown as BidEligibilityRuleDeps;
  return createBidEligibilityRules(deps);
}

async function run(
  input: Partial<BidEligibilityCheckInput> & { placedByUserId: string },
  identity?: ReturnType<typeof vi.fn>,
) {
  const full: BidEligibilityCheckInput = {
    buyerLegalEntityId: "le-1",
    lotId: "lot-1",
    amount: 100,
    ...input,
  };
  const ctx = createBidEligibilityContext(full);
  for (const rule of rules(identity as never)) {
    const result = await rule.apply(ctx);
    if (result.isErr()) return result;
  }
  return ok(undefined);
}

const channels: Array<[string, Partial<BidEligibilityCheckInput>]> = [
  ["online", { placedVia: "web" }],
  ["standing maximum", { placedVia: "web", maxAutoBidAmount: 500 }],
  ["absentee", { placedVia: "absentee", maxAutoBidAmount: 500 }],
  ["telephone", { placedVia: "telephone", telephoneBookingId: "booking-1", saleId: "sale-1" }],
  ["paddle", { placedVia: "saleroom", paddleNumber: 42, saleId: "sale-1" }],
];

describe("not_suspended rule", () => {
  describe.each(channels)("%s bids", (_name, channel) => {
    it("accepts an account that is not suspended", async () => {
      expect((await run({ placedByUserId: ACTIVE, ...channel })).isOk()).toBe(true);
    });

    it("refuses a suspended account", async () => {
      const result = await run({ placedByUserId: SUSPENDED, ...channel });

      expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
        403,
        "account_suspended",
      ]);
    });
  });

  it("is the first rule, so nothing else is consulted for a suspended account", async () => {
    expect(rules()[0]?.name).toBe("not_suspended");
    const identity = vi.fn(async () => ok(undefined));

    await run({ placedByUserId: SUSPENDED }, identity);

    expect(identity).not.toHaveBeenCalled();
  });

  it("hands the KYC threshold the standing maximum when it exceeds the bid", async () => {
    const identity = vi.fn(async () => ok(undefined));

    await run({ placedByUserId: ACTIVE, amount: 100, maxAutoBidAmount: 50_000 }, identity);

    expect(identity).toHaveBeenCalledWith(ACTIVE, { amount: 50_000, lotId: "lot-1" });
  });
});
