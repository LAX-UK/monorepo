import { NO_STAFF_ROLES, type StaffRoles } from "@auction/types";
import {
  adminManualReversePayoutSchema,
  createPayoutAdjustmentSchema,
  listPayoutsQuerySchema,
  payoutActionReasonSchema,
  resolveBlockedPayoutSchema,
  runSettlementSchema,
} from "@auction/validators";
import { Hono } from "hono";
import { z } from "zod";
import type { ContainerPayoutRoutesSlice } from "../container.js";
import { respondFinanceRouteOutcome } from "../lib/finance-route-response.js";
import { mapPayoutStatementOutcomeToHttp } from "../lib/payout-statement-http.js";
import { zValidator } from "../lib/z-validator.js";
import { createAdminIdempotency } from "../middleware/admin-idempotency.js";
import { createRequireAuth } from "../middleware/require-auth.js";
import {
  requirePayoutProcess,
  requirePayoutRead,
  requirePayoutReverse,
} from "../middleware/require-capability.js";
import { requireEntityCapability } from "../middleware/require-entity-capability.js";
import type { LegalEntityContext } from "../middleware/require-legal-entity-context.js";
import { createRequireRecentStaffAuth } from "../middleware/require-recent-staff-auth.js";
import type { AdminFinancePayoutRoutesContainer } from "../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import {
  PayoutNotFoundError,
  PayoutPermissionError,
  PayoutStatusTransitionError,
} from "../services/interfaces/payout.js";
const SETTLEMENT_LOCK_TTL_SECONDS = 120;
const payoutIdParam = z.object({ payoutId: z.string().uuid() });
const settlementPreviewQuery = z.object({ legalEntityId: z.string().uuid() });
const markPaidBodySchema = z.object({
  stripeTransferId: z.string().min(3).max(200),
  reason: payoutActionReasonSchema,
});

const lineIdParam = z.object({ lineId: z.string().uuid() });
const moveLineParams = z.object({ payoutId: z.string().uuid(), lineId: z.string().uuid() });
const moveLineBodySchema = z.object({ reason: payoutActionReasonSchema });

/** The HTTP answer for a refused move: what the refusal says, with a status that tells it apart. */
function moveRefusalStatus(code: string): 404 | 409 | 422 {
  if (code === "not_found") return 404;
  if (code === "reason_required" || code === "not_a_lot_sale") return 422;
  return 409;
}

const retryTransferBodySchema = z.object({
  confirmed: z.literal(true),
  reason: payoutActionReasonSchema,
});

/** Send now is bound to the net the person confirmed; the note is optional. */
const sendNowBodySchema = z.object({
  expectedNetAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  note: z.string().trim().max(500).optional(),
});

function handleError(err: unknown) {
  if (err instanceof PayoutNotFoundError) return { status: 404 as const, code: err.code };
  if (err instanceof PayoutPermissionError) return { status: 403 as const, code: err.code };
  if (err instanceof PayoutStatusTransitionError) return { status: 409 as const, code: err.code };
  return null;
}

/** Seller-side routes scoped to the acting legal entity. All require both
 * authentication and a valid `X-Legal-Entity-Id` header.
 */
