import type { LaxResourceId } from "@auction/identity-contracts";
import type { LaxMoneyEntryV1, LaxPortfolioItemV1 } from "@auction/lax-ecosystem";
import type { SourceResults } from "../domain/portfolio-sources";
import type { StaffSessionRecord } from "./session-store";

/** The signed-in session a read acts for; its id is where exchanged tokens are cached. */
export type SessionHandle = { sessionId: string; record: StaffSessionRecord };

/**
 * The scopes Account may exchange its session for. `lax.portfolio.read` lists works and money;
 * the selling scopes open the person's own seller tools on Shop's API and nothing else; the
 * alert scopes read and switch the person's own alert emails on each product's alert routes.
 */
export type AccountProductScope =
  | "lax.portfolio.read"
  | "lax.selling.read"
  | "lax.selling.write"
  | "lax.alerts.read"
  | "lax.alerts.write";

export type ResourceTokenProvider = {
  /**
   * An access token whose audience is `resource` and whose only scope is `options.scope` (the
   * portfolio read scope when omitted). Throws when none can be issued. With `options.fresh`, the cached token is
   * ignored and a new one is exchanged and cached in its place: a product that rejected the
   * cached one (its signing key was rotated out, or it expired) has to be sent a replacement.
   */
  tokenFor(
    handle: SessionHandle,
    resource: LaxResourceId,
    options?: { scope?: AccountProductScope; fresh?: boolean },
  ): Promise<string>;
};

/**
 * Reads a person's works and money from every product that holds them. Each product answers
 * independently: one that fails or times out is reported as unavailable and never hides the rest.
 */
export type PortfolioGateway = {
  readPortfolio(handle: SessionHandle): Promise<SourceResults<LaxPortfolioItemV1>>;
  readMoney(handle: SessionHandle): Promise<SourceResults<LaxMoneyEntryV1>>;
};
