import type { ResolvedLotAction } from "@auction/domain";
import { defaultBidPolicies } from "./index";
import { notLivePolicy } from "./not-live.policy";
import { registrationAccountPolicy } from "./registration-account.policy";
import { suspendedPolicy } from "./suspended.policy";
import type { BidPolicy } from "./types";

/** The policies that may stop an action with a reason, and whether the next bid's size matters. */
export type ActionPolicies = { policies: readonly BidPolicy[]; bidSizeMatters: boolean };

const BIDDING: ActionPolicies = { policies: defaultBidPolicies, bidSizeMatters: true };

/** A maximum can be left before a lot opens, so "not open yet" doesn't block that action. */
const MAXIMUM: ActionPolicies = {
  policies: defaultBidPolicies.filter((policy) => policy !== notLivePolicy),
  bidSizeMatters: true,
};

/** Registering for the sale: only the person's and the account's standing decide, as on the server; not the lot or the bid. */
const REGISTERING: ActionPolicies = {
  policies: [suspendedPolicy, registrationAccountPolicy],
  bidSizeMatters: false,
};

/**
 * The policies for what the lot page offers, or `null` when none ever stop it (signing in,
 * paying, reading a result). An organisation whose bidding is paused is told so before it is
 * offered a register step that could not end in a bid.
 */
export function policiesForLotAction(action: ResolvedLotAction): ActionPolicies | null {
  switch (action) {
    case "bid":
    case "bid_and_watch_saleroom":
      return BIDDING;
    case "set_maximum":
      return MAXIMUM;
    case "register":
    case "registration_pending":
    case "registration_declined":
      return REGISTERING;
    default:
      return null;
  }
}
