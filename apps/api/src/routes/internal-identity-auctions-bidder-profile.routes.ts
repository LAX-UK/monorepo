import { AUCTIONS_BIDDER_PROFILE_SUBROUTE } from "@auction/identity-contracts";
import { Sentry } from "@auction/observability";
import { Hono } from "hono";
import { z } from "zod";
import type { ContainerInternalIdentityAuctionsBidderProfileRoutesSlice } from "../container.js";
import type { Env } from "../env.js";
import { createIdentityMachineAuth } from "../middleware/identity-machine-auth.js";

/**
 * Answers Identity's question "what may LAX Auctions be told about this bidder?". Machine
 * authenticated like the other `/internal/identity` routes (mounted under that prefix in
 * app.ts); the path and the answer's shape come from the shared contract.
 */
/** Identity subject ids are opaque Better Auth ids: short, URL-safe. */
const subjectIdSchema = z
  .string()
  .min(1)
  .max(191)
  .regex(/^[A-Za-z0-9_-]+$/);

export function createInternalIdentityAuctionsBidderProfileRoutes(
  container: ContainerInternalIdentityAuctionsBidderProfileRoutesSlice,
  env: Pick<Env, "IDENTITY_MACHINE_CLIENT_ID" | "IDENTITY_MACHINE_CLIENT_SECRET">,
) {
  const routes = new Hono();
  // Scoped to this group's own path; the /internal/identity prefix is shared (see app.ts).
  routes.use(AUCTIONS_BIDDER_PROFILE_SUBROUTE, createIdentityMachineAuth(env));

  routes.get(AUCTIONS_BIDDER_PROFILE_SUBROUTE, async (c) => {
    c.header("Cache-Control", "no-store");
    const subjectId = subjectIdSchema.safeParse(c.req.param("subjectId"));
    if (!subjectId.success) return c.json({ error: "invalid_subject_id" }, 400);
    try {
      return c.json(await container.auctionsBidderProfile.read(subjectId.data));
    } catch (error) {
      Sentry.captureException(error);
      return c.json({ error: "auctions_bidder_profile_unavailable" }, 503);
    }
  });

  return routes;
}
