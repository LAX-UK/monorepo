import type { AuctionsSignInDetails } from "@auction/validators";
import type { ProfileService } from "../profile.service.js";
import type {
  AuctionsBidder,
  AuctionsBidderReader,
  AuctionsSignInDetailsWriter,
} from "./auctions-sign-in.ports.js";

/**
 * Reads and saves through the Bid profile service, so LAX Auctions sees the same name, mobile
 * and verified phone as `GET /users/me` (and the "complete your details" page).
 */
export class ProfileAuctionsSignInAccounts
  implements AuctionsBidderReader, AuctionsSignInDetailsWriter
{
  constructor(private readonly profiles: Pick<ProfileService, "getProfile" | "updateProfile">) {}

  async find(subjectId: string): Promise<AuctionsBidder | null> {
    const row = await this.profiles.getProfile(subjectId);
    if (!row) return null;
    return {
      email: row.email,
      emailVerified: row.emailVerified,
      firstName: row.firstName,
      lastName: row.lastName,
      mobile: row.mobile,
      mobileCountry: row.mobileCountry,
      phoneNumber: row.phoneNumber,
      phoneNumberVerified: row.phoneNumberVerified,
      suspended: row.suspended,
    };
  }

  save(subjectId: string, details: AuctionsSignInDetails): Promise<void> {
    return this.profiles.updateProfile(subjectId, details);
  }
}