export function createPayoutRoutes(
  container: ContainerPayoutRoutesSlice,
  authenticator: IAuthenticator,
) {
  const requireAuth = createRequireAuth(authenticator, {
    isSuspended: (id) => container.userSuspensionChecker.isSuspended(id),
  });
  const requireContext = container.requireLegalEntityContext;
  const requirePayoutsRead = requireEntityCapability("entity.payouts.read");
  const sellerPayoutHttp = container.finance.sellerPayoutHttp;
  const r = new Hono<{
    Variables: {
      userId?: string;
      userRole?: string;
      legalEntityContext?: LegalEntityContext;
    };
  }>();

  /** GET /payouts — list payouts for the acting entity (`entity.payouts.read`). */
  r.get(
    "/",
    requireAuth,
    requireContext,
    requirePayoutsRead,
    zValidator("query", listPayoutsQuerySchema),
    async (c) => {
      const ctx = c.get("legalEntityContext") as LegalEntityContext;
      const q = c.req.valid("query");
      const outcome = await sellerPayoutHttp.listForLegalEntity(ctx.legalEntityId, {
        ...(q.status !== undefined ? { status: q.status } : {}),
        limit: q.limit,
        offset: q.offset,
      });
      return respondFinanceRouteOutcome(c, outcome);
    },
  );

  /** GET /payouts/preview-next — pending payments not yet on a payout. */
  r.get("/preview-next", requireAuth, requireContext, requirePayoutsRead, async (c) => {
    const ctx = c.get("legalEntityContext") as LegalEntityContext;
    const outcome = await sellerPayoutHttp.previewPending(ctx.legalEntityId);
    return respondFinanceRouteOutcome(c, outcome);
  });

  /** GET /payouts/:payoutId — full payout + lines (entity-scoped). */
  r.get(
    "/:payoutId",
    requireAuth,
    requireContext,
    requirePayoutsRead,
    zValidator("param", payoutIdParam),
    async (c) => {
      const ctx = c.get("legalEntityContext") as LegalEntityContext;
      const { payoutId } = c.req.valid("param");
      const outcome = await sellerPayoutHttp.getById(ctx.legalEntityId, payoutId);
      return respondFinanceRouteOutcome(c, outcome);
    },
  );

  return r;
}

