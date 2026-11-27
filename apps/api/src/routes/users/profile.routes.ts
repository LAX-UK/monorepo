import type { UpdateAddressInput } from "@auction/persistence/interfaces";
import {
  accountOnboardingBodySchema,
  addressIdParamSchema,
  auctionsSignInDetailsSchema,
  createAddressBodySchema,
  updateAddressBodySchema,
  updateProfileSchema,
} from "@auction/validators";
import { z } from "zod";
import { marketingWebsiteContextFromHono } from "../../lib/marketing-website-context.js";
import { respondUserHttpJson } from "../../lib/user-route-response.js";
import { zValidator } from "../../lib/z-validator.js";
import type { UserHono, UserRouteDeps } from "./_shared.js";

const timeZoneBodySchema = z.object({
  mode: z.enum(["automatic", "fixed"]),
  zone: z.string().max(64).nullable().optional(),
});

const deviceZoneBodySchema = z.object({ zone: z.string().max(64).nullable().optional() });

/** The auction site's values, passed through unchanged; the service checks each one. */
const auctionsSignInRequestSchema = z.object({
  tenantId: z.string().min(1).max(2048),
  redirectUrl: z.string().min(1).max(2048),
  returnUrl: z.string().min(1).max(2048),
});

export function attachUserProfileRoutes(r: UserHono, deps: UserRouteDeps): void {
  const { container, requireAuth, requireAuthAllowSuspended } = deps;

  r.post(
    "/me/onboarding",
    requireAuth,
    zValidator("json", accountOnboardingBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const body = c.req.valid("json");
      const response = await container.userRoutes.accountOnboardingHttp.complete({
        userId,
        marketingContext: marketingWebsiteContextFromHono(c),
        body,
      });
      return respondUserHttpJson(c, response);
    },
  );

  r.patch("/me/profile", requireAuth, zValidator("json", updateProfileSchema), async (c) => {
    const userId = c.get("userId") as string;
    const body = c.req.valid("json");
    const response = await container.userRoutes.profileHttp.updateProfile({ userId, body });
    return respondUserHttpJson(c, response);
  });

  r.post(
    "/me/auctions-sign-in",
    requireAuth,
    zValidator("json", auctionsSignInRequestSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const body = c.req.valid("json");
      const response = await container.userRoutes.auctionsSignInHttp.start({ userId, body });
      // The answer can carry a signed sign-in token: never cache it.
      c.header("Cache-Control", "no-store");
      return respondUserHttpJson(c, response);
    },
  );

  r.put(
    "/me/auctions-sign-in/details",
    requireAuth,
    zValidator("json", auctionsSignInDetailsSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const body = c.req.valid("json");
      const response = await container.userRoutes.auctionsSignInHttp.saveDetails({ userId, body });
      return respondUserHttpJson(c, response);
    },
  );

  r.put("/me/time-zone", requireAuth, zValidator("json", timeZoneBodySchema), async (c) => {
    const userId = c.get("userId") as string;
    const body = c.req.valid("json");
    const response = await container.userRoutes.profileHttp.setTimeZone({ userId, body });
    return respondUserHttpJson(c, response);
  });

  r.post(
    "/me/time-zone/device",
    requireAuth,
    zValidator("json", deviceZoneBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const body = c.req.valid("json");
      const response = await container.userRoutes.profileHttp.reportDeviceZone({ userId, body });
      return respondUserHttpJson(c, response);
    },
  );

  r.get("/me/addresses", requireAuth, async (c) => {
    const userId = c.get("userId") as string;
    const response = await container.userRoutes.profileHttp.listAddresses({ userId });
    return respondUserHttpJson(c, response);
  });

  r.post("/me/addresses", requireAuth, zValidator("json", createAddressBodySchema), async (c) => {
    const userId = c.get("userId") as string;
    const body = c.req.valid("json");
    const response = await container.userRoutes.profileHttp.createAddress({ userId, body });
    return respondUserHttpJson(c, response);
  });

  r.patch(
    "/me/addresses/:id",
    requireAuth,
    zValidator("param", addressIdParamSchema),
    zValidator("json", updateAddressBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const response = await container.userRoutes.profileHttp.updateAddress({
        userId,
        id,
        body: body as UpdateAddressInput,
      });
      return respondUserHttpJson(c, response);
    },
  );

  r.delete(
    "/me/addresses/:id",
    requireAuth,
    zValidator("param", addressIdParamSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { id } = c.req.valid("param");
      const response = await container.userRoutes.profileHttp.deleteAddress({ userId, id });
      return respondUserHttpJson(c, response);
    },
  );

  r.post(
    "/me/addresses/:id/default",
    requireAuth,
    zValidator("param", addressIdParamSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { id } = c.req.valid("param");
      const response = await container.userRoutes.profileHttp.setDefaultAddress({ userId, id });
      return respondUserHttpJson(c, response);
    },
  );

  r.get("/me", requireAuthAllowSuspended, async (c) => {
    const userId = c.get("userId") as string;
    const response = await container.userRoutes.profileHttp.getMe({
      userId,
      staffRoles: c.get("userStaffRoles"),
    });
    return respondUserHttpJson(c, response);
  });
}
