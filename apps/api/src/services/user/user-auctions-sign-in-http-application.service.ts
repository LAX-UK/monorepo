import type { AuctionsSignInDetailsWriter } from "../auctions-sign-in/auctions-sign-in.ports.js";
import type { IUserAuctionsSignInHttpApplicationService } from "../interfaces/user-routes/user-auctions-sign-in-http.js";
import type { UserHttpJson } from "../interfaces/user-routes/user-route-http.js";

export class UserAuctionsSignInHttpApplicationService
  implements IUserAuctionsSignInHttpApplicationService
{
  constructor(private readonly details: AuctionsSignInDetailsWriter) {}

  async saveDetails(
    input: Parameters<IUserAuctionsSignInHttpApplicationService["saveDetails"]>[0],
  ): Promise<UserHttpJson> {
    await this.details.save(input.userId, input.body);
    return { status: 200, body: { ok: true } };
  }
}
