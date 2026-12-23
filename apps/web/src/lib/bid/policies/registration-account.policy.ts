import { biddingAccountPolicy } from "./bidding-account.policy";
import type { BidPolicy, BidPolicyContext, BidPolicyDecision } from "./types";

/**
 * Whether the active account may register for the sale. This mirrors the server's own check
 * (`sale-registration-buyer.service`: membership, role and the organisation's state, nothing
 * else): an authorisation for the sale is asked for at check-in, not at registration, so a buyer
 * agent without one is still offered the register step. Every other refusal is the bidding
 * account's own, with the same words.
 */
export const registrationAccountPolicy: BidPolicy = {
  id: "registration-account",
  evaluate(ctx: BidPolicyContext): BidPolicyDecision {
    const account = ctx.biddingAccount;
    if (
      account?.kind === "organisation" &&
      !account.allowed &&
      account.reason === "authorisation_required"
    ) {
      return { kind: "allow" };
    }
    return biddingAccountPolicy.evaluate(ctx);
  },
};
