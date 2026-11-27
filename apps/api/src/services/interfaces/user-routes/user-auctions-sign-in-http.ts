import type { AuctionsSignInDetails } from "@auction/validators";
import type { UserHttpJson } from "./user-route-http.js";

/** LAX Auctions (white-label) sign-in for the signed-in bidder. */
export interface IUserAuctionsSignInHttpApplicationService {
  /** Checks the auction site's request and returns where to send the person next. */
  start(input: {
    userId: string;
    body: { tenantId: string; redirectUrl: string; returnUrl: string };
  }): Promise<UserHttpJson>;

  /** Saves the name and mobile LAX Auctions needs to the Bid profile. */
  saveDetails(input: { userId: string; body: AuctionsSignInDetails }): Promise<UserHttpJson>;
}
