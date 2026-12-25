import { LaxMoneyResponseV1, LaxPortfolioResponseV1 } from "@auction/lax-ecosystem";
import { Value } from "@sinclair/typebox/value";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import { createUserRouteServices } from "../container/create-user-route-services.js";
import {
  BidContextEnrichedAuthenticator,
  type IIdentityAuthenticator,
} from "../infrastructure/bid-context-enriched-authenticator.js";
import { ProfilelessPortfolioReadAuthenticator } from "../infrastructure/profileless-portfolio-read-authenticator.js";
import type {
  BidUserContext,
  IBidUserContextLoader,
} from "../services/interfaces/bid-user-context.js";
import { NO_FACTS } from "../testing/bid-portfolio-facts.js";
import { createTestUserRouteServicesInput } from "../testing/create-test-user-route-services.js";
import { createUserRoutes } from "./users.js";

const profile = (over: Partial<BidUserContext> = {}): BidUserContext => ({
  role: "client",
  staffRoles: [],
  suspendedAt: null,
  identityDisabledAt: null,
  mergedIntoSubjectId: null,
  ...over,
});

/** The real authenticators over a stubbed identity and profile store, mounted as in production. */
function app(opts: { verified: boolean; context: BidUserContext | null; scopes?: string[] }) {
  const identity: IIdentityAuthenticator = {
    getIdentityPrincipal: vi
      .fn()
      .mockResolvedValue(
        opts.verified ? { id: "user-1", scopes: opts.scopes ?? ["lax.portfolio.read"] } : null,
      ),
  };
  const loader: IBidUserContextLoader = { loadContext: vi.fn().mockResolvedValue(opts.context) };
  const strict = new BidContextEnrichedAuthenticator(identity, loader);
  const portfolioRead = new ProfilelessPortfolioReadAuthenticator(strict, identity);
  const loadForPerson = vi.fn().mockResolvedValue(NO_FACTS);
  const userRoutes = createUserRouteServices(
    createTestUserRouteServicesInput({
      bidPortfolioReader: { loadForPerson },
      lotService: { list: vi.fn(async () => []), getById: vi.fn() } as never,
      paymentBuyerService: {
        listMyPaymentsForBuyerApi: vi.fn(async () => ({ data: [] })),
        listEntityPaymentsForBuyerApi: vi.fn(),
        getBuyerComplianceGateStatus: vi.fn(async () => ({ status: "clear" })),
      } as never,
      mediaUrlResolver: { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      mediaAssetEnricher: { buildGalleryImages: vi.fn(async () => undefined) } as never,
    }),
  );
  const container = {
    env: {},
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    userRoutes,
  } as unknown as Container;
  const hono = new Hono();
  hono.route("/users", createUserRoutes(container, strict, portfolioRead));
  return { hono, loadForPerson, loader };
}

describe.each([
  ["lax-portfolio", LaxPortfolioResponseV1, { items: [] }],
  ["lax-money", LaxMoneyResponseV1, { entries: [] }],
] as const)("GET /users/me/%s for a person with no Bid profile yet", (path, schema, empty) => {
  const get = (hono: Hono) => hono.request(`/users/me/${path}`);

  it("answers 200 with nothing to show when the identity verifies", async () => {
    const { hono, loadForPerson } = app({ verified: true, context: null });
    const res = await get(hono);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(empty);
    expect(Value.Check(schema, body)).toBe(true);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(loadForPerson).toHaveBeenCalledWith("user-1");
  });

  it("still enforces the portfolio scope", async () => {
    const { hono } = app({ verified: true, context: null, scopes: ["shop.read"] });
    expect((await get(hono)).status).toBe(403);
  });

  it.each([
    ["disabled", profile({ identityDisabledAt: new Date("2026-08-01T00:00:00Z") })],
    ["merged", profile({ mergedIntoSubjectId: "canonical-user" })],
  ])("still refuses a %s identity", async (_label, context) => {
    const { hono, loadForPerson } = app({ verified: true, context });
    const res = await get(hono);
    expect(res.status).toBe(401);
    expect(loadForPerson).not.toHaveBeenCalled();
  });

  it("answers 401 session_required for a missing or invalid token", async () => {
    const { hono, loadForPerson } = app({ verified: false, context: null });
    const res = await get(hono);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "session_required" });
    expect(loadForPerson).not.toHaveBeenCalled();
  });

  it("answers as before for a person who has a profile", async () => {
    const { hono } = app({ verified: true, context: profile() });
    const res = await get(hono);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(empty);
  });
});

describe("a refused portfolio read", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [
      "lax-portfolio",
      profile({ identityDisabledAt: new Date("2026-08-01T00:00:00Z") }),
      "identity_disabled",
    ],
    ["lax-money", profile({ mergedIntoSubjectId: "canonical-user" }), "merged"],
  ])("loads the profile once and logs the real reason on /%s", async (path, context, reason) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { hono, loader } = app({ verified: true, context });
    expect((await hono.request(`/users/me/${path}`)).status).toBe(401);
    expect(loader.loadContext).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("auth_rejected", expect.objectContaining({ reason }));
  });

  it("loads the profile once for a person with no profile yet, who is let in", async () => {
    const { hono, loader } = app({ verified: true, context: null });
    expect((await hono.request("/users/me/lax-portfolio")).status).toBe(200);
    expect(loader.loadContext).toHaveBeenCalledTimes(1);
  });
});

describe("other user routes keep the strict authentication", () => {
  it("still answers 401 on /users/me/bids for a person with no Bid profile", async () => {
    const { hono } = app({ verified: true, context: null, scopes: ["bid.read"] });
    expect((await hono.request("/users/me/bids")).status).toBe(401);
  });
});
