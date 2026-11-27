import {
  type AuctionsSignInDetails,
  type AuctionsSignInMissingDetail,
  type AuctionsSignInProfile,
  resolveAuctionsSignInIdentity,
} from "@auction/validators";
import type { AtgSsoConfig } from "./config.js";
import { signHs256Jwt } from "./hs256-jwt.js";
import { buildAtgSsoClaims } from "./sso-claims.js";
import { parseAuthoriseParams } from "./sso-params.js";

/** The bidder as LAX Auctions sign-in needs them. */
export type AuctionsSignInAccount = AuctionsSignInProfile & {
  suspended: boolean;
  deletionRequested: boolean;
};

export interface AuctionsSignInAccountReader {
  find(userId: string): Promise<AuctionsSignInAccount | null>;
}

export interface AuctionsSignInDetailsWriter {
  save(userId: string, details: AuctionsSignInDetails): Promise<void>;
}

export type AuctionsSignInOutcome =
  | { kind: "rejected"; reason: "tenant" | "redirect_url" | "return_url" }
  | {
      kind: "unavailable";
      reason: "not_found" | "suspended" | "deletion_requested" | "email_unverified";
    }
  | { kind: "details_required"; missing: AuctionsSignInMissingDetail[]; emailUnusable: boolean }
  | { kind: "ready"; location: string };

export type AuctionsSignInDeps = {
  config: AtgSsoConfig;
  accounts: AuctionsSignInAccountReader;
  details: AuctionsSignInDetailsWriter;
  now?: () => number;
};

/**
 * Signs a Bid bidder in to the white-label auction site. Bid owns what the token carries (name,
 * mobile, suspension), so the token is minted here; the auth service only forwards the request.
 */
export class AuctionsSignInService {
  private readonly now: () => number;

  constructor(private readonly deps: AuctionsSignInDeps) {
    this.now = deps.now ?? Date.now;
  }

  async start(
    userId: string,
    query: Record<string, string | undefined>,
  ): Promise<AuctionsSignInOutcome> {
    const { config } = this.deps;
    const parsed = parseAuthoriseParams(query, config);
    if (!parsed.ok) return { kind: "rejected", reason: parsed.reason };

    const account = await this.deps.accounts.find(userId);
    if (!account) return { kind: "unavailable", reason: "not_found" };
    if (account.suspended) return { kind: "unavailable", reason: "suspended" };
    if (account.deletionRequested) return { kind: "unavailable", reason: "deletion_requested" };
    // The platform matches people by email, so it only ever gets a confirmed one.
    if (!account.emailVerified) return { kind: "unavailable", reason: "email_unverified" };

    const resolved = resolveAuctionsSignInIdentity(account);
    if (!resolved.ok) {
      return {
        kind: "details_required",
        missing: resolved.missing,
        emailUnusable: resolved.emailUnusable,
      };
    }

    const jwt = signHs256Jwt(
      buildAtgSsoClaims(resolved.identity, config, this.now()),
      config.signingKey,
    );
    const base = new URL(config.identityUrl.toString());
    if (!base.pathname.endsWith("/")) base.pathname = `${base.pathname}/`;
    base.search = "";
    base.hash = "";
    const target = new URL("signin-sso", base);
    target.search = new URLSearchParams({
      jwt,
      tenantId: parsed.params.tenantId,
      redirectUrl: parsed.params.redirectUrl,
      returnUrl: parsed.params.returnUrl,
    }).toString();
    return { kind: "ready", location: target.toString() };
  }

  saveDetails(userId: string, details: AuctionsSignInDetails): Promise<void> {
    return this.deps.details.save(userId, details);
  }
}
