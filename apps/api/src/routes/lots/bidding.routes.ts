import type { UserRole } from "@auction/types";
import {
  createConditionReportRequestBodySchema,
  lotIdParamSchema,
  scheduleAbsenteeBidBodySchema,
  setAutoBidBodySchema,
} from "@auction/validators";
import { respondBiddingRouteOutcome } from "../../lib/bidding-route-response.js";
import { zValidator } from "../../lib/z-validator.js";
import { requireBuyerRole } from "../../middleware/require-buyer-role.js";
import type { LotHono, LotRouteDeps } from "./_shared.js";

export function attachLotBiddingRoutes(r: LotHono, deps: LotRouteDeps): void {
  const {
    container,
    requireAuth,
    bidKycGate,
    biddingKillSwitch,
    bidUserRateLimit,
    requireLegalEntity,
    requireAccountOnboarding,
  } = deps;

  const { autoBidHttp, absenteeBidHttp, conditionReportHttp, lotViewerHttp } = container.bidding;

  /**
   * Where the acting account stands on this lot: registration, position, maximum, the invoice
   * after a win and an agent's room under their limits. Private to the caller, never cached.
   */
  r.get(
    "/:id/me",
    requireAuth,
    requireLegalEntity,
    zValidator("param", lotIdParamSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const legalEntityContext = c.get("legalEntityContext");
      if (!legalEntityContext) return c.json({ error: "missing_legal_entity_context" }, 400);
      const { id } = c.req.valid("param");
      const outcome = await lotViewerHttp.getMine({
        actor: {
          userId,
          legalEntityId: legalEntityContext.legalEntityId,
          memberRole: legalEntityContext.role,
        },
        lotId: id,
      });
      c.header("Cache-Control", "private, no-store");
      return respondBiddingRouteOutcome(c, outcome);
    },
  );

  r.post(
    "/:id/absentee-bids",
    requireAuth,
    requireAccountOnboarding,
    biddingKillSwitch,
    requireBuyerRole,
    bidKycGate,
    requireLegalEntity,
    bidUserRateLimit,
    zValidator("param", lotIdParamSchema),
    zValidator("json", scheduleAbsenteeBidBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const legalEntityContext = c.get("legalEntityContext");
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const outcome = await absenteeBidHttp.scheduleAbsentee({
        userId,
        lotId: id,
        ...(legalEntityContext?.legalEntityId !== undefined
          ? { actingLegalEntityId: legalEntityContext.legalEntityId }
          : {}),
        bodyLegalEntityId: body.buyerLegalEntityId,
        ...(legalEntityContext?.role !== undefined ? { memberRole: legalEntityContext.role } : {}),
        maxAmount: body.maxAmount,
        ...(body.largeBidConfirmation ? { largeBidConfirmation: body.largeBidConfirmation } : {}),
        idempotencyKey: c.req.header("idempotency-key"),
      });
      return respondBiddingRouteOutcome(c, outcome, 201);
    },
  );

  /** Maximums waiting on a lot before it opens, for staff. A bidder never reads another's. */
  r.get(
    "/:id/scheduled-maximums",
    requireAuth,
    zValidator("param", lotIdParamSchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const outcome = await absenteeBidHttp.listScheduledForLot({
        lotId: id,
        viewerRole: (c.get("userRole") ?? "client") as UserRole,
        viewerStaffRoles: c.get("userStaffRoles"),
      });
      c.header("Cache-Control", "private, no-store");
      return respondBiddingRouteOutcome(c, outcome);
    },
  );

  r.get(
    "/:id/condition-report-request",
    requireAuth,
    requireBuyerRole,
    zValidator("param", lotIdParamSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { id } = c.req.valid("param");
      const outcome = await conditionReportHttp.findForBuyerOnLot({ userId, lotId: id });
      return respondBiddingRouteOutcome(c, outcome);
    },
  );

  r.post(
    "/:id/condition-report-requests",
    requireAuth,
    requireAccountOnboarding,
    requireBuyerRole,
    bidKycGate,
    requireLegalEntity,
    zValidator("param", lotIdParamSchema),
    zValidator("json", createConditionReportRequestBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const legalEntityContext = c.get("legalEntityContext");
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const outcome = await conditionReportHttp.createRequest({
        userId,
        lotId: id,
        ...(body.requestNote !== undefined ? { requestNote: body.requestNote } : {}),
        ...(legalEntityContext?.legalEntityId !== undefined
          ? { actingLegalEntityId: legalEntityContext.legalEntityId }
          : {}),
        ...(body.requestingLegalEntityId !== undefined
          ? { requestingLegalEntityId: body.requestingLegalEntityId }
          : {}),
      });
      return respondBiddingRouteOutcome(c, outcome, 201);
    },
  );

  r.get(
    "/:id/auto-bid",
    requireAuth,
    requireBuyerRole,
    zValidator("param", lotIdParamSchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const userId = c.get("userId") as string;
      const outcome = await autoBidHttp.getAutoBid({ lotId: id, placedByUserId: userId });
      return respondBiddingRouteOutcome(c, outcome);
    },
  );

  r.put(
    "/:id/auto-bid",
    requireAuth,
    requireAccountOnboarding,
    biddingKillSwitch,
    requireBuyerRole,
    bidKycGate,
    requireLegalEntity,
    bidUserRateLimit,
    zValidator("param", lotIdParamSchema),
    zValidator("json", setAutoBidBodySchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const userId = c.get("userId") as string;
      const legalEntityContext = c.get("legalEntityContext");
      const body = c.req.valid("json");
      const idem = c.req.header("idempotency-key") ?? c.req.header("Idempotency-Key");
      const outcome = await autoBidHttp.setAutoBid({
        lotId: id,
        placedByUserId: userId,
        ...(legalEntityContext?.legalEntityId !== undefined
          ? { actingLegalEntityId: legalEntityContext.legalEntityId }
          : {}),
        maxAutoBidAmount: body.maxAutoBidAmount,
        autoBidStepAmount: body.autoBidStepAmount,
        ...(body.largeBidConfirmation ? { largeBidConfirmation: body.largeBidConfirmation } : {}),
        ...(idem ? { idempotencyKey: idem } : {}),
      });
      return respondBiddingRouteOutcome(c, outcome, 200);
    },
  );

  r.delete(
    "/:id/auto-bid",
    requireAuth,
    requireAccountOnboarding,
    biddingKillSwitch,
    requireBuyerRole,
    bidKycGate,
    bidUserRateLimit,
    zValidator("param", lotIdParamSchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const userId = c.get("userId") as string;
      const outcome = await autoBidHttp.clearAutoBid({ lotId: id, placedByUserId: userId });
      return respondBiddingRouteOutcome(c, outcome);
    },
  );
}
