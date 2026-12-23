import type {
  AuthRefusalBranch,
  AuthRejectionReason,
  AuthenticatedUser,
  IAuthenticator,
} from "../services/interfaces/authenticator.js";
import type { IIdentityAuthenticator } from "./bid-context-enriched-authenticator.js";

/**
 * For read-only portfolio routes only. A person whose Identity token verifies but who has no Bid
 * profile yet (the profile is provisioned asynchronously after registration) holds nothing, so
 * the portfolio answers "empty" rather than "unauthorized".
 *
 * Everything else is left to the wrapped authenticator: it alone decides whether a profile-holder
 * is allowed in, so disabled and merged identities stay refused and an unverified token stays
 * unauthenticated. This only fills the one gap — a verified identity with no profile row at all —
 * and never creates a profile.
 */
export class ProfilelessPortfolioReadAuthenticator implements IAuthenticator {
  constructor(
    private readonly inner: IAuthenticator,
    private readonly identity: IIdentityAuthenticator,
  ) {}

  diagnoseRejection(headers: Headers): Promise<AuthRejectionReason | null> {
    return this.inner.diagnoseRejection?.(headers) ?? Promise.resolve(null);
  }

  refusalBranch(headers: Headers): { branch: AuthRefusalBranch; hasSessionId: boolean } | null {
    return this.inner.refusalBranch?.(headers) ?? null;
  }

  async getSessionUser(headers: Headers): Promise<AuthenticatedUser | null> {
    const user = await this.inner.getSessionUser(headers);
    if (user) return user;
    // The wrapped authenticator already read the profile and recorded why it refused, so the
    // profileless case is read from that answer rather than by loading the profile a second time.
    // Disabled and merged refusals stay refused.
    //
    // Known limit: an identity that is disabled or merged before its profile exists has no row
    // to say so, so it reads empty data until its token expires. It never gains anything beyond
    // that empty answer.
    if (this.inner.refusalBranch?.(headers)?.branch !== "no_bid_profile") return null;
    const principal = await this.identity.getIdentityPrincipal(headers);
    if (!principal) return null;
    return {
      id: principal.id,
      scopes: principal.scopes ?? [],
      ...(principal.identitySessionId ? { identitySessionId: principal.identitySessionId } : {}),
      role: "client",
      staffRoles: [],
    };
  }
}
