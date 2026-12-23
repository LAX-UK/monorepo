import { describe, expect, it, vi } from "vitest";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import type {
  BidUserContext,
  IBidUserContextLoader,
} from "../services/interfaces/bid-user-context.js";
import {
  BidContextEnrichedAuthenticator,
  type IIdentityAuthenticator,
} from "./bid-context-enriched-authenticator.js";
import { ProfilelessPortfolioReadAuthenticator } from "./profileless-portfolio-read-authenticator.js";

const principal = { id: "user_1", scopes: ["lax.portfolio.read"], identitySessionId: "sid_1" };

const profile = (over: Partial<BidUserContext> = {}): BidUserContext => ({
  role: "client",
  staffRoles: [],
  suspendedAt: null,
  identityDisabledAt: null,
  mergedIntoSubjectId: null,
  ...over,
});

function build(opts: { principal: typeof principal | null; context: BidUserContext | null }) {
  const identity: IIdentityAuthenticator = {
    getIdentityPrincipal: vi.fn().mockResolvedValue(opts.principal),
  };
  const bidContext: IBidUserContextLoader = {
    loadContext: vi.fn().mockResolvedValue(opts.context),
  };
  const inner: IAuthenticator = new BidContextEnrichedAuthenticator(identity, bidContext);
  return {
    auth: new ProfilelessPortfolioReadAuthenticator(inner, identity, bidContext),
    bidContext,
  };
}

describe("ProfilelessPortfolioReadAuthenticator", () => {
  it("admits a verified identity with no Bid profile as a client with no staff roles", async () => {
    const { auth } = build({ principal, context: null });
    await expect(auth.getSessionUser(new Headers())).resolves.toEqual({
      id: "user_1",
      scopes: ["lax.portfolio.read"],
      identitySessionId: "sid_1",
      role: "client",
      staffRoles: [],
    });
  });

  it("leaves a normal profile exactly as the wrapped authenticator resolves it", async () => {
    const { auth } = build({
      principal,
      context: profile({ role: "staff", staffRoles: ["sales_manager"] }),
    });
    await expect(auth.getSessionUser(new Headers())).resolves.toMatchObject({
      id: "user_1",
      role: "staff",
      staffRoles: ["sales_manager"],
    });
  });

  it.each([
    ["disabled", profile({ identityDisabledAt: new Date("2026-08-01T00:00:00Z") })],
    ["merged", profile({ mergedIntoSubjectId: "canonical-user" })],
    [
      "disabled and merged",
      profile({
        identityDisabledAt: new Date("2026-08-01T00:00:00Z"),
        mergedIntoSubjectId: "canonical-user",
      }),
    ],
  ])("still refuses a %s identity", async (_label, context) => {
    const { auth } = build({ principal, context });
    await expect(auth.getSessionUser(new Headers())).resolves.toBeNull();
  });

  it("refuses an unverified token without reading any profile", async () => {
    const { auth, bidContext } = build({ principal: null, context: null });
    await expect(auth.getSessionUser(new Headers())).resolves.toBeNull();
    expect(bidContext.loadContext).not.toHaveBeenCalled();
  });
});
