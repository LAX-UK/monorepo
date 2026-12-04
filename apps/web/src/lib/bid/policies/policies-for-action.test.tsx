import { evaluateBidPolicies } from "@/lib/bid/evaluate-bid-policies";
import { describe, expect, it, vi } from "vitest";
import { policiesForLotAction } from "./policies-for-action";
import { policyContext } from "./policy-test-context";

vi.mock("@/lib/legal-entity/acting-context.actions", () => ({
  switchActingLegalEntity: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const paused = {
  kind: "organisation",
  name: "Harrington Advisors",
  allowed: false,
  reason: "organisation_state",
  state: "restricted",
  canSwitchToPersonal: true,
} as const;

const noGrant = {
  kind: "organisation",
  name: "Harrington Advisors",
  allowed: false,
  reason: "authorisation_required",
  canSwitchToPersonal: true,
} as const;

const registerSteps = ["register", "registration_pending", "registration_declined"] as const;

describe("policiesForLotAction", () => {
  it.each(registerSteps)("a paused organisation is told so instead of %s", (action) => {
    const entry = policiesForLotAction(action);
    const decision = evaluateBidPolicies(
      entry?.policies ?? [],
      policyContext({ biddingAccount: paused }),
    );
    expect(decision.kind).toBe("block");
  });

  it("an agent without an authorisation can still register, as the server allows", () => {
    const entry = policiesForLotAction("register");
    const decision = evaluateBidPolicies(
      entry?.policies ?? [],
      policyContext({ biddingAccount: noGrant }),
    );
    expect(decision.kind).toBe("allow");
  });

  it("a suspended person is not offered the register step", () => {
    const entry = policiesForLotAction("register");
    const decision = evaluateBidPolicies(
      entry?.policies ?? [],
      policyContext({
        user: { id: "u1", email: "a@b.c", name: "A", role: "client", suspended: true },
      }),
    );
    expect(decision.kind).toBe("block");
  });

  it("registering is not stopped by the lot's state or the bid's size", () => {
    const entry = policiesForLotAction("register");
    expect(entry?.bidSizeMatters).toBe(false);
    const decision = evaluateBidPolicies(
      entry?.policies ?? [],
      policyContext({
        lotStatus: "scheduled",
        biddingAccount: { kind: "organisation", name: "Northbank", allowed: true, bidLimit: 100 },
      }),
    );
    expect(decision.kind).toBe("allow");
  });

  it("bidding is stopped on a lot that is not open, a maximum is not", () => {
    const ctx = policyContext({ lotStatus: "scheduled", biddingLifecycle: { kind: "scheduled" } });
    expect(evaluateBidPolicies(policiesForLotAction("bid")?.policies ?? [], ctx).kind).toBe(
      "block",
    );
    expect(evaluateBidPolicies(policiesForLotAction("set_maximum")?.policies ?? [], ctx).kind).toBe(
      "allow",
    );
  });

  it.each(["sign_in", "pay", "view_purchase"] as const)("%s is never policy-gated", (action) => {
    expect(policiesForLotAction(action)).toBeNull();
  });
});
