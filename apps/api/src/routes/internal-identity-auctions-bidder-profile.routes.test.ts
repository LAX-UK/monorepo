import {
  auctionsBidderProfilePath,
  auctionsBidderProfileSchema,
} from "@auction/identity-contracts";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createInternalIdentityAuctionsBidderProfileRoutes } from "./internal-identity-auctions-bidder-profile.routes.js";

vi.mock("@auction/observability", () => ({ Sentry: { captureException: vi.fn() } }));

const credentials = {
  IDENTITY_MACHINE_CLIENT_ID: "auth-service",
  IDENTITY_MACHINE_CLIENT_SECRET: "identity-machine-secret-at-least-32-characters",
};
const SUBJECT = "11111111-1111-4111-8111-111111111111";
const READY = {
  status: "ready",
  givenName: "Jane",
  familyName: "Smith",
  phoneNumber: "+447400123456",
  phoneNumberVerified: true,
  countryCode: "GB",
} as const;

function createApp(read = vi.fn().mockResolvedValue(READY)) {
  const app = new Hono().route(
    "/internal/identity",
    createInternalIdentityAuctionsBidderProfileRoutes(
      { auctionsBidderProfile: { read } },
      credentials,
    ),
  );
  return { app, read };
}

const authHeaders = {
  "x-identity-client-id": credentials.IDENTITY_MACHINE_CLIENT_ID,
  "x-identity-client-secret": credentials.IDENTITY_MACHINE_CLIENT_SECRET,
};

describe("internal Identity auctions bidder-profile route (Bid)", () => {
  it("answers at the contract's path, in the contract's shape, never cached", async () => {
    const { app, read } = createApp();
    const res = await app.request(auctionsBidderProfilePath(SUBJECT), { headers: authHeaders });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(auctionsBidderProfileSchema.parse(await res.json())).toEqual(READY);
    expect(read).toHaveBeenCalledWith(SUBJECT);
  });

  it("refuses callers without the machine credentials", async () => {
    const { app, read } = createApp();
    const res = await app.request(auctionsBidderProfilePath(SUBJECT), {
      headers: { "x-identity-client-id": "auth-service", "x-identity-client-secret": "wrong" },
    });
    expect(res.status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });

  it.each(["has space", "a".repeat(200), "semi;colon"])(
    "refuses a malformed subject id %j without reading",
    async (subjectId) => {
      const { app, read } = createApp();
      const res = await app.request(auctionsBidderProfilePath(subjectId), { headers: authHeaders });
      expect(res.status).toBe(400);
      expect(read).not.toHaveBeenCalled();
    },
  );

  it("answers 503 when the profile can't be read", async () => {
    const { app } = createApp(vi.fn().mockRejectedValue(new Error("db down")));
    const res = await app.request(auctionsBidderProfilePath(SUBJECT), { headers: authHeaders });
    expect(res.status).toBe(503);
  });
});
