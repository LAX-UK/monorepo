import type { TokenReplaceableCode } from "@auction/identity-contracts";
import type { StaffRoles, UserRole } from "@auction/types";

/** ISP: middleware depends only on session resolution, not the full auth stack. */
export type AuthenticatedUser = {
  id: string;
  /** Namespaced resource scopes carried by the verified access token. */
  scopes: readonly string[];
  /** Identity session id carried as OIDC `sid`; used for server-side step-up correlation. */
  identitySessionId?: string;
  role: UserRole;
  /** Staff roles in force for this request; every permission check uses these. */
  staffRoles: StaffRoles;
};

/** Why a request that carried a credential was not authenticated, when that is worth telling. */
export type AuthRejectionReason = TokenReplaceableCode;

/**
 * Why a verified credential was still refused locally, for the server's own log only. A closed set:
 * the person has no Bid profile, their identity is disabled, or it was merged into another.
 */
export type AuthRefusalBranch = "no_bid_profile" | "identity_disabled" | "merged";

export interface IAuthenticator {
  getSessionUser(headers: Headers): Promise<AuthenticatedUser | null>;
  /**
   * Called only after `getSessionUser` returned `null`. Names the rejections a client can fix with
   * a fresh token: the access token was signed by a key the issuer no longer publishes, or it has
   * expired. `null` for every other failure, so those stay indistinguishable from each other.
   */
  diagnoseRejection?(headers: Headers): Promise<AuthRejectionReason | null>;
  /**
   * Called only after `getSessionUser` returned `null`. Which local check refused a credential that
   * verified, or `null` when it did not verify (or the authenticator has no local checks).
   * `hasSessionId` says whether the token carried a `sid`; it is never the id itself.
   */
  refusalBranch?(headers: Headers): { branch: AuthRefusalBranch; hasSessionId: boolean } | null;
}
