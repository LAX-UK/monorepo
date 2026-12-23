import type {
  AuthRejectionReason,
  AuthenticatedUser,
  IAuthenticator,
} from "../services/interfaces/authenticator.js";
import type { IBidUserContextLoader } from "../services/interfaces/bid-user-context.js";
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
    private readonly bidContext: IBidUserContextLoader,
  ) {}

  diagnoseRejection(headers: Headers): Promise<AuthRejectionReason | null> {
    return this.inner.diagnoseRejection?.(headers) ?? Promise.resolve(null);
  }

  async getSessionUser(headers: Headers): Promise<AuthenticatedUser | null> {
    const user = await this.inner.getSessionUser(headers);
    if (user) return user;
    const principal = await this.identity.getIdentityPrincipal(headers);
    if (!principal) return null;
    // A profile that exists but was refused (disabled, merged) stays refused.
    if (await this.bidContext.loadContext(principal.id)) return null;
    return {
      id: principal.id,
      scopes: principal.scopes ?? [],
      ...(principal.identitySessionId ? { identitySessionId: principal.identitySessionId } : {}),
      role: "client",
      staffRoles: [],
    };
  }
}
