import type {
  AuthRefusalBranch,
  AuthRejectionReason,
  AuthenticatedUser,
  IAuthenticator,
} from "../services/interfaces/authenticator.js";
import type { IBidUserContextLoader } from "../services/interfaces/bid-user-context.js";

/** Resolves Identity subject only (cookie/JWT) without product authorization. */
export interface IIdentityAuthenticator {
  getIdentityPrincipal(
    headers: Headers,
  ): Promise<{ id: string; identitySessionId?: string; scopes: readonly string[] } | null>;
  diagnoseRejection?(headers: Headers): Promise<AuthRejectionReason | null>;
}

export class IdentityPrincipalAuthenticator implements IIdentityAuthenticator {
  constructor(private readonly inner: IAuthenticator) {}

  async diagnoseRejection(headers: Headers): Promise<AuthRejectionReason | null> {
    return (await this.inner.diagnoseRejection?.(headers)) ?? null;
  }

  async getIdentityPrincipal(
    headers: Headers,
  ): Promise<{ id: string; identitySessionId?: string; scopes: readonly string[] } | null> {
    const session = await this.inner.getSessionUser(headers);
    if (!session?.id) return null;
    return {
      id: session.id,
      scopes: session.scopes ?? [],
      ...(session.identitySessionId ? { identitySessionId: session.identitySessionId } : {}),
    };
  }
}

/**
 * D13: authenticate centrally, authorize locally — loads Bid role/staff from
 * `bid_user_profile` (dual-read during migration).
 */
export class BidContextEnrichedAuthenticator implements IAuthenticator {
  constructor(
    private readonly identity: IIdentityAuthenticator,
    private readonly bidContext: IBidUserContextLoader,
  ) {}

  async diagnoseRejection(headers: Headers): Promise<AuthRejectionReason | null> {
    return (await this.identity.diagnoseRejection?.(headers)) ?? null;
  }

  /**
   * Why this request was refused, keyed by its own `Headers`. The auth log reads the
   * reason, and the profileless portfolio read uses it to decide access. A reason is
   * recorded only after the token was verified, so an unverified request never has one.
   */
  private readonly refusals = new WeakMap<
    Headers,
    { branch: AuthRefusalBranch; hasSessionId: boolean }
  >();

  refusalBranch(headers: Headers): { branch: AuthRefusalBranch; hasSessionId: boolean } | null {
    return this.refusals.get(headers) ?? null;
  }

  /**
   * One request reaches this several times (the auth gate, the pending-deletion guard), so the
   * answer is remembered against that request's own `Headers` object. It is dropped with the
   * request: nothing is shared between requests, and a failed lookup is not remembered.
   */
  private readonly perRequest = new WeakMap<Headers, Promise<AuthenticatedUser | null>>();

  getSessionUser(headers: Headers): Promise<AuthenticatedUser | null> {
    const known = this.perRequest.get(headers);
    if (known) return known;
    const lookup = this.resolveSessionUser(headers);
    this.perRequest.set(headers, lookup);
    lookup.catch(() => this.perRequest.delete(headers));
    return lookup;
  }

  private async resolveSessionUser(headers: Headers): Promise<AuthenticatedUser | null> {
    const principal = await this.identity.getIdentityPrincipal(headers);
    if (!principal) return null;
    const context = await this.bidContext.loadContext(principal.id);
    const refuse = (branch: AuthRefusalBranch) => {
      this.refusals.set(headers, { branch, hasSessionId: Boolean(principal.identitySessionId) });
      return null;
    };
    if (!context) return refuse("no_bid_profile");
    if (context.identityDisabledAt) return refuse("identity_disabled");
    if (context.mergedIntoSubjectId) return refuse("merged");
    return {
      id: principal.id,
      scopes: principal.scopes ?? [],
      ...(principal.identitySessionId ? { identitySessionId: principal.identitySessionId } : {}),
      role: context.role,
      staffRoles: context.staffRoles,
    };
  }
}
