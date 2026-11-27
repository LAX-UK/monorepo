import type { AuctionsSignInDetails } from "@auction/validators";
import type { ProfileService } from "../profile.service.js";
import type {
  AuctionsSignInAccount,
  AuctionsSignInAccountReader,
  AuctionsSignInDetailsWriter,
} from "./auctions-sign-in.service.js";

/**
 * Reads and saves through the Bid profile service, so LAX Auctions sees the same name, mobile
 * and verified phone as `GET /users/me`.
 */
export class ProfileAuctionsSignInAccounts
  implements AuctionsSignInAccountReader, AuctionsSignInDetailsWriter
{
  constructor(private readonly profiles: Pick<ProfileService, "getProfile" | "updateProfile">) {}

  async find(userId: string): Promise<AuctionsSignInAccount | null> {
    const row = await this.profiles.getProfile(userId);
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
      deletionRequested: row.deletionRequestedAt != null,
    };
  }

  save(userId: string, details: AuctionsSignInDetails): Promise<void> {
    return this.profiles.updateProfile(userId, details);
  }
}
