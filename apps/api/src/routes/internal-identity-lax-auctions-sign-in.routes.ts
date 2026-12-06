import {
  LAX_AUCTIONS_SIGN_IN_ACCEPTED_STATUS,
  LAX_AUCTIONS_SIGN_IN_BODY_MAX_BYTES,
  LAX_AUCTIONS_SIGN_IN_SUBROUTE,
  laxAuctionsSignInRequestSchema,
} from "@auction/identity-contracts";
import { Sentry } from "@auction/observability";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import type { ContainerInternalIdentityLaxAuctionsSignInRoutesSlice } from "../container.js";
import type { Env } from "../env.js";
import { createIdentityMachineAuth } from "../middleware/identity-machine-auth.js";

/**
 * Identity reports that it issued a LAX Auctions token. Machine authenticated like the other
 * `/internal/identity` routes (mounted under that prefix in app.ts); the path and the body come
 * from the shared contract. A well-formed call is always answered `204`, recorded or not.
 */
export function createInternalIdentityLaxAuctionsSignInRoutes(
  container: ContainerInternalIdentityLaxAuctionsSignInRoutesSlice,
  env: Pick<Env, "IDENTITY_MACHINE_CLIENT_ID" | "IDENTITY_MACHINE_CLIENT_SECRET">,
) {
  const routes = new Hono();
  // Scoped to this group's own path; the /internal/identity prefix is shared (see app.ts).
  const noStore = createMiddleware(async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  routes.use(LAX_AUCTIONS_SIGN_IN_SUBROUTE, noStore, createIdentityMachineAuth(env));

  routes.post(
    LAX_AUCTIONS_SIGN_IN_SUBROUTE,
    bodyLimit({
      maxSize: LAX_AUCTIONS_SIGN_IN_BODY_MAX_BYTES,
      onError: (c) => c.json({ error: "payload_too_large" }, 413),
    }),
    async (c) => {
      const body = laxAuctionsSignInRequestSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "invalid_request" }, 400);
      try {
        await container.laxAuctionsSignIn.recordSignIn(body.data.subjectId);
        return c.body(null, LAX_AUCTIONS_SIGN_IN_ACCEPTED_STATUS);
      } catch (error) {
        Sentry.captureException(error);
        return c.json({ error: "lax_auctions_sign_in_unavailable" }, 503);
      }
    },
  );

  return routes;
}
