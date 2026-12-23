import {
  AdminRegisterParamsSchema,
  type AdminRestrictedMaterialClearanceBody,
  AdminRestrictedMaterialClearanceBodySchema,
  AdminRestrictedMaterialClearanceResultSchema,
  SHOP_API_ERROR_CODES,
  ShopApiErrorBodySchema,
} from "@auction/shop-contracts";
import type { FastifyInstance } from "fastify";
import type { RestrictedMaterialClearanceService } from "../../../application/artwork-register/restricted-material-clearance.service.js";
import { ShopApiError, notFound } from "../../../errors/shop-api-error.js";
import {
  requireRecentAuthentication,
  requireShopAdminSubject,
  requireShopStaffCapability,
} from "../../../plugins/shop-admin-auth.js";

/**
 * Clearing a Bid item's restricted material (zoho-catalogue-master 9.7, PR 5): Administrators only
 * (`artwork_register.clear_restricted_material`), with a reason and a recent sign-in, as Reopen.
 */
export async function registerAdminRestrictedMaterialRoutes(
  app: FastifyInstance,
  service: RestrictedMaterialClearanceService,
  deps: { stepUpMaxAuthAgeSeconds: number },
) {
  app.post(
    "/artwork-register/:registerId/restricted-material-clearance",
    {
      schema: {
        tags: ["shop-admin"],
        params: AdminRegisterParamsSchema,
        body: AdminRestrictedMaterialClearanceBodySchema,
        response: {
          200: AdminRestrictedMaterialClearanceResultSchema,
          400: ShopApiErrorBodySchema,
          403: ShopApiErrorBodySchema,
          404: ShopApiErrorBodySchema,
          409: ShopApiErrorBodySchema,
        },
      },
    },
    async (request) => {
      requireShopStaffCapability(request, "artwork_register.clear_restricted_material");
      requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
      const { registerId } = request.params as { registerId: string };
      const body = request.body as AdminRestrictedMaterialClearanceBody;
      if (body.reason.trim() === "") {
        throw new ShopApiError(SHOP_API_ERROR_CODES.VALIDATION, "Say why it can be offered.", 400);
      }
      const outcome = await service.clear({
        registerId,
        material: body.material,
        reason: body.reason,
        actorSubjectId: requireShopAdminSubject(request),
      });
      switch (outcome.kind) {
        case "cleared":
          return outcome.result;
        case "not_found":
          throw notFound("Artwork");
        case "refused":
          throw new ShopApiError(SHOP_API_ERROR_CODES.CONFLICT, outcome.message, 409);
      }
    },
  );
}
