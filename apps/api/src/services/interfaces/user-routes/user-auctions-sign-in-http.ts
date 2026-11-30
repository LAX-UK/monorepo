import type { AuctionsSignInDetails } from "@auction/validators";
import type { UserHttpJson } from "./user-route-http.js";

/** The bidder's own part of LAX Auctions (white-label) sign-in. */
export interface IUserAuctionsSignInHttpApplicationService {
  /** Saves the name and mobile LAX Auctions needs to the Bid profile. */
  saveDetails(input: { userId: string; body: AuctionsSignInDetails }): Promise<UserHttpJson>;
}
