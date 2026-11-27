import {
  type AuctionsBidderProfile,
  auctionsBidderProfilePath,
  auctionsBidderProfileSchema,
} from "@auction/identity-contracts";
import type { WhiteLabelBidderReader } from "../services/white-label-sign-in/white-label-sign-in.ports.js";

type Fetch = typeof globalThis.fetch;

export class AuctionsBidderUnavailableError extends Error {
  constructor(
    readonly code: "not_configured" | "timeout" | "network" | "rejected" | "invalid_response",
    readonly status?: number,
  ) {
    super(`auctions_bidder_${code}`);
    this.name = "AuctionsBidderUnavailableError";
  }
}

export type HttpAuctionsBidderReaderOptions = {
  /** Bid's internal API base URL. */
  baseUrl: string | undefined;
  clientId: string | undefined;
  clientSecret: string | undefined;
  timeoutMs: number;
  fetch?: Fetch | undefined;
};

/**
 * Asks Bid over the `/internal/identity` boundary with the shared Identity machine credentials.
 * No retry: a person is waiting. Anything but a well-formed answer rejects, so a token is never
 * signed from a guess.
 */
export class HttpAuctionsBidderReader implements WhiteLabelBidderReader {
  private readonly fetch: Fetch;

  constructor(private readonly options: HttpAuctionsBidderReaderOptions) {
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  async read(subjectId: string): Promise<AuctionsBidderProfile> {
    const { baseUrl, clientId, clientSecret } = this.options;
    if (!baseUrl || !clientId || !clientSecret) {
      throw new AuctionsBidderUnavailableError("not_configured");
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const response = await this.fetch(
        `${baseUrl.replace(/\/$/, "")}${auctionsBidderProfilePath(subjectId)}`,
        {
          method: "GET",
          headers: {
            "x-identity-client-id": clientId,
            "x-identity-client-secret": clientSecret,
          },
          signal: controller.signal,
        },
      );
      if (!response.ok) throw new AuctionsBidderUnavailableError("rejected", response.status);
      const parsed = auctionsBidderProfileSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new AuctionsBidderUnavailableError("invalid_response");
      return parsed.data;
    } catch (error) {
      if (error instanceof AuctionsBidderUnavailableError) throw error;
      throw new AuctionsBidderUnavailableError(controller.signal.aborted ? "timeout" : "network");
    } finally {
      clearTimeout(timeout);
    }
  }
}