/** Admin payout routes (`payout.read` list, `payout.process` mutations). */
export function createAdminPayoutRoutes(
  container: AdminFinancePayoutRoutesContainer,
  authenticator: IAuthenticator,
) {
  const requireAuth = createRequireAuth(authenticator, {
    isSuspended: (id) => container.userSuspensionChecker.isSuspended(id),
  });
  const r = new Hono<{
    Variables: {
      userId?: string;
      userRole?: string;
      userStaffRoles?: StaffRoles;
      identitySessionId?: string;
    };
  }>();
  const adminRead = requirePayoutRead;
  const adminMutate = requirePayoutProcess;
  const adminReverse = requirePayoutReverse;
  const requireStepUp = createRequireRecentStaffAuth(container.admin.stepUp);
  const idempotent = (scope: string) =>
    createAdminIdempotency(container.admin.idempotencyStore, scope);
  const settlementLocks = container.admin.idempotencyStore;

  /** GET /admin/payouts/:payoutId/statement.pdf — lazy PDF via worker (`payout.read`). */
  r.get(
    "/:payoutId/statement.pdf",
    requireAuth,
    adminRead,
    zValidator("param", payoutIdParam),
    async (c) => {
      const { payoutId } = c.req.valid("param");
      const outcome = await container.admin.payouts.resolveStatementPdf(payoutId);
      return mapPayoutStatementOutcomeToHttp(c, outcome);
    },
  );

  /** GET /admin/payouts — paginated list with filtered summary (`payout.read`). */
  r.get("/", requireAuth, adminRead, zValidator("query", listPayoutsQuerySchema), async (c) => {
    const q = c.req.valid("query");
    const page = await container.admin.payouts.adminListPage({
      ...(q.legalEntityId !== undefined ? { legalEntityId: q.legalEntityId } : {}),
      ...(q.status !== undefined ? { status: q.status } : {}),
      ...(q.search ? { search: q.search } : {}),
      ...(q.needsAttention ? { needsAttention: true } : {}),
      limit: q.limit,
      offset: q.offset,
    });
    return c.json({
      data: page.rows,
      meta: {
        total: page.total,
        limit: page.limit,
        offset: page.offset,
        summary: page.summary,
      },
    });
  });

  /** GET /admin/payouts/settlement-preview — pending settlement snapshot for one entity. */
  r.get(
    "/settlement-preview",
    requireAuth,
    adminRead,
    zValidator("query", settlementPreviewQuery),
    async (c) => {
      const { legalEntityId } = c.req.valid("query");
      const preview = await container.admin.payouts.adminSettlementPreview(legalEntityId);
      return c.json({ data: preview });
    },
  );

  /** POST /admin/payouts/run-settlement — create a payout from pending payments. */
  r.post(
    "/run-settlement",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.run-settlement"),
    zValidator("json", runSettlementSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const body = c.req.valid("json");
      if (!body.legalEntityId) {
        return c.json({ error: "legal_entity_id_required_until_bulk_implemented" }, 400);
      }
      // One run per legal entity at a time: payments already on a payout are not offered again,
      // so a second run after the first finishes finds nothing pending and answers 409.
      const lockKey = `admin-settlement-lock:${body.legalEntityId}`;
      if (!(await settlementLocks.tryClaim(lockKey, SETTLEMENT_LOCK_TTL_SECONDS))) {
        return c.json({ error: "settlement_in_progress" }, 409);
      }
      try {
        const result = await container.admin.payouts.createSettlement(userId, {
          legalEntityId: body.legalEntityId,
          reason: body.reason,
          ...(body.periodStart ? { periodStart: new Date(body.periodStart) } : {}),
          confirmed: body.confirmed,
        });
        if (!result.ok) return c.json({ error: result.reason }, 409);
        return c.json({ data: result.payout }, 201);
      } finally {
        await settlementLocks.delete(lockKey);
      }
    },
  );

  /**
   * POST /admin/payouts/:payoutId/lines/:lineId/move-to-next — a lot's sale waits for the seller's
   * next payout (`payout.process`, reason required, refused while the payout is being paid).
   */
  r.post(
    "/:payoutId/lines/:lineId/move-to-next",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.move-line-to-next"),
    zValidator("param", moveLineParams),
    zValidator("json", moveLineBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { payoutId, lineId } = c.req.valid("param");
      const { reason } = c.req.valid("json");
      const outcome = await container.admin.payouts.moveLineToNextPayout(userId, {
        payoutId,
        lineId,
        reason,
      });
      if (!outcome.ok) {
        return c.json(
          { error: outcome.refusal.code, message: outcome.refusal.message },
          moveRefusalStatus(outcome.refusal.code),
        );
      }
      return c.json({ data: { payout: outcome.payout, lineIds: outcome.lineIds } });
    },
  );

  /**
   * POST /admin/payouts/lines/:lineId/move-back — a held lot goes back into the seller's open
   * payout (`payout.process`, reason required, refused while its dispute or refund is open).
   */
  r.post(
    "/lines/:lineId/move-back",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.move-line-back"),
    zValidator("param", lineIdParam),
    zValidator("json", moveLineBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { lineId } = c.req.valid("param");
      const { reason } = c.req.valid("json");
      const outcome = await container.admin.payouts.moveHeldLineBack(userId, { lineId, reason });
      if (!outcome.ok) {
        return c.json(
          { error: outcome.refusal.code, message: outcome.refusal.message },
          moveRefusalStatus(outcome.refusal.code),
        );
      }
      return c.json({ data: { payout: outcome.payout, lineIds: outcome.lineIds } });
    },
  );

  /** POST /admin/payouts/:payoutId/adjustments — append manual line. */
  r.post(
    "/:payoutId/adjustments",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.add-adjustment"),
    zValidator("param", payoutIdParam),
    zValidator("json", createPayoutAdjustmentSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { payoutId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const result = await container.admin.payouts.addAdjustment(userId, payoutId, body);
        return c.json({ data: result }, 201);
      } catch (err) {
        const mapped = handleError(err);
        if (mapped) return c.json({ error: mapped.code }, mapped.status);
        throw err;
      }
    },
  );

  /** POST /admin/payouts/:payoutId/mark-paid — transition to paid. */
  r.post(
    "/:payoutId/mark-paid",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.mark-paid"),
    zValidator("param", payoutIdParam),
    zValidator("json", markPaidBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { payoutId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const result = await container.admin.payouts.markPaid(userId, payoutId, body);
        return c.json({ data: result });
      } catch (err) {
        const mapped = handleError(err);
        if (mapped) return c.json({ error: mapped.code }, mapped.status);
        throw err;
      }
    },
  );

  /** POST /admin/payouts/:payoutId/retry-transfer — send the Stripe transfer again after a failure. */
  r.post(
    "/:payoutId/retry-transfer",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.retry-transfer"),
    zValidator("param", payoutIdParam),
    zValidator("json", retryTransferBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { payoutId } = c.req.valid("param");
      const { reason } = c.req.valid("json");
      try {
        const outcome = await container.admin.payouts.retryFailedTransfer(userId, payoutId, reason);
        if (!outcome.ok) {
          return c.json(
            {
              error: outcome.reason,
              ...(outcome.message || outcome.stripeErrorMessage
                ? { message: outcome.message ?? outcome.stripeErrorMessage }
                : {}),
            },
            409,
          );
        }
        return c.json({ data: outcome.payout });
      } catch (err) {
        const mapped = handleError(err);
        if (mapped) return c.json({ error: mapped.code }, mapped.status);
        throw err;
      }
    },
  );

  /** GET /admin/payouts/:payoutId/send-now — whether Send now is open, and where the money goes. */
  r.get(
    "/:payoutId/send-now",
    requireAuth,
    adminRead,
    zValidator("param", payoutIdParam),
    async (c) => {
      const { payoutId } = c.req.valid("param");
      try {
        return c.json({ data: await container.admin.payouts.sendNowPreview(payoutId) });
      } catch (err) {
        const mapped = handleError(err);
        if (mapped) return c.json({ error: mapped.code }, mapped.status);
        throw err;
      }
    },
  );

  /** POST /admin/payouts/:payoutId/send-now — send a one-sale payout through its Stripe transfer. */
  r.post(
    "/:payoutId/send-now",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.send-now"),
    zValidator("param", payoutIdParam),
    zValidator("json", sendNowBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { payoutId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const outcome = await container.admin.payouts.sendNow(userId, payoutId, {
          expectedNetAmount: body.expectedNetAmount,
          note: body.note,
        });
        if (!outcome.ok) {
          return c.json({ error: outcome.reason, message: outcome.message }, 409);
        }
        return c.json({ data: outcome.payout });
      } catch (err) {
        const mapped = handleError(err);
        if (mapped) return c.json({ error: mapped.code }, mapped.status);
        throw err;
      }
    },
  );

  /**
   * POST /admin/payouts/:payoutId/resolve-blocked — the two ways out of `transfer_blocked`:
   * adopt the Stripe transfer that already pays it, or release it to `failed` for a retry.
   */
  r.post(
    "/:payoutId/resolve-blocked",
    requireAuth,
    adminMutate,
    requireStepUp,
    idempotent("payouts.resolve-blocked"),
    zValidator("param", payoutIdParam),
    zValidator("json", resolveBlockedPayoutSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { payoutId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const outcome = await container.admin.payouts.resolveBlockedPayout(userId, payoutId, body);
        if (!outcome.ok) {
          return c.json({ error: outcome.reason, message: outcome.message }, 409);
        }
        return c.json({ data: outcome.payout });
      } catch (err) {
        const mapped = handleError(err);
        if (mapped) return c.json({ error: mapped.code }, mapped.status);
        throw err;
      }
    },
  );

  /** POST /admin/payouts/:payoutId/reverse — manual reversal bookkeeping (administrator). */
  r.post(
    "/:payoutId/reverse",
    requireAuth,
    adminReverse,
    requireStepUp,
    idempotent("payouts.reverse"),
    zValidator("param", payoutIdParam),
    zValidator("json", adminManualReversePayoutSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const { payoutId } = c.req.valid("param");
      const body = c.req.valid("json");
      const expected = `REVERSE PAYOUT ${payoutId}`;
      if (body.confirmationPhrase !== expected) {
        return c.json(
          {
            error: "confirmation_mismatch",
            message: `Type exactly: ${expected}`,
          },
          400,
        );
      }
      try {
        const actor = { userId, staffRoles: c.get("userStaffRoles") ?? NO_STAFF_ROLES };
        const result = await container.admin.payouts.adminManualReverse(actor, payoutId, {
          reason: body.reason,
        });
        return c.json({ data: result });
      } catch (err) {
        const mapped = handleError(err);
        if (mapped) return c.json({ error: mapped.code }, mapped.status);
        throw err;
      }
    },
  );

  return r;
}
