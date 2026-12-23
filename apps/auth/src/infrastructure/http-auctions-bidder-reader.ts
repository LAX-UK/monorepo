import {
  type AuctionsBidderProfile,
  auctionsBidderProfilePath,
  auctionsBidderProfileSchema,
} from "@auction/identity-contracts";
import {
  type WhiteLabelBidderReader,
  WhiteLabelBidderUnavailableError,
} from "../services/white-label-sign-in/white-label-sign-in.ports.js";
import { type IdentityMachineHttpOptions, identityMachineGet } from "./identity-machine-http.js";

/**
 * Asks Bid over the `/internal/identity` boundary. Anything but a well-formed answer rejects
 * with a cause code, so a token is never signed from a guess and operators can see why.
 */
export class HttpAuctionsBidderReader implements WhiteLabelBidderReader {
  constructor(private readonly options: IdentityMachineHttpOptions) {}

  async read(subjectId: string): Promise<AuctionsBidderProfile> {
    const result = await identityMachineGet(this.options, auctionsBidderProfilePath(subjectId));
    if (result.kind !== "response") throw new WhiteLabelBidderUnavailableError(result.kind);
    if (result.status < 200 || result.status >= 300) {
      throw new WhiteLabelBidderUnavailableError("rejected", result.status);
    }
    const parsed = auctionsBidderProfileSchema.safeParse(result.body);
    if (!parsed.success) throw new WhiteLabelBidderUnavailableError("invalid_response");
    return parsed.data;
  }
}
