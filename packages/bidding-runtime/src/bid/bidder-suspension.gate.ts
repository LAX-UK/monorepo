import type { IUserSuspensionChecker } from "@auction/persistence/interfaces";
import { type Result, err, ok } from "neverthrow";
import { BidError } from "../bid-error.js";

export interface IBidderSuspensionGate {
  assertCanBid(bidderUserId: string): Promise<Result<void, BidError>>;
}

/**
 * A suspended account may not bid on any channel. Suspension is read from the database on every
 * check, never from a cache, so a standing maximum or a scheduled absentee bid is refused the
 * moment the suspension is recorded, not when a request next passes through the HTTP guard.
 */
export class BidderSuspensionGate implements IBidderSuspensionGate {
  constructor(private readonly suspensions: IUserSuspensionChecker) {}

  async assertCanBid(bidderUserId: string): Promise<Result<void, BidError>> {
    if (await this.suspensions.isSuspended(bidderUserId)) {
      return err(new BidError("Account suspended", 403, "account_suspended"));
    }
    return ok(undefined);
  }
}
