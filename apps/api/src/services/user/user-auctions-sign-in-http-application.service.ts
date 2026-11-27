import type { AuctionsSignInService } from "../auctions-sign-in/auctions-sign-in.service.js";
import type { IUserAuctionsSignInHttpApplicationService } from "../interfaces/user-routes/user-auctions-sign-in-http.js";
import type { UserHttpJson } from "../interfaces/user-routes/user-route-http.js";

const NOT_FOUND: UserHttpJson = { status: 404, body: { error: "not_found" } };

/** Maps the sign-in outcomes to HTTP. With the feature off (no service) both calls are 404. */
export class UserAuctionsSignInHttpApplicationService
  implements IUserAuctionsSignInHttpApplicationService
{
  constructor(
    private readonly service: Pick<AuctionsSignInService, "start" | "saveDetails"> | null,
  ) {}

  async start(input: Parameters<IUserAuctionsSignInHttpApplicationService["start"]>[0]) {
    if (!this.service) return NOT_FOUND;
    const outcome = await this.service.start(input.userId, input.body);
    switch (outcome.kind) {
      case "rejected":
        return { status: 400, body: { error: "invalid_request", reason: outcome.reason } };
      case "unavailable":
        return { status: 403, body: { error: "unavailable", reason: outcome.reason } };
      case "details_required":
        return {
          status: 200,
          body: {
            data: {
              status: "details_required",
              missing: outcome.missing,
              emailUnusable: outcome.emailUnusable,
            },
          },
        };
      case "ready":
        return { status: 200, body: { data: { status: "ready", location: outcome.location } } };
    }
  }

  async saveDetails(
    input: Parameters<IUserAuctionsSignInHttpApplicationService["saveDetails"]>[0],
  ) {
    if (!this.service) return NOT_FOUND;
    await this.service.saveDetails(input.userId, input.body);
    return { status: 200, body: { ok: true } };
  }
}
