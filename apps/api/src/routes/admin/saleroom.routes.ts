import { NO_STAFF_ROLES, type UserRole } from "@auction/types";
import {
  adminPaddleChangeBodySchema,
  adminPaddlePlaceBidBodySchema,
  adminPaddleRegistrationParamsSchema,
  adminSalePaddleRosterParamsSchema,
  adminSaleReadinessQuerySchema,
  adminSaleroomCheckInBodySchema,
  adminSaleroomCheckInCandidatesQuerySchema,
  adminSaleroomSaleIdParamSchema,
  adminTelephonePlaceBidBodySchema,
  staffBidIdempotencyHeaderSchema,
} from "@auction/validators";
import { createMiddleware } from "hono/factory";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import { requireSaleroomOperate, requireSalesAccess } from "../../middleware/require-capability.js";
import { markStepUpGuard } from "../../middleware/require-recent-staff-auth.js";
import { saleReadinessForViewer } from "../../services/admin/admin-sale-readiness.service.js";
import { clerkBidErrorBody } from "../../services/admin/clerk-bid-error-body.js";
import type { AdminOperationsSaleroomRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { AdminHono, AdminStaffMutationGuards } from "./_shared.js";

/**
 * A check-in that sets a bid limit needs a recent sign-in, like the bid-limit screen does. A
 * check-in without a limit does not, so the desk keeps checking guests in on a long session.
 */
function stepUpWhenSettingBidLimit(requireStepUp: AdminStaffMutationGuards["requireStepUp"]) {
  return markStepUpGuard(
    createMiddleware(async (c, next) => {
      let setsLimit = false;
      try {
        const body = (await c.req.raw.clone().json()) as { bidLimit?: unknown } | null;
        setsLimit = body?.bidLimit !== undefined && body.bidLimit !== null;
      } catch {
        // Not JSON: validation answers it, and nothing is written.
      }
      if (!setsLimit) return next();
      return requireStepUp(c, next);
    }),
  );
}

export function attachAdminSaleroomRoutes(
  platform: AdminHono,
  container: AdminOperationsSaleroomRoutesContainer,
  guards: Pick<AdminStaffMutationGuards, "requireStepUp">,
): void {
  platform.get(
    "/sales/readiness",
    requireSaleroomOperate,
    zValidator("query", adminSaleReadinessQuerySchema),
    async (c) => {
      const { limit } = c.req.valid("query");
      const rows = await container.admin.saleReadiness.listReadiness(limit);
      const role = (c.get("userRole") ?? "client") as UserRole;
      const items = saleReadinessForViewer(rows, role, c.get("userStaffRoles") ?? NO_STAFF_ROLES);
      return c.json({ data: { items } });
    },
  );

  platform.get(
    "/sales/:saleId/expected-guests",
    requireSaleroomOperate,
    zValidator("param", z.object({ saleId: z.string().uuid() })),
    async (c) => {
      const { saleId } = c.req.valid("param");
      const data = await container.admin.saleroomCheckIn.listExpectedGuests(saleId);
      return c.json({ data });
    },
  );

  platform.get(
    "/sales/:saleId/registrations/check-in-candidates",
    requireSaleroomOperate,
    // The web check-in panel calls this from the browser through the BFF; it used to go through a
    // server action that also required sales access, so the API holds both checks.
    requireSalesAccess,
    zValidator("param", z.object({ saleId: z.string().uuid() })),
    zValidator("query", adminSaleroomCheckInCandidatesQuerySchema),
    async (c) => {
      const { saleId } = c.req.valid("param");
      const { q } = c.req.valid("query");
      const items = await container.admin.saleroomCheckIn.searchCandidates({ saleId, q });
      return c.json({ data: { items } });
    },
  );

  platform.post(
    "/sales/:saleId/registrations/check-in",
    requireSaleroomOperate,
    requireSalesAccess,
    stepUpWhenSettingBidLimit(guards.requireStepUp),
    zValidator("param", z.object({ saleId: z.string().uuid() })),
    zValidator("json", adminSaleroomCheckInBodySchema),
    async (c) => {
      const { saleId } = c.req.valid("param");
      const body = c.req.valid("json");
      const clerkUserId = c.get("userId") as string;
      const result = await container.admin.saleroomCheckIn.checkInBidder({
        saleId,
        userId: body.userId,
        buyerLegalEntityId: body.buyerLegalEntityId,
        decidedByUserId: clerkUserId,
        assignPaddle: body.assignPaddle,
        ...(body.bidLimit != null ? { bidLimit: body.bidLimit } : {}),
        ...(body.paddleNumber != null ? { paddleNumber: body.paddleNumber } : {}),
        ...(body.laxNotes != null ? { laxNotes: body.laxNotes } : {}),
      });
      return result.match(
        (data) =>
          c.json({
            data: {
              registrationId: data.registrationId,
              paddleNumber: data.paddleNumber,
              checkedInAt: data.checkedInAt.toISOString(),
              ...(data.bidLimit != null ? { bidLimit: data.bidLimit } : {}),
            },
          }),
        (e) =>
          c.json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, asHttpStatus(e.status)),
      );
    },
  );

  platform.post(
    "/saleroom/telephone-bids",
    requireSaleroomOperate,
    zValidator("header", staffBidIdempotencyHeaderSchema),
    zValidator("json", adminTelephonePlaceBidBodySchema),
    async (c) => {
      const body = c.req.valid("json");
      const clerkUserId = c.get("userId") as string;
      const idempotencyKey =
        body.idempotencyKey ??
        c.req.valid("header")["idempotency-key"] ??
        (body.telephoneBookingId
          ? `telephone-booking:${body.lotId}:${body.telephoneBookingId}:${body.amount}`
          : `telephone-clerk:${body.lotId}:${clerkUserId}:${body.buyerUserId}:${body.amount}`);
      const out = await container.admin.liveBidding.placeTelephoneBid({
        lotId: body.lotId,
        buyerUserId: body.buyerUserId,
        buyerLegalEntityId: body.buyerLegalEntityId,
        amount: body.amount,
        clerkUserId,
        ...(body.maxAutoBidAmount !== undefined ? { maxAutoBidAmount: body.maxAutoBidAmount } : {}),
        ...(body.telephoneBookingId != null ? { telephoneBookingId: body.telephoneBookingId } : {}),
        ...(body.largeBidConfirmation ? { largeBidConfirmation: body.largeBidConfirmation } : {}),
        idempotencyKey,
      });
      if (out.type === "replay") {
        return c.json(out.body, 201);
      }
      if (out.type === "err") {
        return c.json(clerkBidErrorBody(out.error), asHttpStatus(out.error.status));
      }
      return c.json(out.body, 201);
    },
  );

  platform.post(
    "/saleroom/paddle-bids",
    requireSaleroomOperate,
    zValidator("header", staffBidIdempotencyHeaderSchema),
    zValidator("json", adminPaddlePlaceBidBodySchema),
    async (c) => {
      const body = c.req.valid("json");
      const clerkUserId = c.get("userId") as string;
      const idempotencyKey =
        body.idempotencyKey ??
        c.req.valid("header")["idempotency-key"] ??
        `paddle:${body.saleId}:${body.paddleNumber}:${body.lotId}:${body.amount}`;
      const out = await container.admin.liveBidding.placeClerkPaddleBid({
        saleId: body.saleId,
        lotId: body.lotId,
        paddleNumber: body.paddleNumber,
        amount: body.amount,
        clerkUserId,
        ...(body.maxAutoBidAmount !== undefined ? { maxAutoBidAmount: body.maxAutoBidAmount } : {}),
        ...(body.largeBidConfirmation ? { largeBidConfirmation: body.largeBidConfirmation } : {}),
        idempotencyKey,
      });
      return c.json(out.body, out.httpStatus as ContentfulStatusCode);
    },
  );

  platform.post(
    "/sales/:saleId/registrations/:registrationId/paddle",
    requireSaleroomOperate,
    zValidator("param", adminPaddleRegistrationParamsSchema),
    zValidator("json", adminPaddleChangeBodySchema),
    async (c) => {
      const { saleId, registrationId } = c.req.valid("param");
      const body = c.req.valid("json");
      const clerkUserId = c.get("userId") as string;
      const result = await container.admin.liveBidding.changePaddle({
        saleId,
        registrationId,
        clerkUserId,
        ...(body.paddleNumber != null ? { paddleNumber: body.paddleNumber } : {}),
      });
      return result.match(
        (data) => c.json({ data }),
        (e) =>
          c.json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, asHttpStatus(e.status)),
      );
    },
  );

  platform.delete(
    "/sales/:saleId/registrations/:registrationId/check-in",
    requireSaleroomOperate,
    zValidator("param", adminPaddleRegistrationParamsSchema),
    async (c) => {
      const { saleId, registrationId } = c.req.valid("param");
      const clerkUserId = c.get("userId") as string;
      const result = await container.admin.liveBidding.undoCheckIn({
        saleId,
        registrationId,
        clerkUserId,
      });
      return result.match(
        () => c.json({ ok: true }),
        (e) =>
          c.json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, asHttpStatus(e.status)),
      );
    },
  );

  platform.get(
    "/sales/:saleId/paddles",
    requireSaleroomOperate,
    zValidator("param", adminSalePaddleRosterParamsSchema),
    async (c) => {
      const { saleId } = c.req.valid("param");
      const roster = await container.admin.liveBidding.listSaleRoster(saleId);
      return c.json({ data: { items: roster } });
    },
  );

  platform.get(
    "/saleroom/operations-radar",
    requireSaleroomOperate,
    zValidator(
      "query",
      z.object({
        limit: z.coerce.number().int().min(1).max(12).optional(),
      }),
    ),
    async (c) => {
      const { limit } = c.req.valid("query");
      const data = await container.admin.saleroom.listOperationsRadar(limit);
      return c.json({ data: { items: data } });
    },
  );

  platform.get(
    "/sales/:saleId/operations-snapshot",
    requireSaleroomOperate,
    zValidator("param", adminSaleroomSaleIdParamSchema),
    async (c) => {
      const { saleId } = c.req.valid("param");
      const data = await container.admin.saleroom.getOperationsSnapshot(saleId);
      if (!data) return c.json({ error: "Sale not found or not a saleroom sale" }, 404);
      return c.json({ data });
    },
  );
}
