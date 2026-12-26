import type { CreateLotInput, UserRole } from "@auction/types";
import {
  bulkLotsBodySchema,
  cancelLotBodySchema,
  createLotSchema,
  deleteLotBodySchema,
  lotIdParamSchema,
  updateLotMarketingDetailsSchema,
  updateLotSchema,
} from "@auction/validators";
import { respondCatalogRouteOutcome } from "../../lib/catalog-route-response.js";
import { serviceErrorJsonBody } from "../../lib/forbidden-response.js";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import { stepUpWhenBody } from "../../middleware/require-recent-staff-auth.js";
import type { LotHono, LotRouteDeps } from "./_shared.js";

export function attachLotLifecycleRoutes(r: LotHono, deps: LotRouteDeps): void {
  const { container, requireAuth, requireStaffStepUp } = deps;
  const http = () => container.catalogRoutes.lotLifecycleHttp;

  // Publishing is routine; withdrawing and deleting lots ask for a recent sign-in like the
  // single-lot routes do.
  const stepUpForBulkOp = stepUpWhenBody(
    requireStaffStepUp,
    ({ op }) => op === "cancel" || op === "soft_delete",
  );

  r.post(
    "/bulk",
    requireAuth,
    stepUpForBulkOp,
    zValidator("json", bulkLotsBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const role = (c.get("userRole") ?? "client") as UserRole;
      const body = c.req.valid("json");
      const { ids, op, reason } = body;
      const bulkInput = {
        userId,
        role,
        ids,
        op,
        staffRoles: c.get("userStaffRoles"),
        ...(reason !== undefined ? { reason } : {}),
        ...("confirmationPhrase" in body && body.confirmationPhrase !== undefined
          ? { confirmationPhrase: body.confirmationPhrase }
          : {}),
      };
      return respondCatalogRouteOutcome(c, await http().bulkLots(bulkInput));
    },
  );

  r.post("/:id/publish", requireAuth, zValidator("param", lotIdParamSchema), async (c) => {
    const userId = c.get("userId") as string;
    const role = (c.get("userRole") ?? "client") as UserRole;
    const { id } = c.req.valid("param");
    return respondCatalogRouteOutcome(
      c,
      await http().publish({ userId, role, lotId: id, staffRoles: c.get("userStaffRoles") }),
    );
  });

  r.post("/:id/withdraw-request", requireAuth, zValidator("param", lotIdParamSchema), async (c) => {
    const sellerUserId = c.get("userId") as string;
    const { id } = c.req.valid("param");
    const outcome = await http().requestWithdrawal({ sellerUserId, lotId: id });
    if (outcome.kind === "ok") {
      return c.json({ data: outcome.data }, outcome.data.alreadyPending ? 200 : 201);
    }
    return respondCatalogRouteOutcome(c, outcome);
  });

  r.post(
    "/:id/cancel",
    requireAuth,
    requireStaffStepUp,
    zValidator("param", lotIdParamSchema),
    zValidator("json", cancelLotBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const role = (c.get("userRole") ?? "client") as UserRole;
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      return respondCatalogRouteOutcome(
        c,
        await http().cancel({
          userId,
          role,
          lotId: id,
          staffRoles: c.get("userStaffRoles"),
          note: body.reason,
        }),
      );
    },
  );

  r.post(
    "/:id/delete",
    requireAuth,
    requireStaffStepUp,
    zValidator("param", lotIdParamSchema),
    zValidator("json", deleteLotBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const role = (c.get("userRole") ?? "client") as UserRole;
      const staffRoles = c.get("userStaffRoles");
      const { id } = c.req.valid("param");
      const { confirmationPhrase } = c.req.valid("json");
      const outcome = await http().softDelete({
        userId,
        role,
        lotId: id,
        confirmationPhrase,
        staffRoles,
      });
      if (outcome.kind === "no_content") return c.body(null, 204);
      return c.json(
        serviceErrorJsonBody(outcome.error),
        asHttpStatus("status" in outcome.error ? (outcome.error.status as number) : 500),
      );
    },
  );

  r.patch(
    "/:id",
    requireAuth,
    zValidator("param", lotIdParamSchema),
    zValidator("json", updateLotSchema),
    async (c) => {
      const role = (c.get("userRole") ?? "client") as UserRole;
      const userId = c.get("userId") as string;
      const { id } = c.req.valid("param");
      // The form's token is not a lot field: it is split off before the edit is read as one.
      const { expectedUpdatedAt, ...body } = c.req.valid("json") as Partial<CreateLotInput> & {
        expectedUpdatedAt?: string | undefined;
      };
      return respondCatalogRouteOutcome(
        c,
        await http().update({
          userId,
          role,
          lotId: id,
          body,
          staffRoles: c.get("userStaffRoles"),
          ...(expectedUpdatedAt ? { expectedUpdatedAt: new Date(expectedUpdatedAt) } : {}),
        }),
      );
    },
  );

  r.put(
    "/:id/marketing-details",
    requireAuth,
    zValidator("param", lotIdParamSchema),
    zValidator("json", updateLotMarketingDetailsSchema),
    async (c) => {
      const role = (c.get("userRole") ?? "client") as UserRole;
      const userId = c.get("userId") as string;
      const { id } = c.req.valid("param");
      // The form's token is not a marketing field: it is split off before the patch is read.
      const { expectedUpdatedAt, ...body } = c.req.valid("json");
      return respondCatalogRouteOutcome(
        c,
        await http().updateMarketingDetails({
          userId,
          role,
          lotId: id,
          body,
          staffRoles: c.get("userStaffRoles"),
          ...(expectedUpdatedAt ? { expectedUpdatedAt: new Date(expectedUpdatedAt) } : {}),
        }),
      );
    },
  );

  r.post("/", requireAuth, zValidator("json", createLotSchema), async (c) => {
    const role = (c.get("userRole") ?? "client") as UserRole;
    const userId = c.get("userId") as string;
    const body = c.req.valid("json") as CreateLotInput;
    return respondCatalogRouteOutcome(
      c,
      await http().create({ userId, role, body, staffRoles: c.get("userStaffRoles") }),
      201,
    );
  });
}
