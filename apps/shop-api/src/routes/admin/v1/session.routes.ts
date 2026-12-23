import { ShopApiErrorBodySchema } from "@auction/shop-contracts";
import { Type } from "@sinclair/typebox";
import type { FastifyInstance } from "fastify";
import { getStaffSessionView } from "../../../application/admin/get-staff-session.js";
import type { ShopFeatureFlagsReader } from "../../../application/ports/shop-feature-flags.js";
import { requireShopStaffAuth } from "../../../plugins/shop-admin-auth.js";

const StaffSessionSchema = Type.Object({
  subject: Type.String(),
  role: Type.String(),
  roles: Type.Array(Type.String()),
  capabilities: Type.Array(Type.String()),
  features: Type.Object({
    payouts: Type.Boolean(),
    thirdPartySales: Type.Boolean(),
    originalSales: Type.Boolean(),
    merchandise: Type.Boolean(),
    /** Optional so an admin reading an older shop-api treats it as off. */
    gallerySales: Type.Optional(Type.Boolean()),
  }),
});

export async function registerAdminSessionRoutes(
  app: FastifyInstance,
  deps: { featureFlags: ShopFeatureFlagsReader },
): Promise<void> {
  app.get(
    "/session",
    {
      schema: {
        tags: ["shop-admin"],
        response: {
          200: StaffSessionSchema,
          403: ShopApiErrorBodySchema,
        },
      },
    },
    async (request) => {
      const auth = requireShopStaffAuth(request);
      return getStaffSessionView({
        subject: auth.subject,
        roles: auth.roles,
        capabilities: auth.capabilities,
        featureFlags: deps.featureFlags,
      });
    },
  );
}
